
import {
  createHmac,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

type ScryptOptions = {
  N: number;
  r: number;
  p: number;
  maxmem: number;
};

export type SessionUser = {
  userId: string;
  username: string;
  fullName: string;
  role: "ADMIN" | "STAFF";
};

type SessionPayload = {
  user: SessionUser;
  issuedAt: number;
  expiresAt: number;
};

const KEY_LENGTH = 64;
const SESSION_DURATION_SECONDS = 8 * 60 * 60;

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;

  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error(
      "SESSION_SECRET must be a 64-character hexadecimal string."
    );
  }

  return secret;
}

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keyLength,
      options,
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(derivedKey as Buffer);
      }
    );
  });
}

/**
 * Xác minh PasswordHash có định dạng:
 * scrypt$N$r$p$salt$key
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  try {
    const parts = storedHash.split("$");

    if (parts.length !== 6 || parts[0] !== "scrypt") {
      return false;
    }

    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);

    const salt = Buffer.from(parts[4], "base64url");
    const expectedKey = Buffer.from(parts[5], "base64url");

    if (
      !Number.isSafeInteger(N) ||
      !Number.isSafeInteger(r) ||
      !Number.isSafeInteger(p) ||
      N !== 16384 ||
      r !== 8 ||
      p !== 1 ||
      salt.length !== 16 ||
      expectedKey.length !== KEY_LENGTH
    ) {
      return false;
    }

    const actualKey = await deriveKey(
      password,
      salt,
      KEY_LENGTH,
      {
        N,
        r,
        p,
        maxmem: 64 * 1024 * 1024,
      }
    );

    return timingSafeEqual(actualKey, expectedKey);
  } catch {
    return false;
  }
}

function signSessionPayload(payload: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(payload, "utf8")
    .digest("base64url");
}

/**
 * Tạo session token có chữ ký HMAC.
 */
export function createSessionToken(
  user: SessionUser
): string {
  const now = Math.floor(Date.now() / 1000);

  const payload: SessionPayload = {
    user,
    issuedAt: now,
    expiresAt: now + SESSION_DURATION_SECONDS,
  };

  const encodedPayload = Buffer
    .from(JSON.stringify(payload))
    .toString("base64url");

  const signature = signSessionPayload(encodedPayload);

  return `${encodedPayload}.${signature}`;
}

/**
 * Xác minh chữ ký và thời hạn session.
 */
export function verifySessionToken(
  token: string
): SessionPayload | null {
  try {
    const parts = token.split(".");

    if (parts.length !== 2) {
      return null;
    }

    const [encodedPayload, receivedSignature] = parts;

    const expectedSignature =
      signSessionPayload(encodedPayload);

    const receivedBuffer = Buffer.from(
      receivedSignature,
      "base64url"
    );

    const expectedBuffer = Buffer.from(
      expectedSignature,
      "base64url"
    );

    if (
      receivedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(receivedBuffer, expectedBuffer)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as SessionPayload;

    const now = Math.floor(Date.now() / 1000);

    if (
      !payload.user ||
      !payload.user.userId ||
      !payload.user.username ||
      !["ADMIN", "STAFF"].includes(payload.user.role) ||
      !Number.isSafeInteger(payload.issuedAt) ||
      !Number.isSafeInteger(payload.expiresAt) ||
      payload.expiresAt <= now ||
      payload.issuedAt > now + 60 ||
      payload.expiresAt - payload.issuedAt !==
        SESSION_DURATION_SECONDS
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export const SESSION_MAX_AGE =
  SESSION_DURATION_SECONDS;

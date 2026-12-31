import { createHash } from "node:crypto";

import { query } from "@/lib/db";
import { text, type Input } from "./common";

const WINDOW_SECONDS = 10 * 60;
const LOGIN_WINDOW_SECONDS = 15 * 60;

// Cả đơn vị có thể dùng chung một địa chỉ mạng nên giới hạn theo
// thiết bị thì chặt, theo địa chỉ mạng thì rộng.
const LIMITS = {
  send: { device: 5, network: 60 },
  lookup: { device: 10, network: 60 },
};

const LOGIN_LIMITS = { user: 5, network: 20 };

/** Cộng một lượt; hết cửa sổ thời gian thì đếm lại từ đầu. */
async function increment(key: string, windowSeconds: number) {
  // Thỉnh thoảng dọn các bộ đếm đã hết hạn.
  if (Math.random() < 0.02) {
    await query("DELETE FROM rate_limits WHERE expires_at < now()");
  }

  const rows = await query<{ count: number; retryAfter: number }>(
    `INSERT INTO rate_limits AS r (key, count, expires_at)
     VALUES ($1, 1, now() + make_interval(secs => $2))
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN r.expires_at <= now() THEN 1 ELSE r.count + 1 END,
       expires_at = CASE WHEN r.expires_at <= now()
                         THEN EXCLUDED.expires_at ELSE r.expires_at END
     RETURNING count,
       GREATEST(1, ceil(extract(epoch FROM expires_at - now())))::int AS "retryAfter"`,
    [key, windowSeconds]
  );

  return rows[0];
}

async function consume(kind: keyof typeof LIMITS, input: Input) {
  for (const scope of ["device", "network"] as const) {
    const key = text(input[`${scope}Key`]);

    if (!/^[a-f0-9]{64}$/.test(key)) {
      throw new Error("Invalid rate limit key.");
    }

    const { count, retryAfter } = await increment(
      `${kind}:${scope}:${key}`,
      WINDOW_SECONDS
    );

    if (count > LIMITS[kind][scope]) {
      return { success: true, allowed: false, retryAfterSeconds: retryAfter };
    }
  }

  return { success: true, allowed: true };
}

export function consumeFeedbackRateLimit(input: Input) {
  return consume("send", input);
}

export function consumeFeedbackLookupRateLimit(input: Input) {
  return consume("lookup", input);
}

function loginKeys(input: Input) {
  const hash = (value: string) =>
    createHash("sha256").update(value).digest("hex");
  const networkKey = text(input.networkKey);

  return {
    user: `login:user:${hash(text(input.username).toLowerCase())}`,
    network: networkKey ? `login:network:${networkKey}` : null,
  };
}

export async function checkLoginRateLimit(input: Input) {
  const keys = loginKeys(input);
  const rows = await query<{ key: string; count: number; retryAfter: number }>(
    `SELECT key, count,
            ceil(extract(epoch FROM expires_at - now()))::int AS "retryAfter"
       FROM rate_limits WHERE key = ANY($1) AND expires_at > now()`,
    [[keys.user, keys.network].filter(Boolean)]
  );
  const blocked = rows.filter(
    (row) =>
      row.count >=
      (row.key === keys.user ? LOGIN_LIMITS.user : LOGIN_LIMITS.network)
  );

  return {
    success: true,
    allowed: blocked.length === 0,
    retryAfterSeconds: Math.max(0, ...blocked.map((row) => row.retryAfter)),
  };
}

export async function recordLoginFailure(input: Input) {
  const keys = loginKeys(input);

  await increment(keys.user, LOGIN_WINDOW_SECONDS);
  if (keys.network) await increment(keys.network, LOGIN_WINDOW_SECONDS);

  return { success: true };
}

export async function clearLoginFailures(input: Input) {
  await query("DELETE FROM rate_limits WHERE key = $1", [
    loginKeys(input).user,
  ]);

  return { success: true };
}

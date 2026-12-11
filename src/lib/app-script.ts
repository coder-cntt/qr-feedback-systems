
import { createHmac, randomBytes } from "node:crypto";

type AppsScriptEnvelope = {
  timestamp: string;
  nonce: string;
  signature: string;
  payload: string;
};

/**
 * Gửi request đã ký HMAC từ Next.js server đến Google Apps Script.
 */
export async function callAppsScript<T>(
  action: string,
  data: Record<string, unknown> = {}
): Promise<T> {
  const url = process.env.APPS_SCRIPT_WEB_APP_URL;
  const secret = process.env.APPS_SCRIPT_SHARED_SECRET;

  if (!url) {
    throw new Error("Missing APPS_SCRIPT_WEB_APP_URL.");
  }

  if (!secret) {
    throw new Error("Missing APPS_SCRIPT_SHARED_SECRET.");
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();

  // Nonce ngẫu nhiên 32 ký tự hex.
  const nonce = randomBytes(16).toString("hex");

  // Phải khớp cấu trúc payload trong Apps Script.
  const payload = JSON.stringify({
    action,
    data,
  });

  // Phải khớp tuyệt đối với message trong verifyApiRequest_().
  const message = [
    timestamp,
    nonce,
    payload,
  ].join("\n");

  const signature = createHmac("sha256", secret)
    .update(message, "utf8")
    .digest("hex");

  const envelope: AppsScriptEnvelope = {
    timestamp,
    nonce,
    signature,
    payload,
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(envelope),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `Apps Script HTTP error: ${response.status}`
    );
  }

  const result: T = await response.json();

  return result;
}

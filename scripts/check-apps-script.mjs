// Chẩn đoán kết nối Apps Script. Chạy tại thư mục dự án:
//   node --env-file=.env.local scripts/check-apps-script.mjs
// Không in khóa bí mật.
import { createHmac, randomBytes } from "node:crypto";

const url = process.env.APPS_SCRIPT_WEB_APP_URL;
const secret = process.env.APPS_SCRIPT_SHARED_SECRET;

if (!url || !secret) {
  console.error("Thiếu APPS_SCRIPT_WEB_APP_URL hoặc APPS_SCRIPT_SHARED_SECRET.");
  process.exit(1);
}

// Chỉ in phần cuối của mã deployment để đối chiếu trong Manage deployments.
console.log("Deployment đang dùng: ..." + url.replace(/\/exec\/?$/, "").slice(-12));

async function call(action, data = {}) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomBytes(16).toString("hex");
  const payload = JSON.stringify({ action, data });
  const signature = createHmac("sha256", secret)
    .update([timestamp, nonce, payload].join("\n"), "utf8")
    .digest("hex");

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ timestamp, nonce, signature, payload }),
  });
  const text = await response.text();

  console.log(`\n[${action}] HTTP ${response.status}`);
  console.log(text.slice(0, 300));
}

await call("ping");
await call("consumeFeedbackLookupRateLimit", { clientKey: "0".repeat(64) });

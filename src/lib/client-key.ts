import { createHmac, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

const DEVICE_COOKIE = "qr_device";
const ONE_DAY = 24 * 60 * 60;

/** Băm có khóa bí mật nên không thể dò ngược ra địa chỉ mạng. */
function hashKey(value: string): string {
  const secret = process.env.SESSION_SECRET;

  if (!secret) throw new Error("Missing SESSION_SECRET.");

  return createHmac("sha256", secret).update(value).digest("hex");
}

export function getNetworkKey(request: NextRequest): string {
  const address =
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown";

  return hashKey(`network:${address}`);
}

/**
 * Khóa đếm số lượt gửi. Mã thiết bị là số ngẫu nhiên, tự xóa sau một ngày và
 * không được lưu cùng góp ý nên không làm lộ người gửi.
 */
export function getClientKeys(request: NextRequest) {
  const existing = request.cookies.get(DEVICE_COOKIE)?.value;
  const deviceId = existing || randomBytes(16).toString("hex");
  const networkKey = getNetworkKey(request);

  return {
    keys: {
      deviceKey: hashKey(`device:${deviceId}`),
      networkKey,
      // Bản Code.gs cũ chỉ đếm theo khóa này.
      clientKey: networkKey,
    },
    /** Gắn mã thiết bị vào kết quả trả về nếu trình duyệt chưa có. */
    withDevice(response: NextResponse): NextResponse {
      if (!existing) {
        response.cookies.set(DEVICE_COOKIE, deviceId, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/api/feedback",
          maxAge: ONE_DAY,
        });
      }

      return response;
    },
  };
}

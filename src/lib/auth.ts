import { cache } from "react";
import { cookies } from "next/headers";
import { callBackend } from "@/lib/backend";
import { getSessionActor } from "@/lib/backend/users";

import {
  createSessionToken,
  verifySessionToken,
  verifyPassword,
  SESSION_MAX_AGE,
  type SessionUser,
} from "@/lib/security";

const SESSION_COOKIE_NAME = "qr_feedback_session";

type AuthRecordResponse = {
  success: boolean;
  errorCode?: string;
  message?: string;
  user?: {
    userId: string;
    username: string;
    passwordHash: string;
    fullName: string;
    role: string;
    status: string;
    sessionVersion: number;
  };
};

/**
 * Xác thực Username và Password.
 * Chỉ chạy phía server.
 */
export async function authenticateCredentials(
  username: string,
  password: string
): Promise<SessionUser | null> {
  const normalizedUsername = username.trim().toLowerCase();

  if (
    !normalizedUsername ||
    !password ||
    normalizedUsername.length > 100 ||
    password.length > 1024
  ) {
    return null;
  }

  const result = await callBackend<AuthRecordResponse>(
    "getUserAuthRecord",
    {
      username: normalizedUsername,
    }
  );

  // Lỗi hệ thống không phải là sai mật khẩu:
  // không báo sai thông tin và không tính lượt đăng nhập sai.
  if (!result.success && result.errorCode) {
    throw new Error(`Authentication lookup failed: ${result.errorCode}`);
  }

  if (
    !result.success ||
    !result.user ||
    result.user.status !== "ACTIVE" ||
    !["ADMIN", "STAFF"].includes(result.user.role) ||
    !Number.isSafeInteger(result.user.sessionVersion) ||
    result.user.sessionVersion < 1
  ) {
    return null;
  }

  const passwordValid = await verifyPassword(
    password,
    result.user.passwordHash
  );

  if (!passwordValid) {
    return null;
  }

  return {
    userId: result.user.userId,
    username: result.user.username,
    fullName: result.user.fullName,
    role: result.user.role as "ADMIN" | "STAFF",
    sessionVersion: result.user.sessionVersion,
  };
}

/**
 * Tạo cookie session sau khi xác thực thành công.
 */
export async function createAuthSession(
  user: SessionUser
): Promise<void> {
  const cookieStore = await cookies();

  cookieStore.set(
    SESSION_COOKIE_NAME,
    createSessionToken(user),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    }
  );
}

/**
 * Người dùng của phiên hiện tại. Tài khoản, quyền và phiên bản phiên được đọc
 * từ cơ sở dữ liệu; cache() giúp layout và trang trong cùng một lần tải chỉ
 * đọc một lần.
 */
export const getCurrentUser = cache(
  async (): Promise<SessionUser | null> => {
    const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
    const session = token ? verifySessionToken(token) : null;

    if (!session) return null;

    const { userId, sessionVersion } = session.user;

    try {
      const actor = await getSessionActor(userId, sessionVersion);

      return actor && { ...actor, sessionVersion };
    } catch (error) {
      console.error("Không thể xác minh trạng thái session:", error);

      return null;
    }
  }
);

/**
 * Xóa cookie session khi đăng xuất.
 */
export async function destroyAuthSession(): Promise<void> {
  const cookieStore = await cookies();

  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Kiểm tra quyền truy cập khu vực quản trị.
 */
export async function requireAdminUser(): Promise<SessionUser> {
  const user = await getCurrentUser();

  if (!user) {
    throw new Error("UNAUTHORIZED");
  }

  if (user.role !== "ADMIN") {
    throw new Error("FORBIDDEN");
  }

  return user;
}

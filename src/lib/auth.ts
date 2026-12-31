import { cache } from "react";
import { cookies } from "next/headers";
import { callBackend } from "@/lib/backend";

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
 * Người dùng ghi trong cookie. Chỉ mới kiểm tra chữ ký và thời hạn nên chỉ
 * dùng để chọn giao diện; API luôn kiểm tra lại bằng getCurrentUser().
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;

  return (token && verifySessionToken(token)?.user) || null;
});

/**
 * Người dùng của phiên hiện tại, sau khi Apps Script xác nhận tài khoản còn
 * hoạt động và phiên chưa bị hủy. Ném lỗi khi không xác minh được, để mất kết
 * nối không bị hiểu nhầm là đã đăng xuất.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const user = await getSessionUser();

  if (!user) return null;

  const status = await callBackend<{
    active?: boolean;
    sessionVersion?: number;
    errorCode?: string;
  }>("getUserSessionStatus", { userId: user.userId });

  if (status.errorCode) {
    throw new Error(`Unable to verify session: ${status.errorCode}`);
  }

  return status.active === true && status.sessionVersion === user.sessionVersion
    ? user
    : null;
}

/**
 * Đọc dữ liệu cùng lúc với việc xác minh phiên để không phải chờ hai lượt
 * gọi Apps Script. Phiên không hợp lệ thì bỏ kết quả. Không dùng để ghi.
 */
export async function readAsUser<T>(
  read: (actorUserId: string) => Promise<T>
): Promise<{ user: SessionUser; result: T } | null> {
  const session = await getSessionUser();

  if (!session) return null;

  const [user, result] = await Promise.all([
    getCurrentUser(),
    read(session.userId),
  ]);

  return user && { user, result };
}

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

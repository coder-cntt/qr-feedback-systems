
import {
  connection,
  NextRequest,
  NextResponse,
} from "next/server";

import { unstable_rethrow } from "next/navigation";

import { requireAdminUser } from "@/lib/auth";
import { hashPassword } from "@/lib/security";
import { getErrorStatus } from "@/lib/api-error";
import { callAppsScript } from "@/lib/app-script";

type UserItem = {
  userId: string;
  username: string;
  fullName: string;
  role: string;
  status: string;
  unitId?: string;
  unitName?: string;
  createdAt: string | null;
};

type AppsScriptUsersResponse = {
  success: boolean;
  message?: string;
  errorCode?: string;
  users?: UserItem[];
};

type AppsScriptCreateResponse = {
  success: boolean;
  message?: string;
  errorCode?: string;
  user?: UserItem;
};

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return false;
  }

  try {
    return (
      new URL(origin).origin ===
      new URL(request.url).origin
    );
  } catch {
    return false;
  }
}

/**
 * GET /api/admin/users
 * ADMIN xem danh sách tài khoản.
 */
export async function GET() {
  await connection();

  try {
    const admin = await requireAdminUser();

    const result =
      await callAppsScript<AppsScriptUsersResponse>(
        "listUsers",
        {
          actorUserId: admin.userId,
        }
      );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không thể tải danh sách tài khoản.",
        },
        { status: getErrorStatus(result.errorCode, 403) }
      );
    }

    return NextResponse.json({
      success: true,
      users: result.users || [],
    });

  } catch (error) {
    unstable_rethrow(error);

    if (
      error instanceof Error &&
      error.message === "UNAUTHORIZED"
    ) {
      return NextResponse.json(
        { success: false, message: "Vui lòng đăng nhập." },
        { status: 401 }
      );
    }

    if (
      error instanceof Error &&
      error.message === "FORBIDDEN"
    ) {
      return NextResponse.json(
        { success: false, message: "Bạn không có quyền ADMIN." },
        { status: 403 }
      );
    }

    console.error("List users API error:", error);

    return NextResponse.json(
      { success: false, message: "Không thể tải danh sách tài khoản." },
      { status: 500 }
    );
  }
}


/**
 * POST /api/admin/users
 * ADMIN tạo tài khoản STAFF.
 */
export async function POST(request: NextRequest) {
  await connection();

  try {
    if (!isSameOrigin(request)) {
      return NextResponse.json(
        { success: false, message: "Nguồn yêu cầu không hợp lệ." },
        { status: 403 }
      );
    }

    const admin = await requireAdminUser();

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Dữ liệu gửi lên không hợp lệ." },
        { status: 400 }
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, message: "Dữ liệu gửi lên không hợp lệ." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    const username =
      typeof data.username === "string"
        ? data.username.trim().toLowerCase()
        : "";

    const fullName =
      typeof data.fullName === "string"
        ? data.fullName.trim()
        : "";

    const password =
      typeof data.password === "string"
        ? data.password
        : "";

    const unitId =
      typeof data.unitId === "string"
        ? data.unitId.trim()
        : "";

    if (!/^[a-z0-9._-]{3,50}$/.test(username)) {
      return NextResponse.json(
        {
          success: false,
          message: "Username phải có 3-50 ký tự, gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang.",
        },
        { status: 400 }
      );
    }

    if (!fullName || fullName.length > 150) {
      return NextResponse.json(
        { success: false, message: "Họ tên không hợp lệ." },
        { status: 400 }
      );
    }

    if (password.length < 12 || password.length > 1024) {
      return NextResponse.json(
        {
          success: false,
          message: "Mật khẩu phải có ít nhất 12 ký tự.",
        },
        { status: 400 }
      );
    }

    // Băm mật khẩu tại server, không gửi mật khẩu gốc đến Apps Script.
    const passwordHash = await hashPassword(password);

    const result =
      await callAppsScript<AppsScriptCreateResponse>(
        "createStaff",
        {
          actorUserId: admin.userId,
          username,
          fullName,
          passwordHash,
          unitId,
        }
      );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không thể tạo tài khoản.",
        },
        { status: getErrorStatus(result.errorCode, 400) }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Tạo tài khoản thành công.",
      user: result.user,
    });

  } catch (error) {
    unstable_rethrow(error);

    if (
      error instanceof Error &&
      error.message === "UNAUTHORIZED"
    ) {
      return NextResponse.json(
        { success: false, message: "Vui lòng đăng nhập." },
        { status: 401 }
      );
    }

    if (
      error instanceof Error &&
      error.message === "FORBIDDEN"
    ) {
      return NextResponse.json(
        { success: false, message: "Bạn không có quyền ADMIN." },
        { status: 403 }
      );
    }

    console.error("Create staff API error:", error);

    return NextResponse.json(
      { success: false, message: "Không thể tạo tài khoản." },
      { status: 500 }
    );
  }
}


import {
  connection,
  NextRequest,
  NextResponse,
} from "next/server";

import { unstable_rethrow } from "next/navigation";

import { requireAdminUser } from "@/lib/auth";
import { getErrorStatus } from "@/lib/api-error";
import { callAppsScript } from "@/lib/app-script";

type RouteContext = {
  params: Promise<{
    userId: string;
  }>;
};

type AppsScriptResponse = {
  success: boolean;
  message?: string;
  errorCode?: string;
};

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return (
      new URL(origin).origin ===
      new URL(request.url).origin
    );
  } catch {
    return false;
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  await connection();

  try {
    if (!isSameOrigin(request)) {
      return NextResponse.json(
        { success: false, message: "Nguồn yêu cầu không hợp lệ." },
        { status: 403 }
      );
    }

    const admin = await requireAdminUser();

    const { userId } = await context.params;

    if (!userId || userId.length > 100) {
      return NextResponse.json(
        { success: false, message: "UserID không hợp lệ." },
        { status: 400 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, message: "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const status =
      typeof (body as Record<string, unknown>).status === "string"
        ? (body as Record<string, string>).status.toUpperCase()
        : "";

    if (!["ACTIVE", "INACTIVE"].includes(status)) {
      return NextResponse.json(
        { success: false, message: "Trạng thái không hợp lệ." },
        { status: 400 }
      );
    }

    const result =
      await callAppsScript<AppsScriptResponse>(
        "updateUserStatus",
        {
          actorUserId: admin.userId,
          userId,
          status,
        }
      );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không thể cập nhật trạng thái.",
        },
        { status: getErrorStatus(result.errorCode, 400) }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Cập nhật trạng thái thành công.",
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

    console.error("Update user status API error:", error);

    return NextResponse.json(
      { success: false, message: "Không thể cập nhật trạng thái." },
      { status: 500 }
    );
  }
}

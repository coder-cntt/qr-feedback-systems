import { connection, NextRequest, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { getErrorStatus } from "@/lib/api-error";
import { callBackend } from "@/lib/backend";

type RouteContext = {
  params: Promise<{
    feedbackId: string;
  }>;
};

type UpdateVisibilityResult = {
  success: boolean;
  errorCode?: string;
  message?: string;
  feedbackId?: string;
  isPublic?: boolean;
  visibility?: string;
  changed?: boolean;
  updatedAt?: string;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  await connection();

  try {
    // Kiểm tra nguồn request.
    const origin = request.headers.get("origin");

    if (origin) {
      try {
        if (new URL(origin).origin !== request.nextUrl.origin) {
          return jsonError("Nguồn yêu cầu không hợp lệ.", 403);
        }
      } catch {
        return jsonError("Origin không hợp lệ.", 403);
      }
    }

    // Xác thực người dùng.
    const user = await getCurrentUser();

    if (!user) {
      return jsonError("Vui lòng đăng nhập.", 401);
    }

    if (!["ADMIN", "STAFF"].includes(user.role)) {
      return jsonError("Bạn không có quyền thay đổi trạng thái công khai.", 403);
    }

    // Lấy FeedbackID từ URL.
    const { feedbackId } = await context.params;
    const normalizedFeedbackId = String(feedbackId || "").trim();

    if (!normalizedFeedbackId || normalizedFeedbackId.length > 100) {
      return jsonError("Mã góp ý không hợp lệ.", 400);
    }

    // Kiểm tra body.
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return jsonError("Dữ liệu gửi lên không phải JSON hợp lệ.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonError("Dữ liệu cập nhật không hợp lệ.", 400);
    }

    const { isPublic, publicContent, publicResponses, confirmSensitive } =
      body as Record<string, unknown>;

    if (typeof isPublic !== "boolean") {
      return jsonError("Trạng thái công khai không hợp lệ.", 400);
    }

    // actorUserId lấy từ session, không lấy từ client.
    const result = await callBackend<UpdateVisibilityResult>(
      "updateFeedbackVisibility",
      {
        feedbackId: normalizedFeedbackId,
        isPublic,
        publicContent,
        publicResponses,
        confirmSensitive,
        actorUserId: user.userId,
      }
    );

    if (!result.success) {
      const status =
        getErrorStatus(result.errorCode, 502);

      return jsonError(
        result.message || "Không thể cập nhật trạng thái công khai.",
        status
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Cập nhật trạng thái công khai thành công.",
      feedbackId: result.feedbackId,
      isPublic: result.isPublic,
      visibility: result.visibility,
      changed: result.changed,
      updatedAt: result.updatedAt,
    });
  } catch (error) {
    unstable_rethrow(error);

    console.error("Update feedback visibility failed:", error);

    return jsonError("Hệ thống chưa thể cập nhật trạng thái công khai.", 500);
  }
}
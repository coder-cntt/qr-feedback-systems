import { connection, NextRequest, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { callAppsScript } from "@/lib/app-script";

const ALLOWED_STATUSES = [
  "NEW",
  "RECEIVED",
  "IN_PROGRESS",
  "RESOLVED",
  "REJECTED",
] as const;

type FeedbackStatus = (typeof ALLOWED_STATUSES)[number];

type UpdateFeedbackStatusResult = {
  success: boolean;
  message?: string;
  errorCode?: string;
  feedbackId?: string;
  oldStatus?: FeedbackStatus;
  newStatus?: FeedbackStatus;
  historyId?: string;
  updatedAt?: string;
};

type RouteContext = {
  params: Promise<{
    feedbackId: string;
  }>;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    {
      success: false,
      message,
    },
    { status }
  );
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
    
  await connection();
  try {

    // 1. Kiểm tra nguồn request.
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

    // 2. Xác thực session.
    const user = await getCurrentUser();

    if (!user) {
      return jsonError("Vui lòng đăng nhập.", 401);
    }

    if (!["ADMIN", "STAFF"].includes(user.role)) {
      return jsonError("Bạn không có quyền cập nhật trạng thái.", 403);
    }

    // 3. Lấy FeedbackID từ URL.
    const { feedbackId } = await context.params;
    const normalizedFeedbackId = String(feedbackId || "").trim();

    if (
      !normalizedFeedbackId ||
      normalizedFeedbackId.length > 100
    ) {
      return jsonError("Mã góp ý không hợp lệ.", 400);
    }

    // 4. Đọc và kiểm tra request body.
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return jsonError("Dữ liệu gửi lên không phải JSON hợp lệ.", 400);
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonError("Dữ liệu cập nhật không hợp lệ.", 400);
    }

    const data = body as Record<string, unknown>;

    const newStatus = String(data.status || "")
      .trim()
      .toUpperCase();

    const note = String(data.note || "").trim();

    if (
      !ALLOWED_STATUSES.includes(newStatus as FeedbackStatus)
    ) {
      return jsonError("Trạng thái góp ý không hợp lệ.", 400);
    }

    if (note.length > 1000) {
      return jsonError("Ghi chú không được vượt quá 1000 ký tự.", 400);
    }

    // 5. Gọi Apps Script.
    // actorUserId luôn lấy từ session, không lấy từ request body.
    const result = await callAppsScript<UpdateFeedbackStatusResult>(
      "updateFeedbackStatus",
      {
        feedbackId: normalizedFeedbackId,
        newStatus: newStatus as FeedbackStatus,
        note,
        actorUserId: user.userId,
      }
    );

    if (!result.success) {
      const statusCode =
        result.errorCode === "UNAUTHORIZED"
          ? 401
          : result.errorCode === "FORBIDDEN"
            ? 403
            : result.errorCode === "NOT_FOUND"
              ? 404
              : result.errorCode === "INVALID_INPUT"
                ? 400
                : 502;

      return jsonError(
        result.message || "Không thể cập nhật trạng thái góp ý.",
        statusCode
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Cập nhật trạng thái thành công.",
      feedbackId: result.feedbackId,
      oldStatus: result.oldStatus,
      newStatus: result.newStatus,
      historyId: result.historyId,
      updatedAt: result.updatedAt,
    });
  } catch (error) {
    unstable_rethrow(error);

    console.error("PATCH /api/admin/feedbacks/[feedbackId]/status:", error);

    return jsonError("Đã xảy ra lỗi khi cập nhật trạng thái.", 500);
  }
}

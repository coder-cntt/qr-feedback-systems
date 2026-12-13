
import { connection, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { callAppsScript } from "@/lib/app-script";

const ALLOWED_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "RESOLVED",
  "REJECTED",
] as const;

type FeedbackStatus = (typeof ALLOWED_STATUSES)[number];

type UpdateStatusResult = {
  success: boolean;
  message?: string;
  errorCode?: string;
  feedbackId?: string;
  oldStatus?: string;
  newStatus?: string;
  historyId?: string | null;
  updatedAt?: string | null;
  changed?: boolean;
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

export async function POST(request: Request) {
  await connection();

  try {
    // 1. Kiểm tra đăng nhập
    const user = await getCurrentUser();

    if (!user) {
      return jsonError(
        "Vui lòng đăng nhập để tiếp tục.",
        401
      );
    }

    // 2. Kiểm tra quyền ADMIN và STAFF
    if (!["ADMIN", "STAFF"].includes(user.role)) {
      return jsonError(
        "Bạn không có quyền cập nhật trạng thái góp ý.",
        403
      );
    }

    // 3. Đọc dữ liệu
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return jsonError(
        "Dữ liệu gửi lên không hợp lệ.",
        400
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonError(
        "Dữ liệu cập nhật không hợp lệ.",
        400
      );
    }

    const bodyRecord = body as Record<string, unknown>;

    const feedbackId =
      typeof bodyRecord.feedbackId === "string"
        ? bodyRecord.feedbackId.trim()
        : "";

    const newStatus =
      typeof bodyRecord.newStatus === "string"
        ? bodyRecord.newStatus.trim().toUpperCase()
        : "";

    const note =
      typeof bodyRecord.note === "string"
        ? bodyRecord.note.trim()
        : "";

    // 4. Kiểm tra đầu vào
    if (!feedbackId || feedbackId.length > 100) {
      return jsonError(
        "FeedbackID không hợp lệ.",
        400
      );
    }

    if (
      !ALLOWED_STATUSES.includes(
        newStatus as FeedbackStatus
      )
    ) {
      return jsonError(
        "Trạng thái cập nhật không hợp lệ.",
        400
      );
    }

    if (note.length > 1000) {
      return jsonError(
        "Ghi chú không được vượt quá 1000 ký tự.",
        400
      );
    }

    // 5. Gọi Google Apps Script
    const result = await callAppsScript<UpdateStatusResult>(
      "updateFeedbackStatus",
      {
        feedbackId,
        newStatus,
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

    // 6. Trả kết quả
    return NextResponse.json({
      success: true,
      message: result.message,
      feedbackId: result.feedbackId,
      oldStatus: result.oldStatus,
      newStatus: result.newStatus,
      historyId: result.historyId,
      updatedAt: result.updatedAt,
      changed: result.changed,
    });

  } catch (error) {
    unstable_rethrow(error);

    console.error(
      "POST /api/admin/feedback/status failed:",
      error
    );

    return jsonError(
      "Hệ thống chưa thể cập nhật trạng thái góp ý.",
      502
    );
  }
}

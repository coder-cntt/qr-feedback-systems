
import { connection, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";

import { readAsUser } from "@/lib/auth";
import { getErrorStatus } from "@/lib/api-error";
import { callBackend } from "@/lib/backend";
import type { Visibility } from "@/lib/visibility";

type FeedbackDetail = {
  feedbackId: string;
  mailboxId: string;
  mailboxName: string;
  location: string;
  assignedUnitId: string;
  assignedUnitName: string;
  canProcess: boolean;
  ownerUnitName: string;
  escalationState: string;
  dueAt: string | null;
  canAssign: boolean;
  canEscalate: boolean;
  canRespondEscalation: boolean;
  content: string;
  status: string;
  isPublic: boolean;
  // Bản Code.gs cũ không trả các trường này.
  visibility?: Visibility;
  publicContent?: string | null;
  canPublish?: boolean;
  topicId?: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  respondedAt: string | null;
};

type FeedbackResponseItem = {
  responseId: string;
  feedbackId: string;
  adminId: string;
  adminName: string;
  content: string;
  publicContent?: string | null;
  createdAt: string | null;
};

type FeedbackHistoryItem = {
  historyId: string;
  feedbackId: string;
  oldStatus: string;
  newStatus: string;
  description: string;
  changedBy: string;
  changedByName: string;
  note: string;
  createdAt: string | null;
};

type AdminFeedbackDetailResult = {
  success: boolean;
  errorCode?: string;
  message?: string;
  feedback?: FeedbackDetail | null;
  responses?: FeedbackResponseItem[];
  history?: FeedbackHistoryItem[];
  // Chỉ có khi người xem là ADMIN.
  sender?: {
    name: string;
    phone: string;
    rank: string;
    unit: string;
  } | null;
  assignments?: Array<{
    historyId: string;
    action: string;
    fromUnitName: string;
    toUnitName: string;
    changedByName: string;
    note: string;
    createdAt: string | null;
  }>;
};

type RouteContext = {
  params: Promise<{
    feedbackId: string;
  }>;
};

export async function GET(
  _request: Request,
  context: RouteContext
) {
  await connection();

  try {
    // 1. Lấy feedbackId từ URL.
    const { feedbackId } = await context.params;
    const normalizedFeedbackId = feedbackId.trim();

    if (
      !normalizedFeedbackId ||
      normalizedFeedbackId.length > 100
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Mã góp ý không hợp lệ.",
        },
        { status: 400 }
      );
    }

    // 2. Đọc dữ liệu và kiểm tra phiên đăng nhập.
    const read = await readAsUser((actorUserId) =>
      callBackend<AdminFeedbackDetailResult>("getAdminFeedbackDetail", {
        feedbackId: normalizedFeedbackId,
        actorUserId,
      })
    );

    if (!read) {
      return NextResponse.json(
        {
          success: false,
          message: "Vui lòng đăng nhập để tiếp tục.",
        },
        { status: 401 }
      );
    }

    const { result } = read;

    // 3. Xử lý lỗi.
    if (!result.success) {
      const status =
        getErrorStatus(result.errorCode, 502);

      return NextResponse.json(
        {
          success: false,
          message:
            result.message ||
            "Không thể tải chi tiết góp ý.",
        },
        { status }
      );
    }

    // 4. Kiểm tra góp ý có tồn tại không.
    if (!result.feedback) {
      return NextResponse.json(
        {
          success: false,
          message: "Không tìm thấy góp ý.",
        },
        { status: 404 }
      );
    }

    const { feedback } = result;

    return NextResponse.json({
      ...result,
      feedback: {
        ...feedback,
        visibility:
          feedback.visibility ?? (feedback.isPublic ? "PUBLIC" : "PRIVATE"),
        publicContent: feedback.publicContent ?? null,
        // null: phải cập nhật Code.gs mới công khai được.
        canPublish: feedback.canPublish ?? null,
      },
      responses: result.responses?.map((item) => ({
        ...item,
        publicContent: item.publicContent ?? null,
      })),
    });
  } catch (error) {
    unstable_rethrow(error);

    console.error("Get feedback detail failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Hệ thống chưa thể tải chi tiết góp ý.",
      },
      { status: 502 }
    );
  }
}

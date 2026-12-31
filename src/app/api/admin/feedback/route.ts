
import { connection, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { getErrorStatus } from "@/lib/api-error";
import { callAppsScript } from "@/lib/app-script";

const FEEDBACK_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "RESOLVED",
  "REJECTED",
] as const;

type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

type AdminFeedbackItem = {
  feedbackId: string;
  mailboxId: string;
  mailboxName: string;
  location: string;
  assignedUnitId: string;
  assignedUnitName: string;
  ownerUnitName: string;
  escalationState: string;
  dueAt: string | null;
  canProcess: boolean;
  content: string;
  status: FeedbackStatus;
  isPublic: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  respondedAt: string | null;
};

type AdminFeedbackResponse = {
  success: boolean;
  message?: string;
  errorCode?: string;
  stats?: {
    total: number;
    NEW: number;
    IN_PROGRESS: number;
    RESOLVED: number;
    REJECTED: number;
  };
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  items?: AdminFeedbackItem[];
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

function parsePositiveInteger(
  value: string | null,
  defaultValue: number
): number {
  if (!value) return defaultValue;

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return defaultValue;
  }

  return parsed;
}

export async function GET(request: Request) {
  await connection();

  try {
    // 1. Kiểm tra session.
    const user = await getCurrentUser();

    if (!user) {
      return jsonError(
        "Vui lòng đăng nhập để tiếp tục.",
        401
      );
    }

    // 2. Chỉ ADMIN và STAFF được truy cập.
    if (!["ADMIN", "STAFF"].includes(user.role)) {
      return jsonError(
        "Bạn không có quyền truy cập.",
        403
      );
    }

    // 3. Đọc và kiểm tra query parameters.
    const searchParams = new URL(request.url).searchParams;

    const page = parsePositiveInteger(
      searchParams.get("page"),
      1
    );

    const pageSize = Math.min(
      50,
      parsePositiveInteger(
        searchParams.get("pageSize"),
        10
      )
    );

    const keyword = (
      searchParams.get("keyword") || ""
    ).trim();

    const mailboxId = (
      searchParams.get("mailboxId") || ""
    ).trim();

    const requestedStatus = (
      searchParams.get("status") || ""
    ).trim().toUpperCase();

    if (keyword.length > 200) {
      return jsonError("Từ khóa tìm kiếm quá dài.", 400);
    }

    const unitId = (searchParams.get("unitId") || "").trim();

    const view = (searchParams.get("view") || "").trim();

    if (unitId.length > 100 || view.length > 100) {
      return jsonError("Bộ lọc không hợp lệ.", 400);
    }

    if (mailboxId.length > 100) {
      return jsonError("Mã hộp thư không hợp lệ.", 400);
    }

    if (
      requestedStatus &&
      !FEEDBACK_STATUSES.includes(
        requestedStatus as FeedbackStatus
      )
    ) {
      return jsonError(
        "Trạng thái góp ý không hợp lệ.",
        400
      );
    }

    const status = requestedStatus as FeedbackStatus | "";

    // 4. Gọi đúng action lấy danh sách.
    const result = await callAppsScript<AdminFeedbackResponse>(
      "listAdminFeedbacks",
      {
        page,
        pageSize,
        keyword,
        mailboxId,
        status,
        unitId,
        view,
        actorUserId: user.userId,
      }
    );

    if (!result.success) {
      const statusCode =
        getErrorStatus(result.errorCode, 502);

      return jsonError(
        result.message || "Không thể tải danh sách góp ý.",
        statusCode
      );
    }

    // 5. Trả danh sách cho frontend.
    return NextResponse.json(result);

  } catch (error) {
    unstable_rethrow(error);

    console.error("GET /api/admin/feedbacks failed:", error);

    return jsonError(
      "Hệ thống chưa thể tải danh sách góp ý.",
      502
    );
  }
}

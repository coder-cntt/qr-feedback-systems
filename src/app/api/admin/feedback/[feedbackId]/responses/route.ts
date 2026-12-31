
import { connection, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { getErrorStatus } from "@/lib/api-error";
import { callBackend } from "@/lib/backend";
import { findSensitiveTerms } from "@/lib/sensitive-terms";

type AddResponseResult = {
  success: boolean;
  errorCode?: string;
  message?: string;
  responseId?: string;
  createdAt?: string;
  // Góp ý đang công khai phải chờ ADMIN duyệt lại phản hồi mới.
  needsReview?: boolean;
};

type RouteContext = {
  params: Promise<{
    feedbackId: string;
  }>;
};

export async function POST(
  request: Request,
  context: RouteContext
) {
  await connection();

  try {
    // 1. Kiểm tra nguồn gửi request.
    // 1. Kiểm tra nguồn gửi request.
    const origin = request.headers.get("origin");

    if (!origin) {
    return NextResponse.json(
        {
        success: false,
        message: "Thiếu thông tin nguồn gửi yêu cầu.",
        },
        { status: 403 }
    );
    }

    try {
    if (
        new URL(origin).origin !==
        new URL(request.url).origin
    ) {
        return NextResponse.json(
        {
            success: false,
            message: "Yêu cầu không hợp lệ.",
        },
        { status: 403 }
        );
    }
    } catch {
    return NextResponse.json(
        {
        success: false,
        message: "Nguồn gửi yêu cầu không hợp lệ.",
        },
        { status: 403 }
    );
    }

    // 2. Xác thực phiên đăng nhập.
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Vui lòng đăng nhập để tiếp tục.",
        },
        { status: 401 }
      );
    }

    // 3. Chỉ ADMIN và STAFF được gửi phản hồi.
    if (!["ADMIN", "STAFF"].includes(user.role)) {
      return NextResponse.json(
        {
          success: false,
          message: "Bạn không có quyền thực hiện.",
        },
        { status: 403 }
      );
    }

    // 4. Lấy feedbackId từ URL.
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

    // 5. Đọc và kiểm tra dữ liệu gửi lên.
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Dữ liệu gửi lên không hợp lệ.",
        },
        { status: 400 }
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Dữ liệu gửi lên không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const content =
      typeof (body as Record<string, unknown>).content === "string"
        ? (
            body as Record<string, unknown>
          ).content as string
        : "";

    const normalizedContent = content.trim();

    if (!normalizedContent) {
      return NextResponse.json(
        {
          success: false,
          message: "Vui lòng nhập nội dung phản hồi.",
        },
        { status: 400 }
      );
    }

    if (normalizedContent.length > 5000) {
      return NextResponse.json(
        {
          success: false,
          message: "Nội dung phản hồi không được vượt quá 5000 ký tự.",
        },
        { status: 400 }
      );
    }

    // 6. Lưu phản hồi.
    // actorUserId luôn lấy từ session, không lấy từ request body.
    const result = await callBackend<AddResponseResult>(
      "addResponse",
      {
        feedbackId: normalizedFeedbackId,
        content: normalizedContent,
        hasSensitiveTerms: findSensitiveTerms([normalizedContent]).length > 0,
        actorUserId: user.userId,
      }
    );

    if (!result.success) {
      const status =
        getErrorStatus(result.errorCode, 502);

      return NextResponse.json(
        {
          success: false,
          message:
            result.message ||
            "Không thể gửi phản hồi.",
        },
        { status }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Gửi phản hồi thành công.",
      responseId: result.responseId,
      createdAt: result.createdAt,
      needsReview: result.needsReview,
    });
  } catch (error) {
    unstable_rethrow(error);

    console.error("Add feedback response failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Hệ thống chưa thể gửi phản hồi.",
      },
      { status: 502 }
    );
  }
}

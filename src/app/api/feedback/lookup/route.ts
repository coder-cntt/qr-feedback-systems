import { connection, type NextRequest, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getErrorStatus } from "@/lib/api-error";
import { callBackend } from "@/lib/backend";
import { getClientKeys } from "@/lib/client-key";

type LookupResult = {
  success: boolean;
  message?: string;
  errorCode?: string;
  feedback?: {
    feedbackId: string;
    mailboxId: string;
    isPublic?: boolean;
    hasSecret?: boolean;
    canViewContent?: boolean;
    content: string;
    status: string;
    createdAt: string | null;
    updatedAt: string | null;
    respondedAt: string | null;
    responses: Array<{
      responseId: string;
      content: string;
      createdAt: string | null;
    }>;
  };
};

type RateLimitResult = {
  success: boolean;
  allowed: boolean;
  remaining?: number;
  retryAfterSeconds?: number;
};

type ClientKeys = ReturnType<typeof getClientKeys>["keys"];

export async function POST(request: NextRequest) {
  const client = getClientKeys(request);

  return client.withDevice(await lookupFeedback(request, client.keys));
}

async function lookupFeedback(request: NextRequest, keys: ClientKeys) {
  await connection();

  try {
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
          message: "Dữ liệu tra cứu không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const bodyRecord = body as Record<string, unknown>;

    const feedbackId =
      typeof bodyRecord.feedbackId === "string"
        ? bodyRecord.feedbackId.trim()
        : "";

    if (!feedbackId) {
      return NextResponse.json(
        {
          success: false,
          message: "Vui lòng nhập FeedbackID.",
        },
        { status: 400 }
      );
    }

    if (feedbackId.length > 200) {
      return NextResponse.json(
        {
          success: false,
          message: "FeedbackID không hợp lệ.",
        },
        { status: 400 }
      );
    }

    // Kiểm tra giới hạn tra cứu.
    let rateLimit: RateLimitResult;

    try {
      rateLimit = await callBackend<RateLimitResult>(
        "consumeFeedbackLookupRateLimit",
        keys
      );
    } catch (error) {
      console.error("Feedback lookup rate limit failed:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Hệ thống chưa thể kiểm tra giới hạn tra cứu.",
        },
        { status: 503 }
      );
    }

    if (!rateLimit.success) {
      // Ghi lý do từ chối để tìm nguyên nhân.
      console.error(
        "Lookup rate limit check failed:",
        (rateLimit as { message?: string }).message
      );

      return NextResponse.json(
        {
          success: false,
          message: "Không thể kiểm tra giới hạn tra cứu.",
        },
        { status: 503 }
      );
    }

    if (!rateLimit.allowed) {
      const retryAfter = Math.max(
        1,
        rateLimit.retryAfterSeconds || 600
      );

      return NextResponse.json(
        {
          success: false,
          message:
            "Bạn đã tra cứu quá nhiều lần. Vui lòng thử lại sau.",
          retryAfterSeconds: retryAfter,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfter),
          },
        }
      );
    }

    // Tiến hành tra cứu khi còn lượt.
    const result = await callBackend<LookupResult>(
      "getFeedbackById",
      { feedbackId }
    );

    if (!result.success || !result.feedback) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không tìm thấy góp ý.",
        },
        { status: getErrorStatus(result.errorCode, 404) }
      );
    }

    // Chỉ trả nội dung và phản hồi khi lớp dữ liệu xác nhận góp ý
    // đã công khai, hoặc đã xử lý xong và mã có đuôi ngẫu nhiên.
    const isPublic = result.feedback.isPublic === true;
    const canViewContent =
      isPublic || result.feedback.canViewContent === true;

    return NextResponse.json({
      success: true,
      feedback: {
        ...result.feedback,
        isPublic,
        hasSecret: result.feedback.hasSecret === true,
        canViewContent,
        content: canViewContent ? result.feedback.content : "",
        respondedAt: canViewContent ? result.feedback.respondedAt : null,
        responses: canViewContent ? result.feedback.responses : [],
      },
    });
  } catch (error) {
    unstable_rethrow(error);

    console.error("Feedback lookup failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Hệ thống chưa thể tra cứu. Vui lòng thử lại.",
      },
      { status: 502 }
    );
  }
}

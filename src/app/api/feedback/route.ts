
import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getErrorStatus } from "@/lib/api-error";
import { callAppsScript } from "@/lib/app-script";

type CreateFeedbackResult = {
  success: boolean;
  message: string;
  errorCode?: string;
  feedbackId?: string;
  status?: string;
  createdAt?: string;
};

type FeedbackRateLimitResult = {
  success: boolean;
  allowed: boolean;
  remaining?: number;
  retryAfterSeconds?: number;
};

export async function POST(request: NextRequest) {
  // 1. Đọc và kiểm tra dữ liệu JSON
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

  const data = body as Record<string, unknown>;

  const mailboxId =
    typeof data.mailboxId === "string"
      ? data.mailboxId.trim()
      : "";

  const content =
    typeof data.content === "string"
      ? data.content.trim()
      : "";

  const textField = (value: unknown) =>
    typeof value === "string" ? value.trim() : "";

  const senderName = textField(data.senderName);
  const senderPhone = textField(data.senderPhone);
  const senderRank = textField(data.senderRank);
  const senderUnit = textField(data.senderUnit);

  if (
    senderName.length > 100 ||
    senderPhone.length > 20 ||
    senderRank.length > 50 ||
    senderUnit.length > 100
  ) {
    return NextResponse.json(
      { success: false, message: "Thông tin người gửi quá dài." },
      { status: 400 }
    );
  }

  if (!mailboxId) {
    return NextResponse.json(
      { success: false, message: "Thiếu mã hộp thư." },
      { status: 400 }
    );
  }

  if (!content) {
    return NextResponse.json(
      {
        success: false,
        message: "Vui lòng nhập nội dung góp ý.",
      },
      { status: 400 }
    );
  }

  if (mailboxId.length > 100) {
    return NextResponse.json(
      {
        success: false,
        message: "Mã hộp thư không hợp lệ.",
      },
      { status: 400 }
    );
  }

  if (content.length > 5000) {
    return NextResponse.json(
      {
        success: false,
        message: "Nội dung góp ý không được vượt quá 5000 ký tự.",
      },
      { status: 400 }
    );
  }

  try {
    // 2. Lấy IP từ request headers
    const clientIp =
      request.headers.get("x-real-ip")?.trim() ||
      request.headers
        .get("x-forwarded-for")
        ?.split(",")[0]
        .trim() ||
      "unknown";

    // Không gửi IP thật đến Apps Script.
    // Chỉ gửi mã SHA-256 của IP.
    const clientKey = createHash("sha256")
      .update(clientIp)
      .digest("hex");

    // 3. Kiểm tra giới hạn gửi góp ý
    const rateLimit =
      await callAppsScript<FeedbackRateLimitResult>(
        "consumeFeedbackRateLimit",
        { clientKey }
      );

    if (!rateLimit.success) {
      throw new Error("Feedback rate limit check failed.");
    }

    if (!rateLimit.allowed) {
      const retryAfter =
        rateLimit.retryAfterSeconds || 600;

      return NextResponse.json(
        {
          success: false,
          message:
            "Bạn đã gửi quá nhiều góp ý. Vui lòng thử lại sau.",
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

    // 4. Nếu còn lượt, tiến hành tạo góp ý
    const result = await callAppsScript<CreateFeedbackResult>(
      "createFeedback",
      {
        mailboxId,
        content,
        senderName,
        senderPhone,
        senderRank,
        senderUnit,
      }
    );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không thể gửi góp ý.",
        },
        { status: getErrorStatus(result.errorCode, 400) }
      );
    }

    if (!result.feedbackId) {
      console.error(
        "Apps Script did not return a FeedbackID."
      );

      return NextResponse.json(
        {
          success: false,
          message:
            "Không nhận được FeedbackID. Vui lòng liên hệ quản trị viên.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      feedbackId: result.feedbackId,
      status: result.status,
      createdAt: result.createdAt,
    });
  } catch (error) {
    console.error("Create feedback failed:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          "Hệ thống chưa thể tiếp nhận góp ý. Vui lòng thử lại.",
      },
      { status: 503 }
    );
  }
}

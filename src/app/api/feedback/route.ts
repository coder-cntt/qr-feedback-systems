
import { NextRequest, NextResponse } from "next/server";
import { callAppsScript } from "@/lib/app-script";

type CreateFeedbackResult = {
  success: boolean;
  message: string;
  feedbackId?: string;
  trackingCode?: string;
  status?: string;
  createdAt?: string;
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const mailboxId =
      typeof body.mailboxId === "string"
        ? body.mailboxId.trim()
        : "";

    const content =
      typeof body.content === "string"
        ? body.content.trim()
        : "";

    if (!mailboxId) {
      return NextResponse.json(
        { success: false, message: "Thiếu mã hộp thư." },
        { status: 400 }
      );
    }

    if (!content) {
      return NextResponse.json(
        { success: false, message: "Vui lòng nhập nội dung góp ý." },
        { status: 400 }
      );
    }

    if (mailboxId.length > 100) {
      return NextResponse.json(
        { success: false, message: "Mã hộp thư không hợp lệ." },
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

    const result = await callAppsScript<CreateFeedbackResult>(
      "createFeedback",
      {
        mailboxId,
        content,
      }
    );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không thể gửi góp ý.",
        },
        { status: 400 }
      );
    }

    if (!result.trackingCode) {
      console.error("Apps Script did not return a tracking code.");

      return NextResponse.json(
        {
          success: false,
          message: "Không nhận được mã tra cứu. Vui lòng liên hệ quản trị viên.",
        },
        { status: 502 }
      );
    }

    // Chỉ trả mã tra cứu cho người gửi lần này.
    // Không ghi mã tra cứu vào log.
    return NextResponse.json({
      success: true,
      message: result.message,
      trackingCode: result.trackingCode,
      status: result.status,
      createdAt: result.createdAt,
    });
  } catch (error) {
    console.error("Create feedback failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Hệ thống chưa thể tiếp nhận góp ý. Vui lòng thử lại.",
      },
      { status: 502 }
    );
  }
}

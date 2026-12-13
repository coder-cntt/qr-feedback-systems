
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { callAppsScript } from "@/lib/app-script";

type LookupResult = {
  success: boolean;
  message?: string;
  feedback?: {
    feedbackId: string;
    mailboxId: string;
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

export async function POST(request: Request) {
  await connection();

  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Dữ liệu gửi lên không hợp lệ." },
        { status: 400 }
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, message: "Dữ liệu tra cứu không hợp lệ." },
        { status: 400 }
      );
    }

    const bodyRecord = body as Record<string, unknown>;

    const trackingCode =
    typeof bodyRecord.trackingCode === "string"
        ? bodyRecord.trackingCode.trim()
        : "";

    if (!trackingCode) {
      return NextResponse.json(
        { success: false, message: "Vui lòng nhập mã tra cứu." },
        { status: 400 }
      );
    }

    if (trackingCode.length > 200) {
      return NextResponse.json(
        { success: false, message: "Mã tra cứu không hợp lệ." },
        { status: 400 }
      );
    }

    const result = await callAppsScript<LookupResult>(
      "getFeedbackByTrackingCode",
      { trackingCode }
    );

    if (!result.success || !result.feedback) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không tìm thấy góp ý.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      feedback: result.feedback,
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

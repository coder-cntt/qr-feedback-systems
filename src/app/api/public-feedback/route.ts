
import { NextResponse } from "next/server";
import { callAppsScript } from "@/lib/app-script";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

type PublicFeedbackResponse = {
  success: boolean;
  message?: string;
  stats?: {
    resolvedPublicCount: number;
    mailboxCount: number;
  };
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  
  items?: Array<{
    mailboxName: string;
    location: string;
    content: string;

    // Toàn bộ phản hồi của góp ý
    responses: Array<{
      responseId: string;
      content: string;
      createdAt: string | null;
    }>;

    // Giữ lại để tương thích dữ liệu cũ
    responseContent?: string;

    resolvedAt: string | null;
  }>;
};

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;

    const page = Math.max(
      1,
      Number(searchParams.get("page")) || 1
    );

    const pageSize = Math.min(
      50,
      Math.max(1, Number(searchParams.get("pageSize")) || 9)
    );

    const mailboxId = (searchParams.get("mailboxId") || "").trim();
    const keyword = (searchParams.get("keyword") || "").trim();

    const result = await callAppsScript<PublicFeedbackResponse>(
      "listPublicResolvedFeedbacks",
      {
        page,
        pageSize,
        mailboxId,
        keyword,
      }
    );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "Không thể tải danh sách góp ý công khai. Vui lòng thử lại sau.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    unstable_rethrow(error);

    console.error("Get public feedback failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Không thể tải danh sách góp ý công khai. Vui lòng thử lại sau.",
      },
      { status: 502 }
    );
  }
}
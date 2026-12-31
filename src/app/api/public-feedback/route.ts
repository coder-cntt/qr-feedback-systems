import { unstable_rethrow } from "next/navigation";
import { connection, NextResponse } from "next/server";

import { getPublicFeedback } from "@/lib/public-data";

function readNumber(value: string | null, fallback: number, max: number) {
  const number = Math.floor(Number(value));

  return number >= 1 ? Math.min(number, max) : fallback;
}

export async function GET(request: Request) {
  await connection();

  try {
    const params = new URL(request.url).searchParams;

    return NextResponse.json(
      await getPublicFeedback({
        page: readNumber(params.get("page"), 1, 100_000),
        pageSize: readNumber(params.get("pageSize"), 9, 50),
        mailboxId: (params.get("mailboxId") || "").trim().slice(0, 100),
        keyword: (params.get("keyword") || "").trim().slice(0, 200),
      })
    );
  } catch (error) {
    unstable_rethrow(error);

    console.error("Get public feedback failed:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          "Không thể tải danh sách góp ý công khai. Vui lòng thử lại sau.",
      },
      { status: 502 }
    );
  }
}

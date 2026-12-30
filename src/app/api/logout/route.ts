
import { NextRequest, NextResponse } from "next/server";

import { destroyAuthSession } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");

  if (
    origin &&
    origin !== new URL(request.url).origin
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Nguồn yêu cầu không hợp lệ.",
      },
      { status: 403 }
    );
  }

  await destroyAuthSession();

  return NextResponse.json({
    success: true,
    message: "Đăng xuất thành công.",
  });
}

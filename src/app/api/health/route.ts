import { connection, NextResponse } from "next/server";

import { callBackend } from "@/lib/backend";

/** Kiểm tra kết nối cơ sở dữ liệu sau khi triển khai. */
export async function GET() {
  await connection();

  const result = await callBackend<{ success: boolean; message: string }>(
    "ping"
  );

  return NextResponse.json(result, { status: result.success ? 200 : 502 });
}

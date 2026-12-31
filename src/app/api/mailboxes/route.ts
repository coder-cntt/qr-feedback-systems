
import { NextResponse } from "next/server";
import { callAppsScript } from "@/lib/app-script";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

type Mailbox = {
  mailboxId: string;
  name: string;
  description: string;
  location: string;
  unitName?: string;
};

export async function GET(request: Request) {
  await connection();

  try {
    const mailboxes = await callAppsScript<Mailbox[]>(
      "listActiveMailboxes"
    );

    // Khi có lỗi, Apps Script trả object { success: false } thay vì mảng.
    if (!Array.isArray(mailboxes)) {
      throw new Error("Apps Script did not return a mailbox list.");
    }

    return NextResponse.json({
      success: true,
      mailboxes,
    });
  } catch (error) {
    unstable_rethrow(error);

    console.error("Get mailboxes failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Không thể tải danh sách hòm thư. Vui lòng thử lại sau.",
      },
      { status: 502 }
    );
  }
}
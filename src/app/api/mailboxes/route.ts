
import { NextResponse } from "next/server";
import { callAppsScript } from "@/lib/app-script";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

type Mailbox = {
  mailboxId: string;
  name: string;
  description: string;
  location: string;
};

export async function GET(request: Request) {
  await connection();

  try {
    const mailboxes = await callAppsScript<Mailbox[]>(
      "listActiveMailboxes"
    );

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
        message: "Unable to load mailboxes.",
      },
      { status: 502 }
    );
  }
}
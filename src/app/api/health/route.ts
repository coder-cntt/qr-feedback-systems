
import { NextResponse } from "next/server";
import { callAppsScript } from "@/lib/app-script";
import { unstable_rethrow } from "next/navigation";

type HealthResponse = {
  success: boolean;
  message?: string;
  version?: string;
};

export async function GET(request: Request) {
   request.headers.get("host");
  try {
    const result = await callAppsScript<HealthResponse>("ping");

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message ?? "Apps Script rejected the request.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Next.js connected to Google Apps Script.",
      appsScriptVersion: result.version,
    });
  } catch (error) {
     unstable_rethrow(error);
    console.error("Health check failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to connect to Google Apps Script.",
      },
      { status: 502 }
    );
  }
}

import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { jsonError } from "@/lib/admin-api";
import { getErrorStatus } from "@/lib/api-error";
import { readAsUser } from "@/lib/auth";
import { callBackend } from "@/lib/backend";
import { getPeriods, type PeriodKind } from "@/lib/period";
import { buildReport, type ReportData } from "@/lib/report";
import { DEFAULT_TOPICS } from "@/lib/topics";

const KINDS: PeriodKind[] = ["month", "quarter", "half", "year", "custom"];

export async function GET(request: Request) {
  await connection();

  try {
    const params = new URL(request.url).searchParams;
    const kind = KINDS.find((item) => item === params.get("kind"));
    const periods =
      kind &&
      getPeriods({
        kind,
        year: Number(params.get("year")),
        index: Number(params.get("index")),
        from: params.get("from") ?? "",
        to: params.get("to") ?? "",
      });

    if (!periods) return jsonError("Khoảng thời gian không hợp lệ.", 400);

    if (periods.current.start.getTime() > Date.now()) {
      return jsonError("Kỳ báo cáo này chưa bắt đầu.", 400);
    }

    const read = await readAsUser((actorUserId) =>
      callBackend<
        ReportData & { success: boolean; errorCode?: string; message?: string }
      >("getReportData", {
        from: periods.current.start.toISOString(),
        to: periods.current.end.toISOString(),
        unitId: (params.get("unitId") ?? "").trim().slice(0, 100),
        actorUserId,
      })
    );

    if (!read) return jsonError("Vui lòng đăng nhập để tiếp tục.", 401);

    const { result } = read;

    if (!result.success) {
      return jsonError(
        result.message || "Không thể tải số liệu báo cáo.",
        getErrorStatus(result.errorCode, 502)
      );
    }

    return Response.json({
      success: true,
      report: buildReport(result, periods, DEFAULT_TOPICS),
    });
  } catch (error) {
    unstable_rethrow(error);

    console.error("Build report failed:", error);

    return jsonError("Hệ thống chưa thể tải số liệu báo cáo.", 502);
  }
}

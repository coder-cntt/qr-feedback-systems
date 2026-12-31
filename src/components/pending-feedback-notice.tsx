"use client";

import Link from "next/link";

import { useAdminData } from "@/lib/admin-client";

// Mỗi lần hỏi là một lượt gọi Apps Script nên không hỏi dày. Tab ẩn thì không hỏi.
const REFRESH_MS = 10 * 60 * 1000;

// Dùng chung với trang Tổng quan nên chỉ tốn một lượt hỏi.
export const SUMMARY_URL = "/api/admin/feedback?page=1&pageSize=5";

type SummaryResult = {
  success: boolean;
  viewer?: { role: string };
  stats?: Record<string, number>;
};

export default function PendingFeedbackNotice() {
  const { data } = useAdminData<SummaryResult>(SUMMARY_URL, {
    refreshInterval: REFRESH_MS,
  });
  const stats = data?.stats;
  // STAFF chỉ được nhắc về góp ý của đơn vị mình.
  const prefix = data?.viewer?.role === "STAFF" ? "MY_UNIT_" : "";
  const counts = {
    NEW: stats?.[`${prefix}NEW`] ?? 0,
    IN_PROGRESS: stats?.[`${prefix}IN_PROGRESS`] ?? 0,
  };

  const hasNew = counts.NEW > 0;
  const hasInProgress = counts.IN_PROGRESS > 0;

  return (
    <div role="status">
      {(hasNew || hasInProgress) && (
        <div
          className={`mb-3 flex flex-col gap-3 rounded-2xl border px-4 py-3 shadow-sm sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
            hasNew
              ? "border-amber-300 bg-amber-50"
              : "border-[#DCE4C8] bg-white"
          }`}
        >
          <div className="min-w-0">
            <p
              className={`text-base font-bold ${
                hasNew ? "text-amber-900" : "text-slate-800"
              }`}
            >
              {hasNew
                ? `Có ${counts.NEW.toLocaleString("vi-VN")} góp ý mới chưa được xử lý`
                : "Không có góp ý mới"}
            </p>

            {hasInProgress && (
              <Link
                href="/quan-tri/danh-sach?status=IN_PROGRESS"
                className="inline-flex min-h-9 items-center text-sm font-medium text-slate-700 underline"
              >
                {counts.IN_PROGRESS.toLocaleString("vi-VN")} góp ý đang xử lý, chưa giải quyết xong
              </Link>
            )}
          </div>

          {hasNew && (
            <Link
              href="/quan-tri/danh-sach?status=NEW"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-white transition hover:bg-primary-dark"
            >
              Xem góp ý mới →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

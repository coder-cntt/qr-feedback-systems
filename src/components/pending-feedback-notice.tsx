"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Trang chi tiết phát sự kiện này sau khi đổi trạng thái góp ý.
export const FEEDBACK_UPDATED_EVENT = "feedback-updated";

const REFRESH_MS = 2 * 60 * 1000;

type Counts = { NEW: number; IN_PROGRESS: number };

export default function PendingFeedbackNotice() {
  const pathname = usePathname();
  const [counts, setCounts] = useState<Counts | null>(null);

  useEffect(() => {
    let controller: AbortController | null = null;

    async function load() {
      if (document.hidden) return;

      controller?.abort();
      const current = new AbortController();
      controller = current;

      try {
        const response = await fetch("/api/admin/feedback?page=1&pageSize=1", {
          cache: "no-store",
          signal: current.signal,
        });
        const result = await response.json();

        if (response.ok && result.success && result.stats) {
          // STAFF chỉ được nhắc về góp ý của đơn vị mình.
          const isStaff = result.viewer?.role === "STAFF";
          const { stats } = result;

          setCounts({
            NEW: Number(isStaff ? stats.MY_UNIT_NEW : stats.NEW) || 0,
            IN_PROGRESS:
              Number(
                isStaff ? stats.MY_UNIT_IN_PROGRESS : stats.IN_PROGRESS
              ) || 0,
          });
        }
      } catch {
        // Lỗi tạm thời: giữ số cũ và thử lại ở lần sau.
      }
    }

    void load();

    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    window.addEventListener(FEEDBACK_UPDATED_EVENT, load);

    return () => {
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener(FEEDBACK_UPDATED_EVENT, load);
    };
  }, [pathname]);

  const hasNew = counts !== null && counts.NEW > 0;
  const hasInProgress = counts !== null && counts.IN_PROGRESS > 0;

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

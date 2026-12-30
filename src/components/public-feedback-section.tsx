
"use client";

import { FormEvent, useEffect, useState } from "react";
import ExpandableText from "@/components/expandable-text";
import { formatMailboxName } from "@/lib/mailbox-name";

type Mailbox = {
  mailboxId: string;
  name: string;
  description?: string;
  location?: string;
};

type PublicFeedback = {
  mailboxName: string;
  location: string;
  content: string;

  // Thời điểm gửi góp ý.
  createdAt: string | null;

  responses?: Array<{
    responseId: string;
    content: string;
    createdAt: string | null;
  }>;

  responseContent?: string;
  resolvedAt: string | null;
};

type PublicFeedbackApiResponse = {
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
  items?: PublicFeedback[];
};

type Props = {
  mailboxes: Mailbox[];
};

function formatDateTime(value: string | null) {
  if (!value) return "Chưa có thông tin";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Chưa có thông tin";
  }

  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function formatDate(value: string | null) {
  if (!value) return "Chưa có thông tin";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Chưa có thông tin";
  }

  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}


function getPageNumbers(currentPage: number, totalPages: number) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "...", totalPages];
  }

  if (currentPage >= totalPages - 3) {
    return [
      1,
      "...",
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ];
  }

  return [
    1,
    "...",
    currentPage - 1,
    currentPage,
    currentPage + 1,
    "...",
    totalPages,
  ];
}

export default function PublicFeedbackSection({ mailboxes }: Props) {
  const [items, setItems] = useState<PublicFeedback[]>([]);
  const [resolvedPublicCount, setResolvedPublicCount] = useState(0);
  const [mailboxCount, setMailboxCount] = useState(0);

  const [keywordInput, setKeywordInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [mailboxId, setMailboxId] = useState("");

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadPublicFeedback() {
      setLoading(true);
      setError("");

      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "9",
        });

        if (mailboxId) {
          params.set("mailboxId", mailboxId);
        }

        if (keyword) {
          params.set("keyword", keyword);
        }

        const response = await fetch(
          `/api/public-feedback?${params.toString()}`,
          {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          throw new Error("Không thể tải danh sách góp ý.");
        }

        const result =
          (await response.json()) as PublicFeedbackApiResponse;

        if (!result.success) {
          throw new Error(
            result.message || "Không thể tải danh sách góp ý."
          );
        }

        setItems(result.items || []);
        setResolvedPublicCount(
          result.stats?.resolvedPublicCount || 0
        );
        setMailboxCount(result.stats?.mailboxCount || 0);
        setTotal(result.pagination?.total || 0);
        setTotalPages(result.pagination?.totalPages || 0);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi tải dữ liệu."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadPublicFeedback();

    return () => controller.abort();
  }, [page, keyword, mailboxId]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setKeyword(keywordInput.trim());
  }

  function handleMailboxChange(value: string) {
    setMailboxId(value);
    setPage(1);
  }

  return (
    <section className="bg-background py-6 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-4 max-w-3xl text-center sm:mb-12">
          <p className="hidden text-sm font-semibold uppercase tracking-wider text-primary sm:block">
            Công khai và minh bạch
          </p>

          <h2 className="text-xl font-bold tracking-tight sm:mt-2 text-slate-900 sm:text-3xl">
            Góp ý đã được giải quyết
          </h2>

          <p className="mt-3 hidden text-base leading-7 text-slate-600 sm:block">
            Theo dõi những ý kiến đã được tiếp nhận, xử lý và công khai
            phản hồi.
          </p>
        </div>

        {/* Thống kê */}
        <div className="mx-auto mb-3 grid max-w-3xl grid-cols-2 gap-2 sm:mb-8 sm:gap-5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-primary-light bg-white px-3 py-2 shadow-sm sm:block sm:rounded-2xl sm:p-5 sm:text-center">
            <p className="text-xs leading-4 text-slate-600 sm:text-sm">
              Góp ý đã giải quyết
            </p>
            <p className="text-xl font-bold tabular-nums text-primary sm:mt-2 sm:text-3xl">
              {resolvedPublicCount}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-primary-light bg-white px-3 py-2 shadow-sm sm:block sm:rounded-2xl sm:p-5 sm:text-center">
            <p className="text-xs leading-4 text-slate-600 sm:text-sm">
              Hòm thư có góp ý
            </p>
            <p className="text-xl font-bold tabular-nums text-primary sm:mt-2 sm:text-3xl">
              {mailboxCount}
            </p>
          </div>
        </div>

        {/* Tìm kiếm và bộ lọc */}
        <form
          onSubmit={handleSearch}
          className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:mb-8 sm:grid-cols-[1fr_240px_auto] sm:gap-3 sm:p-4"
        >
          <input
            type="search"
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            placeholder="Tìm theo nội dung góp ý..."
            className="col-span-2 h-11 min-w-0 rounded-xl border border-slate-300 px-4 sm:col-span-1 sm:h-12 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary-light"
          />

          <select
            value={mailboxId}
            onChange={(event) => handleMailboxChange(event.target.value)}
            className="h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 sm:h-12 text-base text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary-light"
          >
            <option value="">Tất cả hòm thư</option>
            {mailboxes.map((mailbox) => (
              <option key={mailbox.mailboxId} value={mailbox.mailboxId}>
                {mailbox.name}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="h-11 rounded-xl bg-primary px-4 sm:h-12 sm:px-6 text-base font-semibold text-white transition hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            Tìm kiếm
          </button>
        </form>

        {/* Số lượng kết quả */}
        {/* Tiêu đề danh sách và chú giải */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 sm:mb-5 sm:px-5 sm:py-3">
          {/* Tiêu đề và số lượng */}
          <div className="flex min-w-0 items-center gap-3">
            <h3 className="text-sm font-bold text-slate-800 sm:text-base">
              Danh sách góp ý công khai
            </h3>

            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
              {total} kết quả
            </span>
          </div>

          {/* Chú giải màu sắc */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-sm bg-blue-500" />
              <span className="text-xs font-medium text-slate-600 sm:text-sm">
                Nội dung góp ý
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-sm bg-emerald-500" />
              <span className="text-xs font-medium text-slate-600 sm:text-sm">
                Phản hồi từ đơn vị
              </span>
            </div>
          </div>
        </div>

        {/* Trạng thái tải dữ liệu */}
        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center text-slate-600">
            Đang tải danh sách góp ý...
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-6 text-center text-red-700"
          >
            {error}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center">
            <p className="font-semibold text-slate-800">
              Chưa có góp ý phù hợp
            </p>
            <p className="mt-2 text-sm text-slate-500">
              Vui lòng thử từ khóa hoặc hòm thư khác.
            </p>
          </div>
        )}

        {/* Danh sách thẻ */}      
        {/* Chú giải màu sắc */}
        {!loading && !error && items.length > 0 && (
          <>
            {/* Danh sách góp ý */}
            <div className="space-y-3 sm:space-y-4">
              {items.map((item, index) => (
                <article
                  key={`${item.resolvedAt || "feedback"}-${index}`}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                >
                  {/* Thông tin hòm thư */}
                  <div className="border-b border-slate-100 px-3 py-2 sm:px-5 sm:py-3">
                    <h4 className="break-words text-base font-bold text-slate-900">
                      {formatMailboxName(item.mailboxName)}
                    </h4>

                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      {item.location && (
                        <p className="break-words text-sm text-slate-600">
                          {item.location}
                        </p>
                      )}

                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                        Đã giải quyết{" "}
                        {item.resolvedAt && (
                          <time dateTime={item.resolvedAt}>
                            {formatDate(item.resolvedAt)}
                          </time>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 p-2 sm:p-3">
                    {/* Nội dung góp ý */}
                    <div className="rounded-xl border border-blue-200 border-l-4 border-l-blue-500 bg-blue-50/80 px-3 py-2 sm:px-4 sm:py-3">
                      <ExpandableText text={item.content} />

                      <p className="mt-1 text-right text-xs text-blue-800">
                        Gửi lúc: <time>{formatDateTime(item.createdAt)}</time>
                      </p>
                    </div>

                    {/* Phản hồi từ đơn vị */}
                    {item.responses && item.responses.length > 0 ? (
                      item.responses.map((response) => (
                        <div
                          key={response.responseId}
                          className="rounded-xl border border-emerald-200 border-l-4 border-l-emerald-500 bg-emerald-50/80 px-3 py-2 sm:px-4 sm:py-3"
                        >
                          <ExpandableText text={response.content} />

                          <p className="mt-1 text-right text-xs text-emerald-800">
                            Phản hồi lúc:{" "}
                            <time>{formatDateTime(response.createdAt)}</time>
                          </p>
                        </div>
                      ))
                    ) : item.responseContent ? (
                      <div className="rounded-xl border border-emerald-200 border-l-4 border-l-emerald-500 bg-emerald-50/80 px-3 py-2 sm:px-4 sm:py-3">
                        <ExpandableText text={item.responseContent} />
                      </div>
                    ) : (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                        Chưa có phản hồi được công khai cho ý kiến này.
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {/* Phân trang */}
        {!loading && !error && totalPages > 1 && (
        <nav
            aria-label="Phân trang góp ý"
            className="mt-8 flex flex-col items-center gap-4"
        >
            <div className="flex flex-wrap items-center justify-center gap-2">
            {/* Trang trước */}
            <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1}
                className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
                Trang trước
            </button>

            {/* Các số trang */}
            {getPageNumbers(page, totalPages).map((pageNumber, index) => {
                if (pageNumber === "...") {
                return (
                    <span
                    key={`ellipsis-${index}`}
                    aria-hidden="true"
                    className="px-1 text-slate-400"
                    >
                    ...
                    </span>
                );
                }

                const pageNumberValue = pageNumber as number;
                const isCurrentPage = page === pageNumberValue;

                return (
                <button
                    key={pageNumberValue}
                    type="button"
                    onClick={() => setPage(pageNumberValue)}
                    aria-current={isCurrentPage ? "page" : undefined}
                    aria-label={`Trang ${pageNumberValue}`}
                    className={`h-10 min-w-10 rounded-xl border px-3 text-sm font-semibold transition ${
                    isCurrentPage
                        ? "border-primary bg-primary text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-primary-light"
                    }`}
                >
                    {pageNumberValue}
                </button>
                );
            })}

            {/* Trang sau */}
            <button
                type="button"
                onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
                }
                disabled={page >= totalPages}
                className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
                Trang sau
            </button>
            </div>

            <p className="text-sm text-slate-500">
            Trang {page} / {totalPages} · Tổng cộng {total} góp ý
            </p>
        </nav>
        )}
      </div>
    </section>
  );
}

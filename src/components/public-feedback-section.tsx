
"use client";

import { FormEvent, useEffect, useState } from "react";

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
    <section className="bg-slate-50 py-14 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary">
            Công khai và minh bạch
          </p>

          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Góp ý đã được giải quyết
          </h2>

          <p className="mt-3 text-base leading-7 text-slate-600">
            Theo dõi những ý kiến đã được tiếp nhận, xử lý và công khai
            phản hồi.
          </p>
        </div>

        {/* Thống kê */}
        <div className="mx-auto mb-8 grid max-w-3xl grid-cols-2 gap-3 sm:gap-5">
          <div className="rounded-2xl border border-primary-light bg-white p-5 text-center shadow-sm">
            <p className="text-sm text-slate-600">
              Góp ý đã giải quyết
            </p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-primary">
              {resolvedPublicCount}
            </p>
          </div>

          <div className="rounded-2xl border border-primary-light bg-white p-5 text-center shadow-sm">
            <p className="text-sm text-slate-600">
              Hộp thư có góp ý
            </p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-primary">
              {mailboxCount}
            </p>
          </div>
        </div>

        {/* Tìm kiếm và bộ lọc */}
        <form
          onSubmit={handleSearch}
          className="mb-8 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_240px_auto]"
        >
          <input
            type="search"
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            placeholder="Tìm theo nội dung góp ý..."
            className="h-12 min-w-0 rounded-xl border border-slate-300 px-4 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary-light"
          />

          <select
            value={mailboxId}
            onChange={(event) => handleMailboxChange(event.target.value)}
            className="h-12 min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary-light"
          >
            <option value="">Tất cả hộp thư</option>
            {mailboxes.map((mailbox) => (
              <option key={mailbox.mailboxId} value={mailbox.mailboxId}>
                {mailbox.name}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="h-12 rounded-xl bg-primary px-6 text-base font-semibold text-white transition hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            Tìm kiếm
          </button>
        </form>

        {/* Số lượng kết quả */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-800">
            Danh sách góp ý công khai
          </h3>

          <p className="text-sm text-slate-500">
            {total} kết quả
          </p>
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
              Vui lòng thử từ khóa hoặc hộp thư khác.
            </p>
          </div>
        )}

        {/* Danh sách thẻ */}
        {!loading && !error && items.length > 0 && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item, index) => (
              <article
                key={`${item.resolvedAt || "feedback"}-${index}`}
                className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-primary-light px-3 py-1 text-xs font-semibold text-primary-dark">
                    Đã giải quyết
                  </span>

                  <time className="text-xs text-slate-500">
                    {formatDate(item.resolvedAt)}
                  </time>
                </div>

                <h4 className="mt-4 font-semibold text-slate-900">
                  {item.mailboxName}
                </h4>

                {item.location && (
                  <p className="mt-1 text-sm text-slate-500">
                    {item.location}
                  </p>
                )}

                <div className="mt-4 flex-1">
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                    {item.content}
                  </p>
                </div>

                {((item.responses && item.responses.length > 0) ||
                  item.responseContent) && (
                  <div className="mt-5 rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-primary-dark">
                      Lịch sử phản hồi
                      {item.responses?.length
                        ? ` (${item.responses.length})`
                        : ""}
                    </p>

                    {item.responses && item.responses.length > 0 ? (
                      <div className="mt-3 space-y-3">
                        {item.responses.map((response) => (
                          <div
                            key={response.responseId}
                            className="border-b border-slate-200 pb-3 last:border-0 last:pb-0"
                          >
                            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                              {response.content}
                            </p>

                            {response.createdAt && (
                              <p className="mt-1 text-xs text-slate-400">
                                {formatDate(response.createdAt)}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                        {item.responseContent}
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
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
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-teal-50"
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

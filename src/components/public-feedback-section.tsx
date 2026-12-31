
"use client";

import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import ExpandableText from "@/components/expandable-text";
import { formatMailboxName } from "@/lib/mailbox-name";

type Mailbox = {
  mailboxId: string;
  name: string;
  description?: string;
  location?: string;
  // Đơn vị phụ trách; rỗng khi hòm thư chưa được gán.
  unitName?: string;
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
  mailboxesLoading: boolean;
};

// Số góp ý mới nhất hiển thị trong mỗi cột.
const COLUMN_SIZE = 5;
const DETAIL_SIZE = 10;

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

// Số cột theo bề rộng màn hình: điện thoại 1, máy tính bảng 2, máy tính 3.
function subscribeWidth(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function useColumnCount() {
  return useSyncExternalStore(
    subscribeWidth,
    () => (window.innerWidth >= 1024 ? 3 : window.innerWidth >= 640 ? 2 : 1),
    () => 3
  );
}

function usePublicFeedback(
  mailboxId: string,
  keyword: string,
  page: number,
  pageSize: number
) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });

  if (mailboxId) params.set("mailboxId", mailboxId);
  if (keyword) params.set("keyword", keyword);

  const query = params.toString();

  const [state, setState] = useState<{
    query: string;
    data: PublicFeedbackApiResponse | null;
    error: string;
  }>({ query: "", data: null, error: "" });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(`/api/public-feedback?${query}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        const data = (await response.json()) as PublicFeedbackApiResponse;

        if (!response.ok || !data.success) {
          throw new Error("Không thể tải danh sách góp ý.");
        }

        setState({ query, data, error: "" });
      } catch {
        if (controller.signal.aborted) return;

        setState({
          query,
          data: null,
          error: "Không thể tải danh sách góp ý.",
        });
      }
    }

    load();

    return () => controller.abort();
  }, [query]);

  // Kết quả của truy vấn cũ được coi là đang tải.
  const loading = state.query !== query;

  return {
    loading,
    data: loading ? null : state.data,
    error: loading ? "" : state.error,
  };
}

function FeedbackCard({
  item,
}: {
  item: PublicFeedback;
}) {
  const [showAll, setShowAll] = useState(false);

  const responses = item.responses?.length
    ? item.responses
    : item.responseContent
      ? [{ responseId: "legacy", content: item.responseContent, createdAt: null }]
      : [];

  const visible = showAll ? responses : responses.slice(-1);

  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="border-l-4 border-blue-500 pl-3">
        <ExpandableText text={item.content} lines={3} />
      </div>

      <div className="mt-2 space-y-2">
        {visible.map((response) => (
          <div
            key={response.responseId}
            className="rounded-lg border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2"
          >
            <ExpandableText text={response.content} lines={2} />
          </div>
        ))}

        {responses.length === 0 && (
          <p className="text-xs font-medium text-amber-800">
            Chưa có phản hồi công khai.
          </p>
        )}

        {responses.length > 1 && (
          <button
            type="button"
            aria-expanded={showAll}
            onClick={() => setShowAll((value) => !value)}
            className="min-h-9 text-sm font-semibold text-primary underline"
          >
            {showAll ? "Chỉ xem phản hồi mới nhất" : `Xem cả ${responses.length} phản hồi`}
          </button>
        )}
      </div>

      <p className="mt-2 text-xs leading-5 text-slate-600">
        Gửi {formatDateTime(item.createdAt)}
        <br />
        Giải quyết {formatDate(item.resolvedAt)}
      </p>
    </article>
  );
}

/** Đơn vị phụ trách và địa điểm đặt hòm thư, trên cùng một dòng. */
function MailboxPlace({ mailbox }: { mailbox: Mailbox }) {
  if (!mailbox.unitName && !mailbox.location) return null;

  return (
    <p className="break-words text-sm text-slate-600">
      {mailbox.unitName && (
        <strong className="font-semibold text-primary">
          {mailbox.unitName}
        </strong>
      )}
      {mailbox.unitName && mailbox.location && " · "}
      {mailbox.location}
    </p>
  );
}

function StatusBox({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-slate-200 bg-white px-3 py-6 text-center text-sm text-slate-600">
      {children}
    </p>
  );
}

function MailboxColumn({
  mailbox,
  keyword,
  onViewAll,
}: {
  mailbox: Mailbox;
  keyword: string;
  onViewAll: () => void;
}) {
  const { data, loading, error } = usePublicFeedback(
    mailbox.mailboxId,
    keyword,
    1,
    COLUMN_SIZE
  );

  const total = data?.pagination?.total ?? 0;
  const items = data?.items ?? [];

  return (
    <div className="min-w-0 space-y-3">
      <div className="border-b-4 border-primary pb-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 break-words text-base font-bold text-slate-900">
            {formatMailboxName(mailbox.name)}
          </h3>

          {!loading && !error && (
            <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-primary">
              {total} góp ý
            </span>
          )}
        </div>

        <MailboxPlace mailbox={mailbox} />
      </div>

      {loading && <StatusBox>Đang tải...</StatusBox>}
      {error && <StatusBox>{error}</StatusBox>}

      {!loading && !error && items.length === 0 && (
        <StatusBox>
          {keyword ? "Không có góp ý phù hợp." : "Chưa có góp ý công khai."}
        </StatusBox>
      )}

      {items.map((item, index) => (
        <FeedbackCard key={`${item.createdAt}-${index}`} item={item} />
      ))}

      {total > COLUMN_SIZE && (
        <button
          type="button"
          onClick={onViewAll}
          className="min-h-11 w-full rounded-xl border border-primary bg-white px-3 text-sm font-semibold text-primary hover:bg-primary-light"
        >
          Xem tất cả {total} góp ý
        </button>
      )}
    </div>
  );
}

function MailboxDetail({
  mailbox,
  keyword,
  onBack,
}: {
  mailbox: Mailbox;
  keyword: string;
  onBack: () => void;
}) {
  const [page, setPage] = useState(1);
  const { data, loading, error } = usePublicFeedback(
    mailbox.mailboxId,
    keyword,
    page,
    DETAIL_SIZE
  );

  const items = data?.items ?? [];
  // Giữ số trang đã biết để thanh phân trang không biến mất khi đang tải.
  const [knownPages, setKnownPages] = useState(0);
  const totalPages = data?.pagination?.totalPages ?? knownPages;

  if (data && totalPages !== knownPages) setKnownPages(totalPages);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-bold text-slate-900">
            {formatMailboxName(mailbox.name)}
          </h3>
          <MailboxPlace mailbox={mailbox} />
        </div>

        <button
          type="button"
          onClick={onBack}
          className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700"
        >
          ← Xem theo cột
        </button>
      </div>

      {loading && <StatusBox>Đang tải...</StatusBox>}
      {error && <StatusBox>{error}</StatusBox>}
      {!loading && !error && items.length === 0 && (
        <StatusBox>Không có góp ý phù hợp.</StatusBox>
      )}

      <div className="grid items-start gap-3 md:grid-cols-2">
        {items.map((item, index) => (
          <FeedbackCard key={`${page}-${item.createdAt}-${index}`} item={item} />
        ))}
      </div>

      {totalPages > 1 && (
        <nav aria-label="Phân trang góp ý" className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {getPageNumbers(page, totalPages).map((value, index) =>
            typeof value === "number" ? (
              <button
                key={value}
                type="button"
                onClick={() => setPage(value)}
                aria-current={page === value ? "page" : undefined}
                aria-label={`Trang ${value}`}
                className={`h-10 min-w-10 rounded-xl border px-3 text-sm font-semibold ${
                  page === value
                    ? "border-primary bg-primary text-white"
                    : "border-slate-300 bg-white text-slate-700"
                }`}
              >
                {value}
              </button>
            ) : (
              <span key={`gap-${index}`} aria-hidden="true">...</span>
            )
          )}
        </nav>
      )}
    </div>
  );
}

export default function PublicFeedbackSection({
  mailboxes,
  mailboxesLoading,
}: Props) {
  const [keywordInput, setKeywordInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [start, setStart] = useState(0);

  const columns = useColumnCount();
  const stats = usePublicFeedback("", "", 1, 1).data?.stats;

  const selected = mailboxes.find((item) => item.mailboxId === selectedId);
  const first =
    start < mailboxes.length ? Math.floor(start / columns) * columns : 0;
  const visible = mailboxes.slice(first, first + columns);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setKeyword(keywordInput.trim());
  }

  const arrowClass =
    "h-11 w-11 rounded-xl border border-slate-300 bg-white text-lg font-bold text-primary disabled:opacity-40";

  return (
    <section className="bg-background py-6 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
          <div>
            <p className="hidden text-sm font-semibold uppercase tracking-wider text-primary sm:block">
              Công khai và minh bạch
            </p>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:mt-1 sm:text-3xl">
              Góp ý đã được giải quyết
            </h2>
          </div>

          {stats && (
            <p className="text-sm text-slate-700">
              <strong className="text-lg text-primary">{stats.resolvedPublicCount}</strong> góp ý
              {" · "}
              <strong className="text-lg text-primary">{stats.mailboxCount}</strong> hòm thư
            </p>
          )}
        </div>

        <form
          onSubmit={handleSearch}
          className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[1fr_260px_auto] lg:grid-cols-[1fr_400px_auto]"
        >
          <input
            type="search"
            aria-label="Tìm theo nội dung góp ý"
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            placeholder="Tìm theo nội dung góp ý..."
            className="col-span-2 h-11 min-w-0 rounded-xl border border-slate-300 px-4 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary-light sm:col-span-1"
          />

          <select
            aria-label="Chọn hòm thư"
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            className="h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base"
          >
            <option value="">Tất cả hòm thư</option>
            {mailboxes.map((mailbox) => (
              <option key={mailbox.mailboxId} value={mailbox.mailboxId}>
                {mailbox.unitName
                  ? `${mailbox.name} (${mailbox.unitName})`
                  : mailbox.name}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="h-11 rounded-xl bg-primary px-5 text-base font-semibold text-white hover:bg-primary-dark"
          >
            Tìm kiếm
          </button>
        </form>

        {selected ? (
          <MailboxDetail
            key={`${selected.mailboxId}-${keyword}`}
            mailbox={selected}
            keyword={keyword}
            onBack={() => setSelectedId("")}
          />
        ) : mailboxesLoading ? (
          <StatusBox>Đang tải danh sách hòm thư...</StatusBox>
        ) : mailboxes.length === 0 ? (
          <StatusBox>Chưa có hòm thư để hiển thị.</StatusBox>
        ) : (
          <>
            {/* Điện thoại: chọn hòm thư bằng nút */}
            {columns === 1 && mailboxes.length > 1 && (
              <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
                {mailboxes.map((mailbox, index) => (
                  <button
                    key={mailbox.mailboxId}
                    type="button"
                    aria-pressed={index === first}
                    onClick={() => setStart(index)}
                    className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold ${
                      index === first
                        ? "border-primary bg-primary text-white"
                        : "border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    {mailbox.name}
                  </button>
                ))}
              </div>
            )}

            {columns > 1 && mailboxes.length > columns && (
              <div className="mb-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  aria-label="Các hòm thư trước"
                  disabled={first === 0}
                  onClick={() => setStart(first - columns)}
                  className={arrowClass}
                >
                  ←
                </button>
                <span aria-live="polite" className="text-sm text-slate-700">
                  {first + 1}–{first + visible.length} / {mailboxes.length} hòm thư
                </span>
                <button
                  type="button"
                  aria-label="Các hòm thư tiếp theo"
                  disabled={first + columns >= mailboxes.length}
                  onClick={() => setStart(first + columns)}
                  className={arrowClass}
                >
                  →
                </button>
              </div>
            )}

            <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((mailbox) => (
                <MailboxColumn
                  key={mailbox.mailboxId}
                  mailbox={mailbox}
                  keyword={keyword}
                  onViewAll={() => setSelectedId(mailbox.mailboxId)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}


"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";

import AssignUnitForm from "@/components/assign-unit-form";
import { FEEDBACK_UPDATED_EVENT } from "@/components/pending-feedback-notice";
import { useSnackbar } from "@/components/snackbar";
import { useUnits } from "@/lib/admin-client";
import { ESCALATION_LABELS, getDeadline } from "@/lib/deadline";
import {
  getFeedbackStatusClass,
  getFeedbackStatusLabel,
} from "@/lib/feedback-status";

type FeedbackItem = {
  feedbackId: string;
  mailboxId: string;
  mailboxName: string;
  location: string;
  assignedUnitId: string;
  assignedUnitName: string;
  escalationState: string;
  dueAt: string | null;
  content: string;
  status: string;
  isPublic: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  respondedAt: string | null;
};

type FeedbackResponse = {
  success: boolean;
  message?: string;
  stats?: {
    total: number;
    NEW: number;
    IN_PROGRESS: number;
    RESOLVED: number;
    REJECTED: number;
  };
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  items?: FeedbackItem[];
};

const STATUS_OPTIONS = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "NEW", label: "Mới tiếp nhận" },
  { value: "IN_PROGRESS", label: "Đang xử lý" },
  { value: "RESOLVED", label: "Đã giải quyết" },
  { value: "REJECTED", label: "Đã từ chối" },
];

const VIEW_OPTIONS = [
  { value: "", label: "Tất cả góp ý" },
  { value: "OVERDUE", label: "Quá hạn" },
  { value: "PENDING", label: "Kiến nghị chờ trả lời" },
  { value: "ESCALATED", label: "Đã kiến nghị cấp trên" },
  { value: "ADMIN_REVIEW", label: "Chờ ADMIN quyết định" },
];

function formatDate(value: string | null) {
  if (!value) return "Chưa có thông tin";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Chưa có thông tin";
  }

  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

type FeedbackListProps = {
  isAdmin: boolean;
};

export default function FeedbackList({
  isAdmin,
}: FeedbackListProps) {
  const { units } = useUnits();
  const { snackbar, showSnackbar } = useSnackbar();
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [keyword, setKeyword] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("");

  // Bộ lọc nằm trên URL để các thông báo có thể dẫn thẳng tới.
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedStatus = searchParams.get("status") || "";
  const status = STATUS_OPTIONS.some((item) => item.value === requestedStatus)
    ? requestedStatus
    : "";

  // STAFF mặc định xem góp ý của đơn vị mình; "unit=" là tất cả đơn vị.
  const unit = searchParams.get("unit") ?? (isAdmin ? "" : "MINE");
  const requestedView = searchParams.get("view") || "";
  const view = VIEW_OPTIONS.some((item) => item.value === requestedView)
    ? requestedView
    : "";
  const filters = new URLSearchParams({ status, unit, view }).toString();

  const [page, setPage] = useState(1);
  const [pageFilters, setPageFilters] = useState(filters);

  // Đổi bộ lọc thì quay về trang đầu.
  if (pageFilters !== filters) {
    setPageFilters(filters);
    setPage(1);
  }

  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadFeedbacks = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError("");

      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "10",
          keyword: appliedKeyword,
          status,
          unitId: unit,
          view,
        });

        const response = await fetch(
          `/api/admin/feedback?${params.toString()}`,
          {
            method: "GET",
            cache: "no-store",
            signal,
          }
        );

        const result =
          (await response.json()) as FeedbackResponse;

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Không thể tải danh sách góp ý."
          );
        }

        setItems(result.items || []);
        setTotal(result.pagination?.total || 0);
        setTotalPages(result.pagination?.totalPages || 0);

      } catch (err) {
        if (
          err instanceof Error &&
          err.name === "AbortError"
        ) {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi tải dữ liệu."
        );

        setItems([]);
        setTotal(0);
        setTotalPages(0);

      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [page, appliedKeyword, status, unit, view]
  );

  useEffect(() => {
    const controller = new AbortController();

    void loadFeedbacks(controller.signal);

    return () => controller.abort();
  }, [loadFeedbacks]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPage(1);
    setAppliedKeyword(keyword.trim());
  }

  function handleFilterChange(name: "status" | "unit" | "view", value: string) {
    const params = new URLSearchParams({ status, unit, view });
    params.set(name, value);

    // Góp ý đã kiến nghị đang ở phòng ban, không còn ở "Đơn vị của tôi".
    if (name === "view" && ["ESCALATED", "ADMIN_REVIEW"].includes(value)) {
      params.set("unit", "");
    }

    router.replace(`/quan-tri/danh-sach?${params.toString()}`, {
      scroll: false,
    });
  }

  return (
    <div className="space-y-6">
      {/* Tiêu đề */}
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Danh sách góp ý
        </h2>

        <p className="mt-1 text-sm text-slate-600">
          Theo dõi, tìm kiếm và quản lý các ý kiến được gửi đến hệ thống.
        </p>
      </div>

      {/* Thống kê */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-sm text-slate-500">
          Tổng số góp ý phù hợp với bộ lọc
        </p>

        <p className="mt-2 text-3xl font-bold text-slate-900">
          {total.toLocaleString("vi-VN")}
        </p>
      </div>

      {/* Tìm kiếm và lọc */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <form
          onSubmit={handleSearch}
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          <div>
            <label
              htmlFor="feedbackKeyword"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Tìm kiếm góp ý
            </label>

            <input
              id="feedbackKeyword"
              type="text"
              value={keyword}
              onChange={(event) =>
                setKeyword(event.target.value)
              }
              placeholder="Nhập FeedbackID, nội dung hoặc hòm thư..."
              maxLength={200}
              className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="feedbackStatus"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Lọc trạng thái
            </label>

            <select
              id="feedbackStatus"
              value={status}
              onChange={(event) =>
                handleFilterChange("status", event.target.value)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            >
              {STATUS_OPTIONS.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="feedbackView"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Lọc nhanh
            </label>

            <select
              id="feedbackView"
              value={view}
              onChange={(event) =>
                handleFilterChange("view", event.target.value)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            >
              {VIEW_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="feedbackUnit"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Lọc đơn vị
            </label>

            <select
              id="feedbackUnit"
              value={unit}
              onChange={(event) =>
                handleFilterChange("unit", event.target.value)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            >
              <option value="">Tất cả đơn vị</option>
              {!isAdmin && <option value="MINE">Đơn vị của tôi</option>}
              <option value="NONE">Chưa phân công</option>
              {units.map((item) => (
                <option key={item.unitId} value={item.unitId}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60 md:w-auto"
            >
              Tìm kiếm
            </button>
          </div>
        </form>
      </section>

      {/* Thông báo lỗi */}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}

          <button
            type="button"
            onClick={() => void loadFeedbacks()}
            className="ml-2 font-semibold underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Danh sách */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-2 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">
              Các góp ý đã tiếp nhận
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Hiển thị {items.length} góp ý trên trang hiện tại.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadFeedbacks()}
            disabled={loading}
            className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
          >
            Làm mới
          </button>
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Đang tải danh sách góp ý...
          </div>
        ) : error ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Không thể hiển thị dữ liệu.
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-medium text-slate-700">
              Không tìm thấy góp ý nào.
            </p>

            <p className="mt-2 text-sm text-slate-500">
              Hãy thử thay đổi từ khóa, trạng thái hoặc đơn vị lọc.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const deadline = getDeadline(item.dueAt);

              return (
              <article
                key={item.feedbackId}
                className="p-5 transition hover:bg-slate-50/70"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold text-slate-900">
                        {item.mailboxName || "Hòm thư góp ý"}
                      </h4>

                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-medium ${getFeedbackStatusClass(item.status)}`}
                      >
                        {getFeedbackStatusLabel(item.status)}
                      </span>

                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-medium ${
                          item.assignedUnitId
                            ? "border-[#DCE4C8] bg-[#F5F7EF] text-[#4B5320]"
                            : "border-orange-200 bg-orange-50 text-orange-700"
                        }`}
                      >
                        {item.assignedUnitName || "Chưa phân công"}
                      </span>

                      {ESCALATION_LABELS[item.escalationState] && (
                        <span className="rounded-full border border-[#C5D3A0] bg-white px-3 py-1 text-xs font-medium text-[#35451A]">
                          {ESCALATION_LABELS[item.escalationState]}
                        </span>
                      )}

                      {deadline && (
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-medium ${deadline.className}`}
                        >
                          {deadline.label}
                        </span>
                      )}
                    </div>

                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">
                      {item.content}
                    </p>

                    <div className="mt-3 flex flex-col gap-1 text-xs text-slate-600 sm:flex-row sm:flex-wrap sm:gap-x-4">
                      <span className="break-all">
                        Mã: {item.feedbackId}
                      </span>

                      <span className="break-all">
                        Hòm thư: {item.mailboxId}
                      </span>

                      {item.location && (
                        <span className="break-all">
                          Địa điểm: {item.location}
                        </span>
                      )}

                      <span>
                        Gửi lúc: {formatDate(item.createdAt)}
                      </span>
                    </div>

                    {isAdmin &&
                      !item.assignedUnitId &&
                      !["RESOLVED", "REJECTED"].includes(item.status) && (
                      <div className="mt-4 max-w-lg">
                        <AssignUnitForm
                          feedbackId={item.feedbackId}
                          currentUnitId=""
                          units={units}
                          onDone={(text) => {
                            showSnackbar(text);
                            window.dispatchEvent(
                              new Event(FEEDBACK_UPDATED_EVENT)
                            );
                            return loadFeedbacks();
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center">
                    <Link
                      href={`/quan-tri/chi-tiet/${encodeURIComponent(item.feedbackId)}?${filters}`}
                      className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-primary px-4 py-2 text-sm font-semibold text-primary transition hover:bg-primary hover:text-white sm:w-auto"
                    >
                      Xem chi tiết
                    </Link>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        )}

        {/* Phân trang */}
        {!loading && !error && totalPages > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-500">
              Trang {page} / {totalPages}
              {" · "}
              Tổng {total.toLocaleString("vi-VN")} góp ý
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() =>
                  setPage((current) => Math.max(1, current - 1))
                }
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Trước
              </button>

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() =>
                  setPage((current) =>
                    Math.min(totalPages, current + 1)
                  )
                }
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Tiếp
              </button>
            </div>
          </div>
        )}
      </section>

      {snackbar}
    </div>
  );
}

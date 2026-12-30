import { connection } from "next/server";
import { redirect } from "next/navigation";

import FeedbackList from "@/components/feedback-list";
import { getCurrentUser } from "@/lib/auth";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getFeedbackStatusClass,
  getFeedbackStatusLabel,
} from "@/lib/feedback-status";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";

type FeedbackListPageProps = {
  searchParams: Promise<{ unit?: string | string[] }>;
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

export default function FeedbackListPage() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [keyword, setKeyword] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("");

  // Trạng thái lọc nằm trên URL để thông báo có thể dẫn thẳng tới.
  const router = useRouter();
  const requestedStatus = useSearchParams().get("status") || "";
  const status = STATUS_OPTIONS.some((item) => item.value === requestedStatus)
    ? requestedStatus
    : "";

  const [page, setPage] = useState(1);
  const [pageStatus, setPageStatus] = useState(status);

  // Đổi bộ lọc thì quay về trang đầu.
  if (pageStatus !== status) {
    setPageStatus(status);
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
    [page, appliedKeyword, status]
  );

  useEffect(() => {
    const controller = new AbortController();

    void loadFeedbacks(controller.signal);

  const { unit } = await searchParams;
  const isAdmin = user.role === "ADMIN";

  // STAFF mặc định xem góp ý của đơn vị mình.
  const initialUnit =
    typeof unit === "string" ? unit : isAdmin ? "" : "MINE";

  return (
    <FeedbackList
      key={initialUnit}
      initialUnit={initialUnit}
      isAdmin={isAdmin}
    />
  );
}

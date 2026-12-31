"use client";

import useSWR, { mutate } from "swr";

import { DEFAULT_TOPICS, type Topic } from "@/lib/topics";

export type Unit = {
  unitId: string;
  name: string;
  description: string;
  status: "ACTIVE" | "INACTIVE";
  // UNIT: đơn vị cơ sở. DEPARTMENT: phòng ban cấp trên.
  type: "UNIT" | "DEPARTMENT";
  mailboxCount: number;
  staffCount: number;
  openCount: number;
  totalCount: number;
};

type ApiResult = {
  success?: boolean;
  message?: string;
};

export async function requestJson<T extends ApiResult>(
  url: string,
  method = "GET",
  body?: unknown
): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const result = (await response.json().catch(() => ({}))) as T;

  // Phiên đã hết hạn hoặc bị hủy. Khi đang gửi biểu mẫu thì chỉ báo lỗi để
  // không làm mất nội dung đang nhập.
  if (response.status === 401 && method === "GET") {
    // Tải lại cả trang để xóa dữ liệu quản trị còn trong bộ nhớ.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/dang-nhap");
  }

  if (!response.ok || !result.success) {
    throw new Error(
      result.message || "Có lỗi xảy ra khi xử lý yêu cầu."
    );
  }

  return result;
}

export function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Có lỗi xảy ra khi xử lý yêu cầu.";
}

/**
 * Dữ liệu quản trị có cache trong bộ nhớ của tab: mở lại màn hình thì hiện
 * ngay dữ liệu đã có, và chỉ hỏi lại máy chủ khi dữ liệu đã quá 30 giây.
 * Quyền luôn được máy chủ kiểm tra lại khi thao tác.
 */
export function useAdminData<T extends ApiResult>(
  // null: chưa đủ thông tin để tải.
  url: string | null,
  options: { refreshInterval?: number; keepPreviousData?: boolean } = {}
) {
  const { data, error, isLoading, isValidating } = useSWR<T, Error>(
    url,
    (key: string) => requestJson<T>(key),
    {
      dedupingInterval: 30_000,
      revalidateOnFocus: false,
      errorRetryCount: 2,
      ...options,
    }
  );

  return {
    data,
    /** Chỉ đúng ở lần tải đầu tiên, khi chưa có gì để hiện. */
    loading: isLoading && !data,
    refreshing: isValidating,
    error: error ? getErrorMessage(error) : "",
  };
}

/**
 * Bỏ cache của mọi màn hình sau khi thay đổi dữ liệu. Hoàn tất khi màn hình
 * đang mở đã có dữ liệu mới.
 */
export async function refreshData(): Promise<void> {
  await mutate((key) => typeof key === "string" && key.startsWith("/api/"));
}

/** Xóa sạch khi đăng xuất để người dùng sau không thấy dữ liệu cũ. */
export async function clearData(): Promise<void> {
  await mutate(() => true, undefined, { revalidate: false });
}

export function useUnits() {
  const { data, loading, error } = useAdminData<ApiResult & { units?: Unit[] }>(
    "/api/admin/units"
  );

  return { units: data?.units ?? [], loading, error, reload: refreshData };
}

export function useTopics() {
  const { data, loading, error } = useAdminData<
    ApiResult & { topics?: Topic[] | null }
  >("/api/admin/topics");

  return { topics: data?.topics ?? DEFAULT_TOPICS, loading, error };
}

export function saveFeedbackTopics(
  items: { feedbackId: string; topicId: string }[]
) {
  return requestJson<ApiResult>("/api/admin/feedback-topics", "PATCH", { items });
}

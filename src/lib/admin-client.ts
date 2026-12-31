"use client";

import { useCallback, useEffect, useState } from "react";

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

async function fetchUnits(): Promise<Unit[]> {
  const result = await requestJson<ApiResult & { units?: Unit[] }>(
    "/api/admin/units"
  );

  return result.units || [];
}

/** Tải danh sách đơn vị. reload() hoàn tất khi đã có dữ liệu mới. */
export function useUnits() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setUnits(await fetchUnits());
      setError("");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetchUnits()
      .then((result) => {
        if (cancelled) return;
        setUnits(result);
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { units, loading, error, reload };
}

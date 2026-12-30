"use client";

import { useCallback, useEffect, useState } from "react";

type SnackbarType = "success" | "error";

// Thông báo lỗi thường dài hơn nên để lâu hơn.
const DURATION_MS: Record<SnackbarType, number> = {
  success: 3000,
  error: 6000,
};

/**
 * Thông báo nổi ở góc dưới bên phải, dùng chung cho các trang quản trị.
 * Đặt `snackbar` vào cuối trang và gọi `showSnackbar` sau mỗi thao tác.
 */
export function useSnackbar() {
  const [current, setCurrent] = useState<{
    message: string;
    type: SnackbarType;
  } | null>(null);

  const showSnackbar = useCallback(
    (message: string, type: SnackbarType = "success") => {
      setCurrent({ message, type });
    },
    []
  );

  useEffect(() => {
    if (!current) return;

    const timer = window.setTimeout(
      () => setCurrent(null),
      DURATION_MS[current.type]
    );

    return () => window.clearTimeout(timer);
  }, [current]);

  const snackbar = current && (
    <div
      role={current.type === "error" ? "alert" : "status"}
      className={`fixed bottom-5 right-5 z-50 flex max-w-[calc(100vw-2.5rem)] items-center gap-3 rounded-xl px-5 py-3.5 text-sm font-medium text-white shadow-xl sm:max-w-md ${
        current.type === "success" ? "bg-slate-900" : "bg-red-600"
      }`}
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/20">
        {current.type === "success" ? "✓" : "!"}
      </span>

      <span className="min-w-0 break-words">{current.message}</span>

      <button
        type="button"
        onClick={() => setCurrent(null)}
        aria-label="Đóng thông báo"
        className="ml-2 rounded p-1 text-white/80 hover:bg-white/10 hover:text-white"
      >
        ✕
      </button>
    </div>
  );

  return { snackbar, showSnackbar };
}

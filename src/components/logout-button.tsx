
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SubmitButton from "@/components/submit-button";
import { clearData } from "@/lib/admin-client";

export default function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Next.js giữ lại state khi rời trang nên cần xóa trạng thái chờ.
  useEffect(() => () => setLoading(false), []);

  async function handleLogout() {
    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/logout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Không thể đăng xuất.");
      }

      await clearData();

      // Giữ trạng thái chờ cho tới khi chuyển trang xong.
      router.replace("/dang-nhap");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi đăng xuất."
      );
      setLoading(false);
    }
  }

  return (
    <div className="shrink-0">
      <SubmitButton
        type="button"
        onClick={handleLogout}
        pending={loading}
        pendingText="Đang đăng xuất..."
        className="min-h-11 rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        Đăng xuất
      </SubmitButton>

      {error && (
        <p className="mt-2 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

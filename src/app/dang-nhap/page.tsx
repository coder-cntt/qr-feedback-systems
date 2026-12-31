
"use client";

import { useEffect, useState, type FormEvent } from "react";
import { clearData } from "@/lib/admin-client";
import { useRouter } from "next/navigation";
import SubmitButton from "@/components/submit-button";

type LoginResponse = {
  success: boolean;
  message?: string;
};

export default function LoginPage() {
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Next.js giữ lại state khi rời trang: xóa trạng thái chờ và mật khẩu
  // để lần quay lại (sau khi đăng xuất) không bị kẹt.
  useEffect(
    () => () => {
      setIsLoading(false);
      setPassword("");
    },
    []
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isLoading) return;

    setError("");

    if (!username.trim() || !password) {
      setError("Vui lòng nhập tên đăng nhập và mật khẩu.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const result = (await response.json()) as LoginResponse;

      if (!response.ok || !result.success) {
        setError(
          result.message || "Đăng nhập không thành công. Vui lòng thử lại."
        );
        setIsLoading(false);
        return;
      }

      // Giữ trạng thái chờ cho tới khi chuyển trang xong.
      // Phiên trước có thể hết hạn mà chưa đăng xuất.
      await clearData();
      router.replace("/quan-tri");
      router.refresh();
    } catch {
      setError("Không thể kết nối đến máy chủ. Vui lòng thử lại.");
      setIsLoading(false);
    }
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-slate-900">
            Đăng nhập quản trị
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Đăng nhập để quản lý các ý kiến đóng góp.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="username"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Tên đăng nhập
            </label>

            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={isLoading}
              required
              className="h-12 w-full rounded-lg border border-slate-300 px-4 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary-light disabled:bg-slate-100"
              placeholder="Nhập tên đăng nhập"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Mật khẩu
            </label>

            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isLoading}
              required
              className="h-12 w-full rounded-lg border border-slate-300 px-4 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary-light disabled:bg-slate-100"
              placeholder="Nhập mật khẩu"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <SubmitButton
            type="submit"
            pending={isLoading}
            pendingText="Đang đăng nhập..."
            className="flex h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-base font-semibold text-white transition hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Đăng nhập
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}

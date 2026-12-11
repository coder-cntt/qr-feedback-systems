
"use client";

import { useState } from "react";

type FeedbackFormProps = {
  mailboxId: string;
};

type SubmitResult = {
  success: boolean;
  message: string;
  trackingCode?: string;
};

export default function FeedbackForm({
  mailboxId,
}: FeedbackFormProps) {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SubmitResult | null>(null);

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");

    const trimmedContent = content.trim();

    if (!trimmedContent) {
      setError("Vui lòng nhập nội dung góp ý.");
      return;
    }

    if (trimmedContent.length > 5000) {
      setError("Nội dung không được vượt quá 5000 ký tự.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mailboxId,
          content: trimmedContent,
        }),
      });

      const data: SubmitResult = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Gửi góp ý thất bại.");
      }

      setResult(data);
      setContent("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  }

  async function copyTrackingCode() {
    if (!result?.trackingCode) return;

    try {
      await navigator.clipboard.writeText(result.trackingCode);
      alert("Đã sao chép mã tra cứu.");
    } catch {
      alert("Không thể sao chép. Vui lòng chọn và sao chép mã thủ công.");
    }
  }

  if (result?.success && result.trackingCode) {
    return (
      <div className="mt-8 rounded-xl border border-primary-light bg-primary-light p-6">
        <h2 className="text-xl font-bold text-primary-dark">
          Gửi góp ý thành công!
        </h2>

        <p className="mt-2 text-sm text-primary-dark">
          Hệ thống đã tiếp nhận ý kiến của bạn.
          Hãy lưu lại mã tra cứu bên dưới để kiểm tra
          trạng thái và phản hồi sau này.
        </p>

        <div className="mt-5 rounded-lg border border-primary-light bg-white p-4">
          <p className="text-sm text-slate-500">
            Mã tra cứu của bạn
          </p>

          <p className="mt-2 break-all font-mono text-lg font-bold text-slate-900">
            {result.trackingCode}
          </p>

          <button
            type="button"
            onClick={copyTrackingCode}
            className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark"
          >
            Sao chép mã tra cứu
          </button>
        </div>

        <p className="mt-4 text-sm font-medium text-red-700">
          Lưu ý: Mã tra cứu chỉ được hiển thị một lần.
          Bạn cần tự lưu lại mã này.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-5">
      <div>
        <label
          htmlFor="content"
          className="mb-2 block text-sm font-medium text-slate-800"
        >
          Nội dung góp ý
        </label>

        <textarea
          id="content"
          rows={7}
          maxLength={5000}
          required
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Nhập nội dung góp ý của bạn..."
          className="w-full resize-y rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-primary"
        />

        <p className="mt-1 text-right text-xs text-slate-500">
          {content.length}/5000 ký tự
        </p>
      </div>

      <p className="text-sm text-slate-500">
        Bạn có thể gửi ý kiến ẩn danh. Không cần cung cấp
        họ tên, email hoặc số điện thoại.
      </p>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-primary px-6 py-3 font-semibold text-white hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "Đang gửi góp ý..." : "Gửi góp ý"}
      </button>
    </form>
  );
}


"use client";

import { useState } from "react";

type FeedbackFormProps = {
  mailboxId: string;
};

type SubmitResult = {
  success: boolean;
  message: string;
  feedbackId?: string;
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

      if (!response.ok || !data.success || !data.feedbackId) {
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

  async function copyFeedbackId() {
    if (!result?.feedbackId) return;

    try {
      await navigator.clipboard.writeText(result.feedbackId);
      alert("Đã sao chép FeedbackID.");
    } catch {
      alert("Không thể sao chép. Vui lòng chọn và sao chép mã thủ công.");
    }
  }

  if (result?.success && result.feedbackId) {
    return (
      <div className="mt-8 min-w-0 overflow-hidden rounded-2xl border border-emerald-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="border-b border-emerald-100 bg-emerald-50 p-4 sm:p-5">
          <h2 className="text-xl font-extrabold text-emerald-900">
            Gửi góp ý thành công!
          </h2>

          <p className="mt-2 text-sm leading-6 text-emerald-800">
            Hệ thống đã tiếp nhận ý kiến của bạn.
            Hãy lưu lại mã góp ý bên dưới để kiểm tra
            trạng thái xử lý và phản hồi sau này.
          </p>
        </div>

        <div className="mt-5 rounded-lg border border-primary-light bg-white p-4">
          <p className="text-sm text-slate-500">
            Mã tra cứu góp ý của bạn
          </p>

          <p className="mt-2 break-all font-mono text-lg font-bold text-slate-900">
            {result.feedbackId}
          </p>

          <button
            type="button"
            onClick={copyFeedbackId}
            className="mt-4 min-h-11 w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark sm:w-auto"
          >
            Sao chép mã
          </button>
        </div>

        <p className="mt-4 text-sm font-medium text-red-700">
          Vui lòng lưu lại mã này để tra cứu góp ý sau này.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-3 space-y-4 sm:mt-6">
      <p
        id="anonymity-note"
        className="rounded-lg border border-primary-light bg-[#F5F7EF] px-3 py-2 text-sm text-primary-dark"
      >
        Bạn có thể gửi ý kiến ẩn danh. Không cần cung cấp
        họ tên, email hoặc số điện thoại.
      </p>

      <div>
        <label
          htmlFor="content"
          className="mb-2 block text-sm font-medium text-slate-800"
        >
          Nội dung góp ý
        </label>

        <textarea
          id="content"
          aria-describedby="anonymity-note"
          rows={7}
          maxLength={5000}
          required
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Nhập nội dung góp ý của bạn..."
          className="public-input min-h-40 resize-y leading-7"
        />

        <p className="mt-1 text-right text-xs text-slate-500">
          {content.length}/5000 ký tự
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="public-btn-primary"
      >
        {loading ? "Đang gửi góp ý..." : "Gửi góp ý"}
      </button>
    </form>
  );
}

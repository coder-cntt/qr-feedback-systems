
"use client";

import { useState } from "react";
import SubmitButton from "@/components/submit-button";

const SENDER_FIELDS = [
  { key: "senderName", label: "Họ và tên", type: "text", maxLength: 100, autoComplete: "name" },
  { key: "senderPhone", label: "Số điện thoại", type: "tel", maxLength: 20, autoComplete: "tel" },
  { key: "senderRank", label: "Cấp bậc", type: "text", maxLength: 50, autoComplete: "off" },
  { key: "senderUnit", label: "Đơn vị", type: "text", maxLength: 100, autoComplete: "off" },
] as const;

const EMPTY_SENDER = {
  senderName: "",
  senderPhone: "",
  senderRank: "",
  senderUnit: "",
};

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
  const [sender, setSender] = useState(EMPTY_SENDER);
  const [copyMessage, setCopyMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SubmitResult | null>(null);

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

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
          ...sender,
        }),
      });

      const data: SubmitResult = await response.json();

      if (!response.ok || !data.success || !data.feedbackId) {
        throw new Error(data.message || "Gửi góp ý thất bại.");
      }

      setResult(data);
      setContent("");
      setSender(EMPTY_SENDER);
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
      setCopyMessage("Đã sao chép mã tra cứu.");
    } catch {
      setCopyMessage("Không thể sao chép. Vui lòng chọn mã và sao chép thủ công.");
    }
  }

  if (result?.success && result.feedbackId) {
    return (
      <div className="min-w-0 overflow-hidden rounded-2xl border border-emerald-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="border-b border-emerald-100 bg-emerald-50 p-4 sm:p-5">
          <h2 className="text-xl font-extrabold text-emerald-900">
            Gửi góp ý thành công!
          </h2>

          <p className="mt-2 text-sm leading-6 text-emerald-800">
            Hệ thống đã tiếp nhận ý kiến của bạn.
            Hãy lưu lại mã góp ý bên dưới để kiểm tra
            trạng thái và đọc phản hồi khi ý kiến được xử lý xong.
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

          <p role="status" className="mt-2 text-sm text-primary">
            {copyMessage}
          </p>
        </div>

        <p className="mt-4 text-sm font-medium text-red-700">
          Hãy lưu đầy đủ mã này và không chia sẻ cho người khác. Ai có mã đều
          đọc được phản hồi, và hệ thống không thể cấp lại nếu bạn làm mất.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p
        id="anonymity-note"
        className="rounded-lg border border-primary-light bg-[#F5F7EF] px-3 py-2 text-sm text-primary-dark"
      >
        Bạn có thể gửi ý kiến ẩn danh: chỉ cần nhập nội dung góp ý. Vui lòng
        <strong> không ghi</strong> phiên hiệu, vị trí đóng quân, quân số, vũ khí
        hoặc kế hoạch.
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

      <fieldset aria-describedby="sender-note">
        <legend className="text-sm font-semibold text-slate-800">
          Thông tin người gửi
        </legend>

        <p id="sender-note" className="mt-1 text-sm leading-6 text-slate-600">
          Họ tên, số điện thoại, cấp bậc, đơn vị <strong>không bắt buộc</strong> điền.
          Nếu điền, chỉ quản trị viên xem được, không công khai.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {SENDER_FIELDS.map((field) => (
            <label key={field.key} className="block text-sm font-medium text-slate-700">
              {field.label}
              <input
                type={field.type}
                name={field.key}
                autoComplete={field.autoComplete}
                maxLength={field.maxLength}
                value={sender[field.key]}
                onChange={(event) =>
                  setSender((current) => ({
                    ...current,
                    [field.key]: event.target.value,
                  }))
                }
                className="public-input mt-1"
              />
            </label>
          ))}
        </div>
      </fieldset>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <SubmitButton
        type="submit"
        pending={loading}
        pendingText="Đang gửi góp ý..."
        className="public-btn-primary"
      >
        Gửi góp ý
      </SubmitButton>
    </form>
  );
}

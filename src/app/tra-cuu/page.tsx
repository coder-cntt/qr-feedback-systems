
"use client";

import { FormEvent, useState } from "react";

type FeedbackLookup = {
  feedbackId: string;
  mailboxId: string;
  content: string;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
  respondedAt: string | null;
  responses: Array<{
    responseId: string;
    content: string;
    createdAt: string | null;
  }>;
};

type LookupResponse = {
  success: boolean;
  message?: string;
  feedback?: FeedbackLookup;
};

const STATUS_LABELS: Record<string, string> = {
  NEW: "Mới tiếp nhận",
  RECEIVED: "Đã tiếp nhận",
  IN_PROGRESS: "Đang xử lý",
  RESOLVED: "Đã giải quyết",
  REJECTED: "Từ chối xử lý",
};

function formatDate(value: string | null) {
  if (!value) return "Chưa có thông tin";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Chưa có thông tin";
  }

  return date.toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export default function LookupPage() {
  const [trackingCode, setTrackingCode] = useState("");
  const [feedback, setFeedback] = useState<FeedbackLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setFeedback(null);

    const code = trackingCode.trim();

    if (!code) {
      setError("Vui lòng nhập mã tra cứu.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/feedback/lookup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          trackingCode: code,
        }),
      });

      const data: LookupResponse = await response.json();

      if (!response.ok || !data.success || !data.feedback) {
        throw new Error(data.message || "Không tìm thấy góp ý.");
      }

      setFeedback(data.feedback);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi tra cứu."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-12 md:py-20">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <h1 className="text-3xl font-bold text-slate-900">
          Tra cứu ý kiến
        </h1>

        <p className="mt-3 leading-7 text-slate-600">
          Nhập mã tra cứu được cấp sau khi gửi ý kiến để theo dõi
          trạng thái xử lý và phản hồi từ đơn vị tiếp nhận.
        </p>

        <form onSubmit={handleLookup} className="mt-8 space-y-4">
          <div>
            <label
              htmlFor="trackingCode"
              className="mb-2 block text-sm font-medium text-slate-800"
            >
              Mã tra cứu
            </label>

            <input
              id="trackingCode"
              type="text"
              value={trackingCode}
              onChange={(event) => setTrackingCode(event.target.value)}
              maxLength={200}
              placeholder="Nhập mã tra cứu của bạn"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
            />
          </div>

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
            {loading ? "Đang tra cứu..." : "Tra cứu"}
          </button>
        </form>
      </div>

      {feedback && (
        <div className="mt-8 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900">
                Thông tin góp ý
              </h2>

              <span className="rounded-full bg-primary-light px-3 py-1 text-sm font-semibold text-primary-dark">
                {STATUS_LABELS[feedback.status] || feedback.status}
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm text-slate-500">Mã góp ý</p>
                <p className="mt-1 break-all font-medium text-slate-900">
                  {feedback.feedbackId}
                </p>
              </div>

              <div>
                <p className="text-sm text-slate-500">Mã hòm thư</p>
                <p className="mt-1 font-medium text-slate-900">
                  {feedback.mailboxId}
                </p>
              </div>

              <div>
                <p className="text-sm text-slate-500">Ngày gửi</p>
                <p className="mt-1 font-medium text-slate-900">
                  {formatDate(feedback.createdAt)}
                </p>
              </div>

              <div>
                <p className="text-sm text-slate-500">Cập nhật gần nhất</p>
                <p className="mt-1 font-medium text-slate-900">
                  {formatDate(feedback.updatedAt)}
                </p>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <p className="text-sm font-medium text-slate-500">
                Nội dung góp ý
              </p>

              <p className="mt-2 whitespace-pre-wrap leading-7 text-slate-800">
                {feedback.content}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900">
              Phản hồi từ đơn vị tiếp nhận
            </h2>

            {feedback.responses.length === 0 ? (
              <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                Chưa có phản hồi. Vui lòng quay lại kiểm tra sau.
              </p>
            ) : (
              <div className="mt-5 space-y-4">
                {feedback.responses.map((response) => (
                  <div
                    key={response.responseId}
                    className="rounded-xl border border-primary-light bg-primary-light/30 p-4"
                  >
                    <p className="whitespace-pre-wrap leading-7 text-slate-800">
                      {response.content}
                    </p>

                    <p className="mt-3 text-xs text-slate-500">
                      {formatDate(response.createdAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

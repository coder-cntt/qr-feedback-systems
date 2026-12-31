
"use client";

import { FormEvent, useState } from "react";
import {
  getFeedbackStatusClass,
  getFeedbackStatusLabel,
} from "@/lib/feedback-status";
import SubmitButton from "@/components/submit-button";

type FeedbackLookup = {
  feedbackId: string;
  mailboxId: string;
  isPublic: boolean;
  hasSecret: boolean;
  canViewContent: boolean;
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
  const [feedbackId, setFeedbackId] = useState("");
  const [feedback, setFeedback] = useState<FeedbackLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

    setError("");
    setFeedback(null);

    const code = feedbackId.trim();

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
          feedbackId: code,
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
    <div className="public-page max-w-2xl py-6 sm:py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 md:p-8">
        <h1 className="text-xl font-bold tracking-tight text-[#35451A] sm:text-2xl">
          Tra cứu ý kiến
        </h1>

        <p className="mt-2 text-sm leading-6 text-slate-600">
          Nhập mã tra cứu được cấp sau khi gửi ý kiến để theo dõi
          trạng thái. Khi ý kiến được xử lý xong, bạn sẽ xem được
          nội dung và phản hồi tại đây.
        </p>

        <form onSubmit={handleLookup} className="mt-5 space-y-3">
          <div>
            <label
              htmlFor="feedbackId"
              className="mb-2 block text-sm font-medium text-slate-800"
            >
              Mã tra cứu
            </label>

            <input
              id="feedbackId"
              type="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              value={feedbackId}
              onChange={(event) => setFeedbackId(event.target.value)}
              maxLength={200}
              placeholder="Ví dụ: SD330-BOX0001-000001-K7QM4XTP"
              className="public-input"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <SubmitButton
            type="submit"
            pending={loading}
            pendingText="Đang tra cứu..."
            className="public-btn-primary"
          >
            Tra cứu
          </SubmitButton>
        </form>
      </div>

      {feedback && (
        <div className="mt-5 space-y-4">
          <section className="public-panel">
            <div className="public-panel-heading flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2 className="text-xl font-bold text-slate-900">
                Thông tin góp ý
              </h2>

              <span
                className={`shrink-0 rounded-full border px-3 py-1 text-sm font-semibold ${getFeedbackStatusClass(feedback.status)}`}
              >
                {getFeedbackStatusLabel(feedback.status)}
              </span>
            </div>

            <div className="p-4 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-sm text-slate-500">Mã góp ý</p>
                  <p className="mt-1 break-all font-medium text-slate-900">
                    {feedback.feedbackId}
                  </p>
                </div>

                <div>
                  <p className="text-sm text-slate-500">Mã hòm thư</p>
                  <p className="mt-1 break-all font-medium text-slate-900">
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

              {feedback.canViewContent && !feedback.isPublic && (
                <p className="mt-5 rounded-lg border border-[#DCE4C8] bg-[#F5F7EF] p-4 text-sm leading-6 text-[#35451A]">
                  Ý kiến này không công khai. Bạn xem được nhờ có mã tra
                  cứu, vì vậy đừng chia sẻ mã cho người khác.
                </p>
              )}

              {feedback.canViewContent ? (
                <div className="public-feedback-content mt-5">
                  <p className="text-sm font-medium text-slate-600">
                    Nội dung góp ý
                  </p>

                  <p className="mt-2 whitespace-pre-wrap break-words leading-7 text-slate-800">
                    {feedback.content}
                  </p>
                </div>
              ) : (
                <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                  {feedback.hasSecret
                    ? "Ý kiến đang được xử lý. Nội dung và phản hồi sẽ hiển thị tại đây khi xử lý xong."
                    : "Mã này được cấp theo mẫu cũ nên chỉ hiển thị nội dung và phản hồi khi ý kiến đã được giải quyết và công khai."}
                </p>
              )}
            </div>
          </section>

          {feedback.canViewContent && (
            <section className="public-panel">
              <div className="public-panel-heading">
                <h2 className="text-xl font-extrabold text-emerald-900">
                  Phản hồi từ đơn vị tiếp nhận
                </h2>
              </div>

              {feedback.responses.length === 0 ? (
                <p className="m-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600 sm:m-6">
                  Đơn vị chưa gửi phản hồi cho ý kiến này.
                </p>
              ) : (
                <div className="space-y-4 p-4 sm:p-6">
                  {feedback.responses.map((response) => (
                    <div
                      key={response.responseId}
                      className="public-response-content"
                    >
                      <p className="whitespace-pre-wrap break-words leading-7 text-slate-800">
                        {response.content}
                      </p>

                      <p className="mt-3 text-xs text-slate-600">
                        {formatDate(response.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

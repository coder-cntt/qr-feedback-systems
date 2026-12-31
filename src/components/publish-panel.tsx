"use client";

import { useState, type FormEvent } from "react";

import SubmitButton from "@/components/submit-button";
import { getErrorMessage, refreshData, requestJson } from "@/lib/admin-client";
import {
  findSensitiveTerms,
  HIDDEN_TEXT,
  hideSensitiveTerms,
} from "@/lib/sensitive-terms";
import { VISIBILITY_LABELS, type Visibility } from "@/lib/visibility";

type Feedback = {
  feedbackId: string;
  content: string;
  publicContent: string | null;
  visibility: Visibility;
  canProcess: boolean;
  // null: Apps Script chưa chạy bản Code.gs mới.
  canPublish: boolean | null;
};

type FeedbackResponse = {
  responseId: string;
  content: string;
  publicContent: string | null;
};

type Props = {
  feedback: Feedback;
  responses: FeedbackResponse[];
  onChanged: (message: string) => void;
};

const NOTES: Record<Visibility, string> = {
  PRIVATE:
    "Chỉ cán bộ xem được. Khi đã giải quyết hoặc từ chối, người gửi vẫn đọc được phản hồi bằng mã tra cứu có đuôi ngẫu nhiên.",
  PENDING:
    "Đơn vị đề nghị công khai và đang chờ ADMIN duyệt. Trang công khai chưa hiện góp ý này.",
  PUBLIC:
    "Bản công khai hiện trên trang chủ khi góp ý ở trạng thái Đã giải quyết.",
};

const SECONDARY_BUTTON =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto";
const PRIMARY_BUTTON =
  "min-h-11 w-full rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

function saveVisibility(feedbackId: string, data: object) {
  return requestJson<{ success: boolean; message?: string }>(
    `/api/admin/feedback/${encodeURIComponent(feedbackId)}/visibility`,
    "PATCH",
    data
  );
}

/** Trạng thái công khai của góp ý và các thao tác đề nghị, duyệt, thu hồi. */
export default function PublishPanel({ feedback, responses, onChanged }: Props) {
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const { visibility, canProcess, canPublish } = feedback;
  // Nội dung sẽ hiện hoặc đang hiện trên trang công khai.
  const terms = findSensitiveTerms(
    [feedback, ...responses].map((item) => item.publicContent ?? item.content)
  );
  const isEdited = [feedback, ...responses].some(
    (item) => item.publicContent !== null
  );

  async function change(isPublic: boolean) {
    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const result = await saveVisibility(feedback.feedbackId, { isPublic });

      await refreshData();
      onChanged(result.message ?? "Đã cập nhật.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
      <div>
        <p className="text-sm font-semibold text-slate-700">
          Trạng thái công khai: {VISIBILITY_LABELS[visibility]}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {NOTES[visibility]}
          {visibility === "PUBLIC" &&
            isEdited &&
            " Bản này đã được chỉnh sửa so với nguyên văn."}
        </p>
      </div>

      {canProcess && !reviewing && (
        <>
          {terms.length > 0 && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <strong>
                {visibility === "PUBLIC"
                  ? "Bản đang công khai có cụm từ cần xem lại."
                  : "Cần đọc kỹ trước khi công khai."}
              </strong>{" "}
              Có cụm từ giống phiên hiệu, vị trí hay số liên lạc:{" "}
              {terms.join(", ")}.
            </p>
          )}

          {canPublish === null && (
            <p className="text-sm font-medium text-amber-800">
              Muốn công khai góp ý, hãy cập nhật Code.gs mới trong Apps Script.
            </p>
          )}

          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          {submitting ? (
            <SubmitButton pending pendingText="Đang cập nhật..." />
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row">
              {canPublish && (
                <button
                  type="button"
                  onClick={() => setReviewing(true)}
                  className={PRIMARY_BUTTON}
                >
                  {visibility === "PUBLIC"
                    ? "Sửa bản công khai"
                    : visibility === "PENDING"
                      ? "Xem và duyệt công khai"
                      : "Công khai góp ý"}
                </button>
              )}
              {canPublish === false && visibility === "PRIVATE" && (
                <button
                  type="button"
                  onClick={() => change(true)}
                  className={PRIMARY_BUTTON}
                >
                  Đề nghị công khai
                </button>
              )}
              {visibility !== "PRIVATE" && (
                <button
                  type="button"
                  onClick={() => change(false)}
                  className={SECONDARY_BUTTON}
                >
                  {visibility === "PUBLIC"
                    ? "Chuyển về riêng tư"
                    : canPublish
                      ? "Không công khai"
                      : "Hủy đề nghị công khai"}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {canProcess && reviewing && (
        <PublishForm
          feedback={feedback}
          responses={responses}
          onCancel={() => setReviewing(false)}
          onSaved={(message) => {
            setReviewing(false);
            onChanged(message);
          }}
        />
      )}
    </div>
  );
}

type Draft = { key: string; label: string; original: string; value: string };

/** Bản xem trước đã tự che; người duyệt sửa thêm rồi mới xác nhận. */
function PublishForm({
  feedback,
  responses,
  onCancel,
  onSaved,
}: {
  feedback: Feedback;
  responses: FeedbackResponse[];
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    [
      { key: "", label: "Nội dung góp ý", ...feedback },
      ...responses.map((item, index) => ({
        ...item,
        key: item.responseId,
        label: responses.length > 1 ? `Phản hồi ${index + 1}` : "Phản hồi",
      })),
    ].map(({ key, label, content, publicContent }) => ({
      key,
      label,
      original: content,
      // Bản đã duyệt trước đó được giữ, chưa có thì tự che từ nguyên văn.
      value: publicContent ?? hideSensitiveTerms(content),
    }))
  );
  const [confirmedTerms, setConfirmedTerms] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const terms = findSensitiveTerms(drafts.map((draft) => draft.value));
  // Sửa tiếp mà còn cụm từ khác thì phải xác nhận lại.
  const confirmed = terms.length > 0 && confirmedTerms === terms.join("\n");
  const isEmpty = drafts.some((draft) => !draft.value.trim());

  function edit(key: string, value: string) {
    setDrafts((current) =>
      current.map((draft) => (draft.key === key ? { ...draft, value } : draft))
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const [content, ...publicResponses] = drafts;
      const result = await saveVisibility(feedback.feedbackId, {
        isPublic: true,
        publicContent: content.value,
        publicResponses: publicResponses.map((draft) => ({
          responseId: draft.key,
          content: draft.value,
        })),
        confirmSensitive: confirmed,
      });

      await refreshData();
      onSaved(result.message ?? "Đã công khai góp ý.");
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-4"
    >
      <div>
        <h4 className="font-bold text-slate-900">Bản sẽ hiện công khai</h4>
        <p className="mt-1 text-sm text-slate-600">
          Phần giống phiên hiệu, vị trí hay số liên lạc đã được thay bằng{" "}
          {HIDDEN_TEXT}. Hệ thống có thể bỏ sót, hãy đọc lại và sửa trực tiếp nếu
          cần. Nguyên văn không thay đổi.
        </p>
      </div>

      {drafts.map((draft) => {
        const hidden = findSensitiveTerms([draft.original]).filter(
          (term) => !draft.value.includes(term)
        );
        const id = `public-${draft.key || "content"}`;

        return (
          <div key={draft.key}>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4">
              <label
                htmlFor={id}
                className="text-sm font-semibold text-slate-800"
              >
                {draft.label}
              </label>
              {draft.value !== draft.original && (
                <button
                  type="button"
                  onClick={() => edit(draft.key, draft.original)}
                  className="min-h-9 text-sm font-semibold text-primary underline"
                >
                  Dùng nguyên văn
                </button>
              )}
              {draft.value !== hideSensitiveTerms(draft.value) && (
                <button
                  type="button"
                  onClick={() => edit(draft.key, hideSensitiveTerms(draft.value))}
                  className="min-h-9 text-sm font-semibold text-primary underline"
                >
                  Tự che
                </button>
              )}
            </div>
            <textarea
              id={id}
              value={draft.value}
              maxLength={5000}
              rows={3}
              onChange={(event) => edit(draft.key, event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base leading-7 sm:text-sm sm:leading-6"
            />
            {hidden.length > 0 && (
              <p className="mt-1 text-xs text-slate-600">
                Đã che: {hidden.join(", ")}
              </p>
            )}
          </div>
        );
      })}

      {terms.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            <strong>Bản công khai vẫn còn:</strong> {terms.join(", ")}.
          </p>
          <label className="mt-2 flex items-start gap-3">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) =>
                setConfirmedTerms(event.target.checked ? terms.join("\n") : "")
              }
              className="mt-0.5 h-5 w-5 shrink-0 accent-amber-700"
            />
            <span className="font-medium">
              Tôi đã đọc và xác nhận được phép công khai các cụm từ này.
            </span>
          </label>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <SubmitButton
          type="submit"
          pending={submitting}
          pendingText="Đang công khai..."
          disabled={isEmpty || (terms.length > 0 && !confirmed)}
          className={PRIMARY_BUTTON}
        >
          {feedback.visibility === "PUBLIC"
            ? "Lưu bản công khai"
            : "Xác nhận công khai"}
        </SubmitButton>
        {!submitting && (
          <button type="button" onClick={onCancel} className={SECONDARY_BUTTON}>
            Đóng
          </button>
        )}
      </div>
    </form>
  );
}

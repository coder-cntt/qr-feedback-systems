
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  getFeedbackStatusClass,
  getFeedbackStatusLabel,
} from "@/lib/feedback-status";
import { useParams, useSearchParams } from "next/navigation";
import { useSnackbar } from "@/components/snackbar";

import AssignUnitForm from "@/components/assign-unit-form";
import {
  EscalateForm,
  RespondEscalationForm,
} from "@/components/escalation-forms";
import SubmitButton from "@/components/submit-button";
import { refreshData, useAdminData, useUnits } from "@/lib/admin-client";
import { ESCALATION_LABELS, getDeadline } from "@/lib/deadline";
import { findSensitiveTerms } from "@/lib/sensitive-terms";
import { VISIBILITY_LABELS, type Visibility } from "@/lib/visibility";

type Feedback = {
  feedbackId: string;
  mailboxId: string;
  mailboxName: string;
  location: string;
  description?: string;
  assignedUnitId: string;
  assignedUnitName: string;
  canProcess: boolean;
  ownerUnitName: string;
  escalationState: string;
  dueAt: string | null;
  canAssign: boolean;
  canEscalate: boolean;
  canRespondEscalation: boolean;
  content: string;
  status: string;
  visibility: Visibility;
  createdAt: string | null;
  updatedAt: string | null;
  respondedAt: string | null;
};

type FeedbackResponse = {
  responseId: string;
  feedbackId: string;
  adminId: string;
  adminName: string;
  content: string;
  createdAt: string | null;
};

type FeedbackHistory = {
  historyId: string;
  oldStatus: string;
  newStatus: string;
  changedBy: string;
  changedByName: string;
  note: string;
  createdAt: string | null;
};

type Sender = {
  name: string;
  phone: string;
  rank: string;
  unit: string;
};

type AssignmentHistory = {
  historyId: string;
  action: string;
  fromUnitName: string;
  toUnitName: string;
  changedByName: string;
  note: string;
  createdAt: string | null;
};

type DetailResult = {
  success: boolean;
  message?: string;
  feedback?: Feedback;
  responses?: FeedbackResponse[];
  history?: FeedbackHistory[];
  assignments?: AssignmentHistory[];
  sender?: Sender | null;
};

const ASSIGNMENT_LABELS: Record<string, string> = {
  MAILBOX: "Chuyển theo hòm thư",
  ESCALATE: "Kiến nghị cấp trên",
  ADMIN_REVIEW: "Kiến nghị, chờ ADMIN quyết định",
  ACCEPT: "Phòng ban tiếp nhận",
  RETURN: "Phòng ban trả lại",
  ASSIGN: "ADMIN chuyển",
};

const VISIBILITY_NOTES: Record<Visibility, string> = {
  PRIVATE:
    "Chỉ cán bộ xem được. Khi đã giải quyết hoặc từ chối, người gửi vẫn đọc được phản hồi bằng mã tra cứu có đuôi ngẫu nhiên.",
  PENDING:
    "Đơn vị đề nghị công khai và đang chờ ADMIN duyệt. Trang công khai chưa hiện góp ý này.",
  PUBLIC:
    "Góp ý và toàn bộ phản hồi hiện trên trang công khai khi đã giải quyết.",
};

function getReadOnlyMessage(feedback: Feedback) {
  if (feedback.escalationState === "PENDING") {
    return `Đang chờ ${feedback.assignedUnitName} trả lời kiến nghị của ${feedback.ownerUnitName}.`;
  }

  if (feedback.escalationState === "ADMIN_REVIEW") {
    return "Góp ý đã được kiến nghị nhiều lần nên đang chờ ADMIN quyết định nơi xử lý.";
  }

  return feedback.assignedUnitId
    ? "Góp ý này thuộc đơn vị khác nên bạn chỉ có thể xem."
    : "Hòm thư của góp ý này chưa có đơn vị phụ trách nên bạn chỉ có thể xem.";
}

const STATUS_OPTIONS = [
  { value: "NEW", label: "Mới tiếp nhận" },
  { value: "IN_PROGRESS", label: "Đang xử lý" },
  { value: "RESOLVED", label: "Đã giải quyết" },
  { value: "REJECTED", label: "Đã từ chối" },
];

function statusUpdatedMessage(feedbackId: string, status: string) {
  switch (status) {
    case "RESOLVED":
      return `Đã giải quyết góp ý ${feedbackId}`;
    case "REJECTED":
      return `Đã từ chối góp ý ${feedbackId}`;
    default:
      return `Đã chuyển góp ý ${feedbackId} sang "${getFeedbackStatusLabel(status)}"`;
  }
}

function formatDate(value: string | null) {
  if (!value) return "Chưa có thông tin";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Chưa có thông tin";
  }

  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

export default function FeedbackDetailPage() {
  const params = useParams<{ id: string }>();
  const feedbackId = params.id;

  // Giữ bộ lọc khi quay lại danh sách.
  const listQuery = useSearchParams().toString();
  const listHref = `/quan-tri/danh-sach${listQuery ? `?${listQuery}` : ""}`;

  const { data, loading, error } = useAdminData<DetailResult>(
    `/api/admin/feedback/${encodeURIComponent(feedbackId)}`
  );
  const feedback = data?.feedback;
  const responses = data?.responses ?? [];
  const history = data?.history ?? [];
  const assignments = data?.assignments ?? [];
  const sender = data?.sender;
  const { units, error: unitsError } = useUnits();

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const { snackbar, showSnackbar } = useSnackbar();

  const [escalating, setEscalating] = useState(false);
  const [newResponse, setNewResponse] = useState("");
  // null: chưa chọn, theo trạng thái hiện tại của góp ý.
  const [selectedStatus, setNewStatus] = useState<string | null>(null);
  const newStatus = selectedStatus ?? feedback?.status ?? "NEW";

  const [visibilitySubmitting, setVisibilitySubmitting] = useState(false);
  async function handleUnitChanged(message: string) {
    await refreshData();
    setEscalating(false);
    showSnackbar(message);
  }

  // Cập nhật trạng thái và gửi phản hồi.
  async function handleUpdateFeedback(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!feedback || submitting) return;

    const content = newResponse.trim();
    const isStatusChanged = newStatus !== feedback.status;

    if (!isStatusChanged && !content) {
      setFormError("Vui lòng thay đổi trạng thái hoặc nhập nội dung phản hồi.");
      return;
    }

    if (content.length > 5000) {
      setFormError("Nội dung phản hồi không được vượt quá 5000 ký tự.");
      return;
    }

    setSubmitting(true);
    setFormError("");

    const errors: string[] = [];
    let statusUpdated = false;
    let responseSent = false;
    let needsReview = false;

    try {
      // 1. Cập nhật trạng thái nếu có thay đổi.
      if (isStatusChanged) {
        try {
          const statusResponse = await fetch(
           `/api/admin/feedback/${encodeURIComponent(feedbackId)}/status`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                status: newStatus,
              }),
            }
          );

          const statusResult = await statusResponse.json();

          if (!statusResponse.ok || !statusResult.success) {
            throw new Error(
              statusResult.message || "Không thể cập nhật trạng thái."
            );
          }

          statusUpdated = true;
        } catch (err) {
          errors.push(
            err instanceof Error
              ? err.message
              : "Cập nhật trạng thái thất bại."
          );
        }
      }

      // 2. Gửi phản hồi nếu người dùng đã nhập nội dung.
      if (content) {
        try {
          const response = await fetch(
            `/api/admin/feedback/${encodeURIComponent(feedbackId)}/responses`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ content }),
            }
          );

          const result = await response.json();

          if (!response.ok || !result.success) {
            throw new Error(
              result.message || "Không thể gửi phản hồi."
            );
          }

          responseSent = true;
          needsReview = result.needsReview === true;
          setNewResponse("");
        } catch (err) {
          errors.push(
            err instanceof Error
              ? err.message
              : "Gửi phản hồi thất bại."
          );
        }
      }

      // Tải lại dữ liệu sau khi xử lý.
      await refreshData();
      setNewStatus(null);

      const statusMessage = statusUpdatedMessage(feedback.feedbackId, newStatus);

      if (errors.length > 0) {
        // Nói rõ phần nào đã xong khi chỉ một trong hai việc bị lỗi.
        const done = statusUpdated
          ? `${statusMessage}, nhưng chưa gửi được phản hồi. `
          : responseSent
            ? "Đã gửi phản hồi, nhưng chưa đổi được trạng thái. "
            : "";

        showSnackbar(done + errors.join(" "), "error");
      } else if (needsReview) {
        showSnackbar(
          "Đã gửi phản hồi. Góp ý tạm ẩn khỏi trang công khai cho đến khi ADMIN duyệt."
        );
      } else if (statusUpdated) {
        showSnackbar(
          responseSent ? `${statusMessage} và gửi phản hồi.` : `${statusMessage}.`
        );
      } else if (responseSent) {
        showSnackbar(`Đã gửi phản hồi cho góp ý ${feedback.feedbackId}.`);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải thông tin góp ý...
      </div>
    );
  }

  async function handleChangeVisibility(isPublic: boolean) {
    if (!feedback || visibilitySubmitting) return;

    setVisibilitySubmitting(true);

    try {
      const response = await fetch(
        `/api/admin/feedback/${encodeURIComponent(feedbackId)}/visibility`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ isPublic }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Không thể thay đổi trạng thái công khai."
        );
      }

      await refreshData();
      showSnackbar(result.message);
    } catch (err) {
      showSnackbar(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi thay đổi trạng thái công khai.",
        "error"
      );
    } finally {
      setVisibilitySubmitting(false);
    }
  }

  if (!feedback) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <p className="font-medium text-red-600">
          {error || "Không tìm thấy góp ý."}
        </p>

        <Link
          href={listHref}
          className="mt-5 inline-block text-sm font-semibold text-primary-dark hover:underline"
        >
          ← Quay lại danh sách góp ý
        </Link>
      </div>
    );
  }

  const deadline = getDeadline(feedback.dueAt);
  // Chỉ ADMIN mới có quyền chuyển đơn vị.
  const isAdmin = feedback.canAssign;
  const sensitiveTerms = findSensitiveTerms([
    feedback.content,
    ...responses.map((item) => item.content),
  ]);

  return (
    <div className="space-y-6">
      {/* Tiêu đề */}
      <div className="rounded-2xl border border-[#DCE4C8] bg-gradient-to-r from-[#F4F7EB] to-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href={listHref}
              className="inline-flex items-center rounded-lg bg-white px-3 py-2 text-sm font-semibold text-[#536329] shadow-sm transition hover:bg-[#E8EED9]"
            >
              ← Quay lại danh sách
            </Link>

            <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
              Chi tiết góp ý
            </h2>

            <p className="mt-2 break-all text-sm font-medium text-slate-500">
              Mã góp ý:{" "}
              <span className="font-bold text-[#536329]">
                {feedback.feedbackId}
              </span>
            </p>
          </div>

          <span
            className={`w-fit shrink-0 rounded-xl border px-4 py-2 text-sm font-bold shadow-sm ${getFeedbackStatusClass(feedback.status)}`}
          >
            {getFeedbackStatusLabel(feedback.status)}
          </span>
        </div>
      </div>

      {/* Thông báo */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Nội dung góp ý */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE4C8] bg-white shadow-sm">
        <div className="border-b border-[#E5EBD8] bg-gradient-to-r from-[#F5F7EF] to-white px-5 py-4 sm:px-6">
          <h3 className="text-lg font-extrabold text-[#35451A]">
            Nội dung góp ý
          </h3>
          <p className="mt-1 text-sm text-primary">
            Thông tin người gửi và nội dung ý kiến đóng góp
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">
                Mã góp ý
              </p>
              <p className="mt-1 break-all font-semibold text-slate-800">
                {feedback.feedbackId}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">
                Mã hòm thư
              </p>
              <p className="mt-1 break-words font-semibold text-slate-800">
                {feedback.mailboxId}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">
                Tên hòm thư
              </p>
              <p className="mt-1 break-words font-semibold text-slate-800">
                {feedback.mailboxName}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">
                Vị trí
              </p>
              <p className="mt-1 break-words font-semibold text-slate-800">
                {feedback.location || "Chưa có thông tin"}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">
                Ngày gửi
              </p>
              <p className="mt-1 font-medium text-slate-800">
                {formatDate(feedback.createdAt)}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">
                Cập nhật gần nhất
              </p>
              <p className="mt-1 font-medium text-slate-800">
                {formatDate(feedback.updatedAt)}
              </p>
            </div>
          </div>

          {sender && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <p className="text-sm font-semibold text-slate-700">
                Thông tin người gửi (chỉ quản trị viên, người gửi tự khai)
              </p>

              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {[
                  ["Họ và tên", sender.name],
                  ["Số điện thoại", sender.phone],
                  ["Cấp bậc", sender.rank],
                  ["Đơn vị", sender.unit],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="mt-1 break-words font-medium text-slate-800">
                      {value || "Không có"}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="text-sm font-semibold text-slate-700">
              Nội dung người gửi
            </p>

            <div className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-[#DCE4C8] border-l-4 border-l-primary bg-[#F5F7EF] p-5 text-base font-medium leading-8 text-slate-800">
              {feedback.content}
            </div>
          </div>

          <div className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-700">
                Trạng thái công khai: {VISIBILITY_LABELS[feedback.visibility]}
              </p>

              <p className="mt-1 text-sm text-slate-600">
                {VISIBILITY_NOTES[feedback.visibility]}
              </p>
            </div>

            {feedback.canProcess &&
              feedback.visibility !== "PUBLIC" &&
              sensitiveTerms.length > 0 && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <strong>Cần đọc kỹ trước khi công khai.</strong> Nội dung hoặc
                  phản hồi có cụm từ giống phiên hiệu, vị trí hay số liên lạc:{" "}
                  {sensitiveTerms.join(", ")}.
                </p>
              )}

            {feedback.canProcess && (
              <SubmitButton
                type="button"
                onClick={() =>
                  handleChangeVisibility(
                    isAdmin
                      ? feedback.visibility !== "PUBLIC"
                      : feedback.visibility === "PRIVATE"
                  )
                }
                pending={visibilitySubmitting}
                pendingText="Đang cập nhật..."
                className={`min-h-11 w-full rounded-lg px-5 py-2.5 text-sm font-bold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${
                  feedback.visibility === "PUBLIC" ||
                  (!isAdmin && feedback.visibility === "PENDING")
                    ? "bg-amber-700 hover:bg-amber-800"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                {feedback.visibility === "PUBLIC"
                  ? "Chuyển về riêng tư"
                  : feedback.visibility === "PENDING"
                    ? isAdmin
                      ? "Duyệt công khai"
                      : "Hủy đề nghị công khai"
                    : "Công khai góp ý"}
              </SubmitButton>
            )}

            {isAdmin &&
              feedback.visibility === "PENDING" &&
              !visibilitySubmitting && (
                <button
                  type="button"
                  onClick={() => handleChangeVisibility(false)}
                  className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:ml-3 sm:w-auto"
                >
                  Không công khai
                </button>
              )}
          </div>
        </div>
      </section>

      {/* Đơn vị giải quyết */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE4C8] bg-white shadow-sm">
        <div className="border-b border-[#E5EBD8] bg-[#F5F7EF] px-5 py-4 sm:px-6">
          <h3 className="text-lg font-extrabold text-[#35451A]">
            Đơn vị giải quyết
          </h3>
          <p className="mt-1 font-semibold text-slate-800">
            {feedback.assignedUnitName || "Chưa có đơn vị, ADMIN xử lý"}
          </p>

          {(deadline || ESCALATION_LABELS[feedback.escalationState]) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {ESCALATION_LABELS[feedback.escalationState] && (
                <span className="rounded-full border border-[#C5D3A0] bg-white px-3 py-1 text-xs font-semibold text-[#35451A]">
                  {ESCALATION_LABELS[feedback.escalationState]}
                </span>
              )}
              {deadline && (
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${deadline.className}`}
                >
                  {deadline.label} · Hạn {formatDate(feedback.dueAt)}
                </span>
              )}
            </div>
          )}

          {feedback.ownerUnitName &&
            feedback.ownerUnitName !== feedback.assignedUnitName && (
              <p className="mt-2 text-sm text-slate-600">
                Đơn vị kiến nghị: {feedback.ownerUnitName}
              </p>
            )}
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          {unitsError && (
            <p role="alert" className="text-sm text-red-700">
              {unitsError}
            </p>
          )}

          {feedback.canRespondEscalation && (
            <RespondEscalationForm
              feedbackId={feedback.feedbackId}
              ownerUnitName={feedback.ownerUnitName}
              onDone={handleUnitChanged}
            />
          )}

          {feedback.canEscalate &&
            (escalating ? (
              <EscalateForm
                feedbackId={feedback.feedbackId}
                units={units}
                onDone={handleUnitChanged}
              />
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-600">
                  Vượt thẩm quyền của đơn vị? Hãy kiến nghị phòng ban cấp trên.
                </p>
                <button
                  type="button"
                  onClick={() => setEscalating(true)}
                  className="admin-btn-secondary min-h-11 shrink-0"
                >
                  Kiến nghị cấp trên
                </button>
              </div>
            ))}

          {feedback.canAssign && (
            <AssignUnitForm
              feedbackId={feedback.feedbackId}
              currentUnitId={feedback.assignedUnitId}
              units={units}
              canUnassign
              allowCurrent={["PENDING", "ADMIN_REVIEW"].includes(
                feedback.escalationState
              )}
              showNote
              onDone={handleUnitChanged}
            />
          )}

          {!feedback.canProcess && !feedback.canRespondEscalation && (
            <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
              {getReadOnlyMessage(feedback)}
            </p>
          )}

          {assignments.length > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <h4 className="text-sm font-semibold text-slate-700">
                Lịch sử chuyển xử lý (nội bộ, {assignments.length})
              </h4>

              {assignments.map((item) => (
                <div
                  key={item.historyId}
                  className="rounded-lg bg-[#F5F7EF] px-4 py-3"
                >
                  <p className="text-sm font-semibold text-slate-800">
                    {item.fromUnitName === item.toUnitName
                      ? item.toUnitName
                      : `${item.fromUnitName || "Chưa phân công"} → ${item.toUnitName || "Chưa phân công"}`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {ASSIGNMENT_LABELS[item.action] || "Phân công"} ·{" "}
                    {item.changedByName} · {formatDate(item.createdAt)}
                  </p>
                  {item.note && (
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">
                      {item.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

    {/* Xử lý góp ý */}
    {feedback.canProcess && (
    <section className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
      <div className="border-b border-amber-100 bg-gradient-to-r from-amber-50 to-white px-5 py-4 sm:px-6">
        <h3 className="text-lg font-extrabold text-amber-950">
          Xử lý góp ý
        </h3>
        <p className="mt-1 text-sm text-amber-700">
          Cập nhật trạng thái và gửi phản hồi của đơn vị
        </p>
      </div>

      <div className="p-5 sm:p-6">
        <form
          onSubmit={handleUpdateFeedback}
          className="mt-5 space-y-5"
        >
          {/* Trạng thái */}
          <div>
            <label
              htmlFor="newStatus"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Trạng thái mới
            </label>

            <select
              id="newStatus"
              value={newStatus}
              onChange={(event) => setNewStatus(event.target.value)}
              disabled={submitting}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            >
              {STATUS_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          {/* Nội dung phản hồi */}
          <div>
            <label
              htmlFor="newResponse"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Nội dung phản hồi
            </label>

            <textarea
              id="newResponse"
              value={newResponse}
              onChange={(event) => setNewResponse(event.target.value)}
              maxLength={5000}
              rows={5}
              disabled={submitting}
              placeholder="Nhập nội dung phản hồi cho ý kiến này..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base leading-6 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm sm:leading-6"
            />

            <p className="mt-1 text-right text-xs text-slate-500">
              {newResponse.length}/5000
            </p>
          </div>

          {formError && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-700">
              {formError}
            </p>
          )}

          {/* Nút cập nhật duy nhất */}
          <SubmitButton
            type="submit"
            pending={submitting}
            pendingText="Đang cập nhật..."
            disabled={
              newStatus === feedback.status && !newResponse.trim()
            }
            className="w-full rounded-lg bg-[#4B5320] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#35451A] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Cập nhật
          </SubmitButton>
        </form>
      </div>
    </section>
    )}

      {/* Danh sách phản hồi */}
      {/* Lịch sử xử lý: phản hồi và trạng thái trong cùng một khung */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE4C8] bg-white shadow-sm">
        <div className="border-b border-[#E5EBD8] bg-[#F5F7EF] px-5 py-4 sm:px-6">
          <h3 className="text-lg font-extrabold text-[#35451A]">
            Lịch sử xử lý ({responses.length + history.length})
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi các phản hồi và thay đổi trạng thái của góp ý
          </p>
        </div>

        <div className="p-5 sm:p-6">

          {/* Lịch sử phản hồi */}
          <div className="mt-5">
            <h4 className="text-sm font-semibold text-slate-700">
              Lịch sử phản hồi ({responses.length})
            </h4>

            {responses.length === 0 ? (
              <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                Chưa có phản hồi nào.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {responses.map((item) => (
                  <div
                    key={item.responseId}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4"
                  >
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm font-semibold text-slate-800">
                        {item.adminName}
                      </p>

                      <p className="text-xs text-slate-600">
                        {formatDate(item.createdAt)}
                      </p>
                    </div>

                    <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">
                      {item.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Đường phân cách */}
          <div className="my-6 border-t border-slate-100" />
          {/* Lịch sử trạng thái */}
          <div>
            <h4 className="text-sm font-semibold text-slate-700">
              Lịch sử trạng thái ({history.length})
            </h4>

            {history.length === 0 ? (
              <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                Chưa có lịch sử thay đổi trạng thái.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {history.map((item) => (
                  <div
                    key={item.historyId}
                    className="rounded-r-xl border-l-4 border-[#82964B] bg-[#F5F7EF] py-3 pl-4 pr-3"
                  >
                    <p className="text-sm font-semibold text-slate-800">
                      {getFeedbackStatusLabel(item.oldStatus)} →{" "}
                      {getFeedbackStatusLabel(item.newStatus)}
                    </p>

                    <p className="mt-1 text-xs text-slate-600">
                      {item.changedByName} · {formatDate(item.createdAt)}
                    </p>

                    {item.note && (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">
                        Ghi chú: {item.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {snackbar}
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";

import {
  getErrorMessage,
  requestJson,
  type Unit,
} from "@/lib/admin-client";

const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm";

type ApiResult = { success: boolean; message?: string };

type EscalateFormProps = {
  feedbackId: string;
  units: Unit[];
  onDone: (message: string) => void;
};

function escalationUrl(feedbackId: string) {
  return `/api/admin/feedback/${encodeURIComponent(feedbackId)}/escalation`;
}

/** Đơn vị kiến nghị góp ý vượt thẩm quyền lên phòng ban. */
export function EscalateForm({
  feedbackId,
  units,
  onDone,
}: EscalateFormProps) {
  const [unitId, setUnitId] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const departments = units.filter(
    (unit) => unit.type === "DEPARTMENT" && unit.status === "ACTIVE"
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const result = await requestJson<ApiResult>(
        escalationUrl(feedbackId),
        "POST",
        { unitId, note }
      );

      onDone(result.message || "Đã gửi kiến nghị.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label
          htmlFor="escalateUnit"
          className="mb-2 block text-sm font-medium text-slate-700"
        >
          Phòng ban tiếp nhận
        </label>
        <select
          id="escalateUnit"
          required
          value={unitId}
          onChange={(event) => setUnitId(event.target.value)}
          disabled={submitting}
          className={fieldClass}
        >
          <option value="">Chọn phòng ban</option>
          {departments.map((unit) => (
            <option key={unit.unitId} value={unit.unitId}>
              {unit.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="escalateNote"
          className="mb-2 block text-sm font-medium text-slate-700"
        >
          Lý do kiến nghị (bắt buộc)
        </label>
        <textarea
          id="escalateNote"
          required
          rows={4}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={submitting}
          className={fieldClass}
        />
        <p className="mt-2 text-sm text-slate-600">
          <strong>Nội bộ:</strong> người gửi không thấy lý do này, chỉ thấy
          &quot;Đang xử lý&quot;. Sau khi gửi, đơn vị chỉ theo dõi, không sửa
          được.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || !unitId || !note.trim()}
        className="admin-btn-primary min-h-11"
      >
        {submitting ? "Đang gửi..." : "Gửi kiến nghị"}
      </button>
    </form>
  );
}

type RespondFormProps = {
  feedbackId: string;
  ownerUnitName: string;
  onDone: (message: string) => void;
};

/** Phòng ban tiếp nhận hoặc trả lại kiến nghị. */
export function RespondEscalationForm({
  feedbackId,
  ownerUnitName,
  onDone,
}: RespondFormProps) {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function respond(decision: "ACCEPT" | "RETURN") {
    if (decision === "RETURN" && !note.trim()) {
      setError("Vui lòng nhập ý kiến chỉ đạo khi trả lại đơn vị.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const result = await requestJson<ApiResult>(
        escalationUrl(feedbackId),
        "PATCH",
        { decision, note }
      );

      onDone(result.message || "Đã trả lời kiến nghị.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label
          htmlFor="respondNote"
          className="mb-2 block text-sm font-medium text-slate-700"
        >
          Ý kiến chỉ đạo (bắt buộc khi trả lại)
        </label>
        <textarea
          id="respondNote"
          rows={3}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={submitting}
          className={fieldClass}
        />
        <p className="mt-2 text-sm text-slate-600">
          <strong>Nội bộ:</strong> người gửi không thấy ý kiến này.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void respond("ACCEPT")}
          disabled={submitting}
          className="admin-btn-primary min-h-11"
        >
          Tiếp nhận và giải quyết
        </button>
        <button
          type="button"
          onClick={() => void respond("RETURN")}
          disabled={submitting}
          className="admin-btn-secondary min-h-11"
        >
          Trả lại {ownerUnitName || "đơn vị"}
        </button>
      </div>
    </div>
  );
}

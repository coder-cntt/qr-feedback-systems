"use client";

import { useState, type FormEvent } from "react";

import SubmitButton from "@/components/submit-button";
import {
  getErrorMessage,
  requestJson,
  type Unit,
} from "@/lib/admin-client";

type AssignUnitFormProps = {
  feedbackId: string;
  currentUnitId: string;
  units: Unit[];
  canUnassign?: boolean;
  // Cho phép chọn lại đơn vị hiện tại (khi quyết định kiến nghị).
  allowCurrent?: boolean;
  showNote?: boolean;
  // Đợi tải lại dữ liệu xong mới cho thao tác tiếp.
  onDone: (message: string) => void | Promise<void>;
};

/** Chọn đơn vị và phân công hoặc chuyển góp ý. */
export default function AssignUnitForm({
  feedbackId,
  currentUnitId,
  units,
  canUnassign = false,
  allowCurrent = false,
  showNote = false,
  onDone,
}: AssignUnitFormProps) {
  const [unitId, setUnitId] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const options = units.filter(
    (unit) =>
      unit.status === "ACTIVE" &&
      (allowCurrent || unit.unitId !== currentUnitId)
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!unitId || submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const result = await requestJson<{
        success: boolean;
        message?: string;
      }>(
        `/api/admin/feedback/${encodeURIComponent(feedbackId)}/assignment`,
        "PATCH",
        { unitId: unitId === "NONE" ? "" : unitId, note }
      );

      await onDone(result.message || "Đã phân công góp ý.");
      setUnitId("");
      setNote("");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          aria-label="Đơn vị tiếp nhận"
          value={unitId}
          onChange={(event) => setUnitId(event.target.value)}
          disabled={submitting}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        >
          <option value="">Chọn đơn vị tiếp nhận</option>

          {[
            { label: "Đơn vị", type: "UNIT" },
            { label: "Phòng ban cấp trên", type: "DEPARTMENT" },
          ].map((group) => (
            <optgroup key={group.type} label={group.label}>
              {options
                .filter((unit) => unit.type === group.type)
                .map((unit) => (
                  <option key={unit.unitId} value={unit.unitId}>
                    {unit.name}
                  </option>
                ))}
            </optgroup>
          ))}

          {canUnassign && currentUnitId && (
            <option value="NONE">Bỏ phân công</option>
          )}
        </select>

        <SubmitButton
          type="submit"
          pending={submitting}
          pendingText="Đang chuyển..."
          disabled={!unitId}
          className="min-h-11 shrink-0 rounded-lg bg-[#4B5320] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#35451A] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {currentUnitId ? "Chuyển đơn vị" : "Phân công"}
        </SubmitButton>
      </div>

      {showNote && (
        <input
          type="text"
          aria-label="Ghi chú phân công"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={1000}
          disabled={submitting}
          placeholder="Ghi chú cho đơn vị tiếp nhận (không bắt buộc)"
          className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}

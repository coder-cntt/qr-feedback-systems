"use client";

import { useState } from "react";

import SubmitButton from "@/components/submit-button";
import TopicSelect from "@/components/topic-select";
import {
  getErrorMessage,
  refreshData,
  saveFeedbackTopics,
  useTopics,
} from "@/lib/admin-client";
import { suggestTopic } from "@/lib/topics";

type Props = {
  feedbackId: string;
  content: string;
  /** null: chưa ai xác nhận. */
  topicId: string | null;
  canEdit: boolean;
  onSaved: (message: string) => void;
};

/** Lĩnh vực của một góp ý, có gợi ý sẵn khi chưa xác nhận. */
export default function TopicField({
  feedbackId,
  content,
  topicId,
  canEdit,
  onSaved,
}: Props) {
  const { topics } = useTopics();
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const value = selected ?? topicId ?? suggestTopic(content, topics);
  const name = topics.find((item) => item.id === value)?.name ?? "Khác";

  async function save() {
    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      await saveFeedbackTopics([{ feedbackId, topicId: value }]);
      await refreshData();
      setSelected(null);
      onSaved(`Đã lưu lĩnh vực: ${name}.`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="border-t border-slate-100 pt-3">
      <p className="mb-1 text-xs text-slate-600">
        Lĩnh vực{topicId ? "" : " (hệ thống gợi ý, chưa xác nhận)"}
      </p>
      {canEdit ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <TopicSelect
            topics={topics}
            label="Lĩnh vực"
            value={value}
            disabled={submitting}
            onChange={setSelected}
            className="w-full sm:w-72"
          />
          {value !== topicId && (
            <SubmitButton
              pending={submitting}
              pendingText="Đang lưu..."
              onClick={save}
              className="admin-btn-secondary min-h-11"
            >
              {topicId ? "Lưu lĩnh vực" : "Xác nhận"}
            </SubmitButton>
          )}
        </div>
      ) : (
        <p className="text-sm font-semibold text-slate-800">{name}</p>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

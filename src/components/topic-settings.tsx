"use client";

import { useState, type FormEvent } from "react";

import SubmitButton from "@/components/submit-button";
import {
  getErrorMessage,
  refreshData,
  requestJson,
  useTopics,
} from "@/lib/admin-client";
import { OTHER_TOPIC_ID, type Topic } from "@/lib/topics";

const INPUT =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";

export default function TopicSettings() {
  const { topics, loading, error } = useTopics();

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-lg font-bold text-slate-900">Lĩnh vực góp ý</h3>
        <p className="mt-1 text-sm text-slate-600">
          Dùng để phân loại trong báo cáo. Hệ thống gợi ý lĩnh vực theo từ khóa, các
          từ khóa cách nhau bằng dấu phẩy.
        </p>
      </div>
      {loading && <p className="text-sm text-slate-600">Đang tải lĩnh vực...</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {!loading && !error && <TopicForm initial={topics} />}
    </section>
  );
}

function TopicForm({ initial }: { initial: Topic[] }) {
  const [topics, setTopics] = useState(initial);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const groups = [...new Set(initial.map((item) => item.group))];

  function change(id: string, fields: Partial<Topic>) {
    setMessage("");
    setTopics((current) =>
      current.map((item) => (item.id === id ? { ...item, ...fields } : item))
    );
  }

  function add() {
    setMessage("");
    setTopics((current) => [
      ...current,
      {
        id: `them-${crypto.randomUUID().slice(0, 8)}`,
        group: groups[0],
        name: "",
        keywords: "",
        active: true,
      },
    ]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const result = await requestJson<{ success: boolean; message?: string }>(
        "/api/admin/topics",
        "PATCH",
        { topics }
      );

      await refreshData();
      setMessage(result.message ?? "Đã lưu.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="admin-panel p-4 sm:p-6">
      <ul className="divide-y divide-slate-100">
        {topics
          .filter((item) => item.id !== OTHER_TOPIC_ID)
          .map((item) => (
            <li
              key={item.id}
              className="grid gap-2 py-3 first:pt-0 sm:grid-cols-[180px_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-center"
            >
              <select
                aria-label={`Nhóm của ${item.name || "lĩnh vực mới"}`}
                value={item.group}
                onChange={(event) => change(item.id, { group: event.target.value })}
                className={INPUT}
              >
                {groups.map((group) => (
                  <option key={group}>{group}</option>
                ))}
              </select>
              <input
                aria-label="Tên lĩnh vực"
                value={item.name}
                maxLength={60}
                required
                placeholder="Tên lĩnh vực"
                onChange={(event) => change(item.id, { name: event.target.value })}
                className={INPUT}
              />
              <input
                aria-label={`Từ khóa của ${item.name || "lĩnh vực mới"}`}
                value={item.keywords}
                maxLength={500}
                placeholder="Từ khóa"
                onChange={(event) =>
                  change(item.id, { keywords: event.target.value })
                }
                className={INPUT}
              />
              <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={item.active}
                  onChange={(event) =>
                    change(item.id, { active: event.target.checked })
                  }
                  className="h-5 w-5 accent-[#4B5320]"
                />
                Dùng
              </label>
            </li>
          ))}
      </ul>

      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm font-medium text-emerald-800">
          {message}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <SubmitButton
          type="submit"
          pending={submitting}
          pendingText="Đang lưu..."
          className="admin-btn-primary min-h-11"
        >
          Lưu lĩnh vực
        </SubmitButton>
        <button
          type="button"
          onClick={add}
          disabled={submitting || topics.length >= 40}
          className="admin-btn-secondary min-h-11"
        >
          Thêm lĩnh vực
        </button>
      </div>
    </form>
  );
}

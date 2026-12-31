"use client";

import { useState, type FormEvent } from "react";

import SubmitButton from "@/components/submit-button";
import TopicSettings from "@/components/topic-settings";
import {
  getErrorMessage,
  refreshData,
  requestJson,
  useAdminData,
} from "@/lib/admin-client";
import type { Settings } from "@/lib/settings";

type TextField = Exclude<
  keyof Settings,
  "showUnitPublic" | "requirePublishApproval"
>;
type SwitchField = Exclude<keyof Settings, TextField>;

const TEXT_FIELDS: {
  key: TextField;
  label: string;
  note: string;
  maxLength: number;
}[] = [
  {
    key: "orgName",
    label: "Tên hiển thị",
    note: "Hiện ở đầu và cuối trang.",
    maxLength: 100,
  },
  {
    key: "logoPath",
    label: "Đường dẫn logo",
    note: "Ảnh trong thư mục public/branding. Để trống nếu không dùng logo.",
    maxLength: 120,
  },
  {
    key: "operatorName",
    label: "Đơn vị vận hành",
    note: "Hiện ở cuối trang. Có thể để trống.",
    maxLength: 200,
  },
  {
    key: "supportName",
    label: "Hỗ trợ kỹ thuật",
    note: "Hiện ở cuối trang. Có thể để trống.",
    maxLength: 200,
  },
  {
    key: "codePrefix",
    label: "Tiền tố mã tra cứu",
    note: "2-10 chữ cái không dấu hoặc chữ số. Mã đã cấp vẫn dùng được.",
    maxLength: 10,
  },
];

const SWITCH_FIELDS: { key: SwitchField; label: string; note: string }[] = [
  {
    key: "showUnitPublic",
    label: "Hiện tên đơn vị phụ trách trên trang công khai",
    note: "Khi tắt, người chưa đăng nhập chỉ thấy tên và địa điểm hòm thư.",
  },
  {
    key: "requirePublishApproval",
    label: "ADMIN duyệt trước khi công khai góp ý",
    note: "Khi tắt, đơn vị tự xem lại, che thông tin rồi công khai góp ý của mình.",
  },
];

export default function AdminSettings() {
  const { data, loading, error } = useAdminData<{
    success: boolean;
    settings?: Settings;
  }>("/api/admin/settings");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Cài đặt</h2>
        <p className="mt-1 text-sm text-slate-600">
          Tên, logo, mã tra cứu và quy tắc công khai của hệ thống.
        </p>
      </div>

      {loading && <p className="text-sm text-slate-500">Đang tải cài đặt...</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {data?.settings && <SettingsForm initial={data.settings} />}
      {data?.settings && <TopicSettings />}
    </div>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [values, setValues] = useState(initial);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function change(field: keyof Settings, value: string | boolean) {
    setMessage("");
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const result = await requestJson<{ success: boolean; message?: string }>(
        "/api/admin/settings",
        "PATCH",
        values
      );

      await refreshData();
      setMessage(
        `${result.message ?? "Đã lưu."} Tải lại trang để thấy tên và logo mới.`
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="admin-panel space-y-6 p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {TEXT_FIELDS.map((field) => (
          <div key={field.key}>
            <label
              htmlFor={field.key}
              className="mb-1 block text-sm font-medium text-slate-800"
            >
              {field.label}
            </label>
            <input
              id={field.key}
              aria-describedby={`${field.key}-note`}
              value={values[field.key]}
              maxLength={field.maxLength}
              onChange={(event) => change(field.key, event.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
            />
            <p id={`${field.key}-note`} className="mt-1 text-xs text-slate-600">
              {field.note}
            </p>
          </div>
        ))}
      </div>

      <div className="space-y-4 border-t border-slate-200 pt-5">
        {SWITCH_FIELDS.map((field) => (
          <label key={field.key} className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={values[field.key]}
              onChange={(event) => change(field.key, event.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#4B5320]"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                {field.label}
              </span>
              <span className="mt-0.5 block text-xs text-slate-600">
                {field.note}
              </span>
            </span>
          </label>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm font-medium text-emerald-800">
          {message}
        </p>
      )}

      <SubmitButton
        type="submit"
        pending={submitting}
        pendingText="Đang lưu..."
        className="min-h-11 rounded-lg bg-primary px-6 py-2 text-sm font-bold text-white hover:bg-primary-dark"
      >
        Lưu cài đặt
      </SubmitButton>
    </form>
  );
}

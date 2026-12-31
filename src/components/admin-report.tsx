"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import SubmitButton from "@/components/submit-button";
import TopicSelect from "@/components/topic-select";
import {
  getErrorMessage,
  refreshData,
  saveFeedbackTopics,
  useAdminData,
  useTopics,
  useUnits,
} from "@/lib/admin-client";
import type { PeriodKind } from "@/lib/period";
import { percent, type Report } from "@/lib/report";
import type { ReportFile } from "@/lib/report-files";
import type { UnitNaming } from "@/lib/report-text";

const KINDS: { value: PeriodKind; label: string }[] = [
  { value: "month", label: "Tháng" },
  { value: "quarter", label: "Quý" },
  { value: "half", label: "6 tháng" },
  { value: "year", label: "Năm" },
  { value: "custom", label: "Tự chọn ngày" },
];

const INDEX_LABELS: Record<string, string[]> = {
  month: Array.from({ length: 12 }, (_, index) => `Tháng ${index + 1}`),
  quarter: ["Quý I", "Quý II", "Quý III", "Quý IV"],
  half: ["6 tháng đầu năm", "6 tháng cuối năm"],
};

const FILES: { value: ReportFile; label: string; note: string }[] = [
  { value: "report", label: "Báo cáo chính", note: "Word, văn xuôi" },
  { value: "tables", label: "Phụ lục I", note: "Word, bảng số liệu" },
  {
    value: "contents",
    label: "Phụ lục II",
    note: "Word, nội dung góp ý. Hãy đọc lại trước khi gửi đi",
  },
  { value: "excel", label: "Danh sách góp ý", note: "Excel, để lọc và tính thêm" },
];

const NAMINGS: { value: UnitNaming; label: string }[] = [
  { value: "all", label: "Nêu tên các đơn vị" },
  { value: "best", label: "Chỉ nêu đơn vị làm tốt" },
  { value: "none", label: "Chỉ ghi số chung" },
];

const FIELD =
  "min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";

type Props = {
  isAdmin: boolean;
  orgName: string;
  today: { year: number; month: number };
};

export default function AdminReport({ isAdmin, orgName, today }: Props) {
  const [kind, setKind] = useState<PeriodKind>("month");
  const [year, setYear] = useState(today.year);
  const [index, setIndex] = useState(today.month);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [unitId, setUnitId] = useState("");

  const isReady = kind !== "custom" || Boolean(from && to);
  const query = new URLSearchParams(
    kind === "custom"
      ? { kind, from, to, unitId }
      : { kind, year: String(year), index: String(index), unitId }
  );
  const { data, loading, refreshing, error } = useAdminData<{
    success: boolean;
    report?: Report;
  }>(isReady ? `/api/admin/report?${query}` : null, { keepPreviousData: true });
  const report = isReady ? data?.report : undefined;

  function changeKind(value: PeriodKind) {
    const size = { month: 1, quarter: 3, half: 6, year: 12, custom: 1 }[value];

    setKind(value);
    // Đang xem năm nay thì mở kỳ hiện tại, năm khác thì mở kỳ đầu.
    setIndex(year === today.year ? Math.ceil(today.month / size) : 1);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold text-slate-900">
          Báo cáo{report ? ` ${report.period.label}` : ""}
        </h2>
        {report && (
          <button
            type="button"
            onClick={() => window.print()}
            className="admin-btn-secondary min-h-11 print:hidden"
          >
            In trang này
          </button>
        )}
      </div>

      <div className="admin-panel flex flex-wrap items-center gap-2 p-4 print:hidden">
        <select
          aria-label="Loại kỳ"
          value={kind}
          onChange={(event) => changeKind(event.target.value as PeriodKind)}
          className={FIELD}
        >
          {KINDS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>

        {INDEX_LABELS[kind] && (
          <select
            aria-label="Kỳ báo cáo"
            value={index}
            onChange={(event) => setIndex(Number(event.target.value))}
            className={FIELD}
          >
            {INDEX_LABELS[kind].map((label, position) => (
              <option key={label} value={position + 1}>
                {label}
              </option>
            ))}
          </select>
        )}

        {kind !== "custom" ? (
          <select
            aria-label="Năm"
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            className={FIELD}
          >
            {[0, 1, 2, 3, 4].map((back) => (
              <option key={back} value={today.year - back}>
                {today.year - back}
              </option>
            ))}
          </select>
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              Từ
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => setFrom(event.target.value)}
                className={FIELD}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              đến
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => setTo(event.target.value)}
                className={FIELD}
              />
            </label>
          </>
        )}

        {isAdmin && <UnitFilter value={unitId} onChange={setUnitId} />}
      </div>

      {!isReady && (
        <p className="admin-panel p-4 text-sm text-slate-600">
          Chọn ngày bắt đầu và ngày kết thúc để xem báo cáo.
        </p>
      )}
      {error && (
        <p role="alert" className="admin-panel p-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {loading && isReady && (
        <p className="admin-panel p-4 text-sm text-slate-600">
          Đang tổng hợp số liệu...
        </p>
      )}

      {report && !error && (
        <div
          className={`space-y-4 ${refreshing ? "opacity-60" : ""}`}
          aria-busy={refreshing}
        >
          <Summary report={report} />
          <Unconfirmed key={report.period.label + unitId} items={report.unconfirmed} />
          <ExportPanel
            report={report}
            orgName={orgName}
            isAdmin={isAdmin}
            disabled={refreshing}
          />
          <Details report={report} />
        </div>
      )}
    </div>
  );
}

function UnitFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { units } = useUnits();

  return (
    <select
      aria-label="Đơn vị"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={FIELD}
    >
      <option value="">Tất cả đơn vị</option>
      {units.map((unit) => (
        <option key={unit.unitId} value={unit.unitId}>
          {unit.name}
        </option>
      ))}
    </select>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="admin-panel break-inside-avoid">
      <h3 className="border-b border-[#E5EBD8] bg-[#F5F7EF] px-4 py-3 text-base font-extrabold text-[#35451A]">
        {title}
      </h3>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Summary({ report }: { report: Report }) {
  const { totals, previous } = report;
  const change = totals.received - previous.received;
  const cards = [
    { label: "Tồn kỳ trước", value: totals.opening },
    {
      label: "Nhận mới",
      value: totals.received,
      note:
        change === 0
          ? "Bằng kỳ trước"
          : `${change > 0 ? "Tăng" : "Giảm"} ${Math.abs(change)} so với kỳ trước`,
    },
    { label: "Đã xong", value: totals.closed, note: `${report.rejected} từ chối` },
    {
      label: "Còn tồn",
      value: totals.remaining,
      note: `${totals.overdue} quá hạn`,
      isAlert: totals.overdue > 0,
    },
    {
      label: "Đúng hạn",
      value: percent(totals.onTime, totals.withDeadline),
      note: totals.withDeadline
        ? `${totals.onTime} trên ${totals.withDeadline}`
        : "Chưa có số liệu",
    },
  ];

  return (
    <>
      {!report.isComplete && (
        <p className="text-sm text-slate-700">
          Kỳ này chưa kết thúc, số liệu tính đến hôm nay ({report.asOf}).
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 print:grid-cols-5">
        {cards.map((card) => (
          <div key={card.label} className="admin-panel p-4">
            <dt className="text-sm text-slate-600">{card.label}</dt>
            <dd className="mt-1 text-2xl font-extrabold text-slate-900">
              {card.value}
            </dd>
            {card.note && (
              <dd
                className={`text-xs ${card.isAlert ? "font-semibold text-red-700" : "text-slate-600"}`}
              >
                {card.note}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </>
  );
}

function Table({
  head,
  rows,
  leftColumns = 1,
}: {
  head: string[];
  rows: (string | number)[][];
  leftColumns?: number;
}) {
  const align = (index: number) => (index < leftColumns ? "text-left" : "text-right");

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-300 text-slate-600">
            {head.map((label, index) => (
              <th
                key={label || index}
                className={`whitespace-nowrap px-2 py-2 font-medium first:pl-0 ${align(index)}`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-slate-100 last:border-0">
              {row.map((value, index) => (
                <td
                  key={index}
                  className={`px-2 py-2 text-slate-800 first:pl-0 first:font-medium ${align(index)}`}
                >
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Details({ report }: { report: Report }) {
  const { totals, units, topics, repeats, trend, escalations } = report;
  const highest = Math.max(1, ...topics.map((item) => item.count));

  return (
    <>
      {units.length > 1 && (
        <Panel title="Kết quả theo đơn vị">
          <Table
            head={["Đơn vị", "Tồn cũ", "Nhận", "Xong", "Còn tồn", "Quá hạn", "Đúng hạn"]}
            rows={units.map((unit) => [
              unit.name,
              unit.opening,
              unit.received,
              unit.closed,
              unit.remaining,
              unit.overdue,
              percent(unit.onTime, unit.withDeadline),
            ])}
          />
        </Panel>
      )}

      {report.overdueItems.length > 0 && (
        <Panel title={`Cần đôn đốc (${report.overdueItems.length})`}>
          <ul className="divide-y divide-slate-100 text-sm">
            {report.overdueItems.map((item) => (
              <li key={item.feedbackId} className="flex justify-between gap-4 py-2">
                <Link
                  href={`/quan-tri/chi-tiet/${encodeURIComponent(item.feedbackId)}`}
                  className="min-w-0 break-words text-slate-800 hover:underline"
                >
                  <span className="font-semibold">{item.unit}:</span> {item.content}
                </Link>
                <span className="shrink-0 font-semibold text-red-700">
                  Quá hạn {item.days} ngày
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {repeats.length > 0 && (
        <Panel title="Vấn đề lặp lại">
          <Table
            head={["Hòm thư", "Lĩnh vực", "Số ý kiến"]}
            leftColumns={2}
            rows={repeats.map((item) => [item.mailbox, item.topic, item.count])}
          />
        </Panel>
      )}

      {topics.length > 0 && (
        <Panel title="Theo lĩnh vực">
          <ul className="space-y-3">
            {topics.map((item) => (
              <li key={item.name} className="text-sm">
                <div className="flex justify-between gap-4 text-slate-800">
                  <span>{item.name}</span>
                  <span className="font-semibold">
                    {item.count} · {percent(item.count, totals.received)}
                  </span>
                </div>
                <div className="mt-1 h-2 rounded bg-[#EEF1E4]">
                  <div
                    className="h-2 rounded bg-[#64752F] print:[print-color-adjust:exact]"
                    style={{ width: `${(item.count / highest) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {trend.length > 1 && <Trend trend={trend} />}

      {report.mailboxes.length > 1 && (
        <Panel title="Theo hòm thư">
          <Table
            head={["Hòm thư", "Số ý kiến"]}
            rows={report.mailboxes.map((item) => [item.name, item.count])}
          />
        </Panel>
      )}

      {escalations.sent + escalations.accepted + escalations.returned > 0 && (
        <Panel title="Kiến nghị cấp trên">
          <p className="text-sm text-slate-800">
            {escalations.sent} lượt chuyển lên, {escalations.accepted} lượt được tiếp
            nhận, {escalations.returned} lượt bị trả lại.
          </p>
        </Panel>
      )}
    </>
  );
}

const SERIES = [
  { key: "received", label: "Nhận mới", color: "#A9BE6B" },
  { key: "closed", label: "Đã xong", color: "#35451A" },
] as const;

function Trend({ trend }: { trend: Report["trend"] }) {
  const highest = Math.max(
    1,
    ...trend.flatMap((item) => [item.received, item.closed])
  );

  return (
    <Panel title="Xu hướng">
      <div className="mb-3 flex gap-4 text-xs text-slate-700" aria-hidden="true">
        {SERIES.map((series) => (
          <span key={series.key} className="flex items-center gap-1.5">
            <span
              className="h-3 w-3 rounded-sm print:[print-color-adjust:exact]"
              style={{ background: series.color }}
            />
            {series.label}
          </span>
        ))}
      </div>
      <div className="flex gap-2 border-b border-slate-300" aria-hidden="true">
        {trend.map((item) => (
          <div
            key={item.label}
            className="flex h-32 min-w-0 flex-1 items-end justify-center gap-1"
          >
            {SERIES.map((series) => (
              <div
                key={series.key}
                className="flex h-full w-6 flex-col justify-end text-center text-xs text-slate-700"
              >
                {item[series.key]}
                <div
                  className="rounded-t print:[print-color-adjust:exact]"
                  style={{
                    background: series.color,
                    height: `${(item[series.key] / highest) * 80}%`,
                  }}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="mb-3 mt-1 flex gap-2" aria-hidden="true">
        {trend.map((item) => (
          <span
            key={item.label}
            className="min-w-0 flex-1 text-center text-[11px] text-slate-700 sm:text-xs"
          >
            {item.label}
          </span>
        ))}
      </div>
      <div>
        <Table
          head={["", ...trend.map((item) => item.label)]}
          rows={[
            ["Nhận mới", ...trend.map((item) => item.received)],
            ["Đã xong", ...trend.map((item) => item.closed)],
            ["Còn tồn", ...trend.map((item) => item.remaining)],
          ]}
        />
      </div>
    </Panel>
  );
}

/** Góp ý trong kỳ chưa ai xác nhận lĩnh vực; báo cáo đang tạm dùng gợi ý. */
function Unconfirmed({ items }: { items: Report["unconfirmed"] }) {
  const { topics } = useTopics();
  const [open, setOpen] = useState(false);
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const editable = items.filter((item) => item.canProcess);
  // Apps Script ghi từng dòng nên chia nhỏ để không quá thời gian chờ.
  const batch = editable.slice(0, 50);

  if (items.length === 0) return null;

  async function confirm() {
    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      await saveFeedbackTopics(
        batch.map((item) => ({
          feedbackId: item.feedbackId,
          topicId: changes[item.feedbackId] ?? item.topicId,
        }))
      );
      await refreshData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="admin-panel border-amber-300 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 p-4">
        <p className="text-sm text-amber-900">
          <strong>{items.length} góp ý chưa xác nhận lĩnh vực.</strong> Báo cáo đang
          dùng lĩnh vực do hệ thống gợi ý.
        </p>
        {editable.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="admin-btn-warning min-h-11 bg-white"
          >
            {open ? "Đóng" : "Xem và xác nhận"}
          </button>
        )}
      </div>

      {open && batch.length > 0 && (
        <div className="p-4">
          <ul className="divide-y divide-slate-100">
            {batch.map((item) => (
              <li
                key={item.feedbackId}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <p className="line-clamp-2 min-w-0 break-words text-sm text-slate-800">
                  {item.content}
                </p>
                <TopicSelect
                  topics={topics}
                  label={`Lĩnh vực: ${item.content.slice(0, 60)}`}
                  value={changes[item.feedbackId] ?? item.topicId}
                  disabled={submitting}
                  onChange={(value) =>
                    setChanges((current) => ({ ...current, [item.feedbackId]: value }))
                  }
                  className="w-full shrink-0 sm:w-60"
                />
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-700">
              {error}
            </p>
          )}
          <div className="mt-3">
            <SubmitButton
              pending={submitting}
              pendingText="Đang lưu..."
              onClick={confirm}
              className="admin-btn-primary min-h-11"
            >
              Xác nhận {batch.length} góp ý
            </SubmitButton>
          </div>
        </div>
      )}
    </section>
  );
}

function ExportPanel({
  report,
  orgName,
  isAdmin,
  disabled,
}: {
  report: Report;
  orgName: string;
  isAdmin: boolean;
  disabled: boolean;
}) {
  const [files, setFiles] = useState<ReportFile[]>(["report", "tables"]);
  const [naming, setNaming] = useState<UnitNaming>("all");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    if (creating) return;

    setCreating(true);
    setError("");

    try {
      // Thư viện tạo Word và Excel khá nặng nên chỉ tải khi cần.
      const { createReportZip } = await import("@/lib/report-files");
      const { name, data } = await createReportZip(report, {
        files,
        naming,
        orgName,
      });
      const url = URL.createObjectURL(new Blob([data], { type: "application/zip" }));
      const link = document.createElement("a");

      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      console.error("Create report files failed:", err);
      setError("Không tạo được file báo cáo. Vui lòng thử lại.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <section className="admin-panel print:hidden">
      <h3 className="border-b border-[#E5EBD8] bg-[#F5F7EF] px-4 py-3 text-base font-extrabold text-[#35451A]">
        Xuất báo cáo
      </h3>
      <div className="space-y-4 p-4">
        <fieldset className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <legend className="sr-only">File cần tải</legend>
          {FILES.map((file) => (
            <label key={file.value} className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={files.includes(file.value)}
                onChange={(event) =>
                  setFiles((current) =>
                    event.target.checked
                      ? [...current, file.value]
                      : current.filter((value) => value !== file.value)
                  )
                }
                className="h-5 w-5 shrink-0 accent-[#4B5320]"
              />
              <span className="text-sm">
                <span className="font-semibold text-slate-800">{file.label}</span>
                <span className="block text-xs text-slate-600">{file.note}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {isAdmin && report.units.length > 1 && (
            <select
              aria-label="Cách nêu tên đơn vị"
              value={naming}
              onChange={(event) => setNaming(event.target.value as UnitNaming)}
              className={FIELD}
            >
              {NAMINGS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          )}
          <SubmitButton
            pending={creating}
            pendingText="Đang tạo file..."
            disabled={files.length === 0 || disabled}
            onClick={download}
            className="admin-btn-primary min-h-11"
          >
            Tải thư mục báo cáo
          </SubmitButton>
          <p className="text-xs text-slate-600">
            Mỗi mục là một file riêng, nằm chung trong một thư mục nén.
          </p>
        </div>
      </div>
    </section>
  );
}

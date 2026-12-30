import Link from "next/link";
import { connection } from "next/server";
import { callAppsScript } from "@/lib/app-script";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tổng quan hệ thống",
};
export const instant = false;

type FeedbackItem = {
  feedbackId: string;
  mailboxName: string;
  content: string;
  status: string;
  createdAt: string | null;
};

type AdminFeedbackResponse = {
  success: boolean;
  message?: string;
  stats?: {
    total: number;
    NEW: number;
    RECEIVED?: number;
    IN_PROGRESS: number;
    RESOLVED: number;
    REJECTED: number;
  };
  items?: FeedbackItem[];
};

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

const statusLabels: Record<string, string> = {
  NEW: "Mới tiếp nhận",
  RECEIVED: "Đã tiếp nhận",
  IN_PROGRESS: "Đang xử lý",
  RESOLVED: "Đã giải quyết",
  REJECTED: "Đã từ chối",
};

function statusClass(status: string) {
  switch (status) {
    case "RESOLVED":
      return "bg-green-50 text-green-700";
    case "IN_PROGRESS":
      return "bg-blue-50 text-blue-700";
    case "REJECTED":
      return "bg-red-50 text-red-700";
    default:
      return "bg-amber-50 text-amber-700";
  }
}

export default async function AdminDashboardPage() {
  await connection();

  let data: AdminFeedbackResponse | null = null;
  let error = "";

  try {
    data = await callAppsScript<AdminFeedbackResponse>(
      "listAdminFeedbacks",
      {
        page: 1,
        pageSize: 5,
      }
    );

    if (!data.success) {
      error = data.message || "Không thể tải dữ liệu Dashboard.";
    }
  } catch (err) {
    console.error("Admin dashboard error:", err);
    error = "Không thể kết nối dữ liệu. Vui lòng thử lại sau.";
  }

  const stats = data?.stats;

  const cards = [
  {
    label: "Tổng số góp ý",
    value: stats?.total ?? 0,
    description: "Tất cả góp ý đã gửi",
    cardColor: "border-slate-200 bg-white",
    labelColor: "text-slate-600",
    valueColor: "text-slate-900",
    iconColor: "bg-slate-100 text-slate-600",
    icon: "▤",
  },
  {
    label: "Mới tiếp nhận",
    value: stats?.NEW ?? 0,
    description: "Đang chờ xử lý",
    cardColor: "border-amber-200 bg-amber-50/70",
    labelColor: "text-amber-800",
    valueColor: "text-amber-700",
    iconColor: "bg-amber-100 text-amber-700",
    icon: "✉",
  },
  {
    label: "Đang xử lý",
    value: stats?.IN_PROGRESS ?? 0,
    description: "Đang được giải quyết",
    cardColor: "border-[#DCE4C8] bg-[#F5F7EF]",
    labelColor: "text-[#35451A]",
    valueColor: "text-primary",
    iconColor: "bg-primary-light text-primary",
    icon: "◷",
  },
  {
    label: "Đã giải quyết",
    value: stats?.RESOLVED ?? 0,
    description: "Đã hoàn tất xử lý",
    cardColor: "border-emerald-200 bg-emerald-50/70",
    labelColor: "text-emerald-800",
    valueColor: "text-emerald-700",
    iconColor: "bg-emerald-100 text-emerald-700",
    icon: "✓",
  },
  {
    label: "Đã từ chối",
    value: stats?.REJECTED ?? 0,
    description: "Không được chấp nhận",
    cardColor: "border-rose-200 bg-rose-50/70",
    labelColor: "text-rose-800",
    valueColor: "text-rose-700",
    iconColor: "bg-rose-100 text-rose-700",
    icon: "!",
  },
];

  return (
    <div className="admin-page">
      {/* Tiêu đề Dashboard */}
      <div className="admin-heading">
        <h2>
          Tổng quan hệ thống
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Theo dõi tình hình tiếp nhận và xử lý ý kiến đóng góp.
        </p>
      </div>

      {/* Lỗi tải dữ liệu */}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Các thẻ thống kê */}
      <section className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`relative overflow-hidden rounded-2xl border p-3 sm:p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-md ${card.cardColor}`}
          >
            <div className="flex items-center justify-between gap-3">
              <p className={`text-sm font-bold ${card.labelColor}`}>
                {card.label}
              </p>

              <span
                className={`hidden h-10 w-10 items-center justify-center rounded-xl text-lg sm:flex font-bold ${card.iconColor}`}
              >
                {card.icon}
              </span>
            </div>

            <p className={`mt-1 text-2xl sm:mt-4 sm:text-3xl font-extrabold tabular-nums ${card.valueColor}`}>
              {card.value.toLocaleString("vi-VN")}
            </p>

            <p className="mt-2 hidden text-xs font-medium text-slate-500 sm:block">
              {card.description}
            </p>
          </div>
        ))}
      </section>

      {/* Góp ý mới nhất */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE4C8] bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-[#E8ECD9] bg-gradient-to-r from-[#F4F6EA] to-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4B5320] text-lg text-white">
                ✉
              </span>
              <h3 className="text-lg font-extrabold text-[#384016]">
                Góp ý mới nhất
              </h3>
            </div>

            <p className="mt-2 text-sm text-slate-500">
              Những ý kiến vừa được gửi đến hệ thống.
            </p>
          </div>

          <Link
            href="/quan-tri/danh-sach"
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#4B5320] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#384016]"
          >
            Xem tất cả góp ý
            <span className="ml-2">→</span>
          </Link>
        </div>

        {!error && (data?.items?.length ?? 0) === 0 ? (
          <div className="m-5 rounded-xl border border-dashed border-[#DCE4C8] bg-[#F8F9F4] p-8 text-center">
            <p className="font-semibold text-slate-700">
              Chưa có dữ liệu góp ý.
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Các ý kiến mới gửi sẽ được hiển thị tại đây.
            </p>
          </div>
        ) : (
          !error && (
            <div className="space-y-3 p-4 sm:p-5">
              {(data?.items ?? []).map((item, index) => (
                <article
                  key={item.feedbackId}
                  className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-[#B8C49A] hover:bg-[#FAFBF6] hover:shadow-sm sm:p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#F0F2E6] px-2.5 py-1 text-xs font-bold text-[#59652C]">
                          #{index + 1}
                        </span>

                        <h4 className="font-bold text-slate-900">
                          {item.mailboxName || "Hòm thư góp ý"}
                        </h4>
                      </div>

                      <div className="mt-3 rounded-lg border-l-4 border-[#8A9A52] bg-[#F7F8F1] px-4 py-3">
                        <p className="whitespace-pre-wrap break-words text-sm font-medium leading-6 text-slate-800">
                          {item.content}
                        </p>
                      </div>

                      <p className="mt-3 text-xs text-slate-500">
                        <span className="font-semibold">Mã góp ý:</span>{" "}
                        <span className="font-mono">{item.feedbackId}</span>
                        <span className="mx-2 text-slate-300">|</span>
                        <span>{formatDate(item.createdAt)}</span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                      <span
                        className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusClass(item.status)}`}
                      >
                        {statusLabels[item.status] || item.status}
                      </span>

                      <Link
                        href={`/quan-tri/chi-tiet/${encodeURIComponent(item.feedbackId)}`}
                        className="inline-flex items-center justify-center rounded-lg border border-[#DCE4C8] bg-white px-3 py-2 text-xs font-bold text-[#4B5320] transition hover:bg-[#F0F2E6]"
                      >
                        Xem chi tiết →
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )
        )}
      </section>

      {/* Lối tắt quản trị */}
      <section className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/quan-tri/danh-sach"
          className="group rounded-2xl border border-[#DCE4C8] bg-gradient-to-br from-[#F0F2E6] to-white p-5 shadow-sm transition hover:-translate-y-1 hover:border-[#AAB785] hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-light text-xl text-primary">
              ☷
            </span>
            <span className="text-lg font-bold text-primary transition group-hover:translate-x-1">
              →
            </span>
          </div>

          <h3 className="mt-4 font-bold text-slate-900">
            Quản lý góp ý
          </h3>

          <p className="mt-2 text-sm leading-6 text-slate-600">
            Xem danh sách, tìm kiếm và xử lý các ý kiến đóng góp.
          </p>
        </Link>

        <Link
          href="/quan-tri/hom-thu"
          className="group rounded-2xl border border-[#DCE4C8] bg-gradient-to-br from-[#F0F2E6] to-white p-5 shadow-sm transition hover:-translate-y-1 hover:border-[#AAB785] hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E2E8CE] text-xl text-[#4B5320]">
              ▣
            </span>
            <span className="text-lg font-bold text-[#4B5320] transition group-hover:translate-x-1">
              →
            </span>
          </div>

          <h3 className="mt-4 font-bold text-slate-900">
            Quản lý hòm thư QR
          </h3>

          <p className="mt-2 text-sm leading-6 text-slate-600">
            Theo dõi các địa điểm và hòm thư tiếp nhận góp ý.
          </p>
        </Link>
      </section>
    </div>
  );
}
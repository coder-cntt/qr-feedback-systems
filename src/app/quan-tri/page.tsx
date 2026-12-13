import Link from "next/link";
import { connection } from "next/server";
import { callAppsScript } from "@/lib/app-script";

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
      color: "text-slate-900",
    },
    {
      label: "Mới tiếp nhận",
      value: stats?.NEW ?? 0,
      description: "Đang chờ xử lý",
      color: "text-amber-600",
    },
    {
      label: "Đang xử lý",
      value: stats?.IN_PROGRESS ?? 0,
      description: "Đang được giải quyết",
      color: "text-blue-600",
    },
    {
      label: "Đã giải quyết",
      value: stats?.RESOLVED ?? 0,
      description: "Đã hoàn tất xử lý",
      color: "text-green-600",
    },
    {
      label: "Đã từ chối",
      value: stats?.REJECTED ?? 0,
      description: "Không được chấp nhận",
      color: "text-red-600",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Tiêu đề Dashboard */}
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Tổng quan hệ thống
        </h2>
        <p className="mt-1 text-sm text-slate-500">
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
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-sm font-medium text-slate-500">
              {card.label}
            </p>

            <p className={`mt-3 text-3xl font-bold ${card.color}`}>
              {card.value.toLocaleString("vi-VN")}
            </p>

            <p className="mt-2 text-xs text-slate-400">
              {card.description}
            </p>
          </div>
        ))}
      </section>

      {/* Góp ý gần đây */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">
              Góp ý mới nhất
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Những ý kiến vừa được gửi đến hệ thống.
            </p>
          </div>

          <Link
            href="/quan-tri/danh-sach"
            className="text-sm font-semibold text-primary hover:underline"
          >
            Xem tất cả góp ý →
          </Link>
        </div>

        {!error && (data?.items?.length ?? 0) === 0 ? (
          <div className="mt-5 rounded-lg bg-slate-50 p-8 text-center text-sm text-slate-500">
            Chưa có dữ liệu góp ý.
          </div>
        ) : (
          !error && (
            <div className="mt-5 divide-y divide-slate-100">
              {(data?.items ?? []).map((item) => (
                <div
                  key={item.feedbackId}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800">
                      {item.mailboxName || "Hòm thư góp ý"}
                    </p>

                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                      {item.content}
                    </p>

                    <p className="mt-2 text-xs text-slate-400">
                      Mã: {item.feedbackId}
                      {" · "}
                      {formatDate(item.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${statusClass(item.status)}`}
                    >
                      {statusLabels[item.status] || item.status}
                    </span>

                    <Link
                      href={`/quan-tri/chi-tiet/${encodeURIComponent(item.feedbackId)}`}
                      className="text-sm font-semibold text-primary hover:underline"
                    >
                      Chi tiết
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </section>

      {/* Lối tắt quản trị */}
      <section className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/quan-tri/danh-sach"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-primary hover:bg-primary-light/30"
        >
          <h3 className="font-semibold text-slate-900">
            Quản lý góp ý
          </h3>
          <p className="mt-2 text-sm text-slate-500">
            Xem danh sách, tìm kiếm và xử lý các ý kiến đóng góp.
          </p>
        </Link>

        <Link
          href="/quan-tri/hom-thu"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-primary hover:bg-primary-light/30"
        >
          <h3 className="font-semibold text-slate-900">
            Quản lý hòm thư QR
          </h3>
          <p className="mt-2 text-sm text-slate-500">
            Theo dõi các địa điểm và hòm thư tiếp nhận góp ý.
          </p>
        </Link>
      </section>
    </div>
  );
}
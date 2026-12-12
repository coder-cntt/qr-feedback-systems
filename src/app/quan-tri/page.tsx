export const instant = false;
const statistics = [
  { label: "Tổng số ý kiến", value: "0" },
  { label: "Chờ tiếp nhận", value: "0" },
  { label: "Đang xử lý", value: "0" },
  { label: "Đã giải quyết", value: "0" },
];

export default function AdminDashboardPage() {
  return (
    <div>
      <h2 className="text-xl font-bold text-slate-900">
        Tổng quan hệ thống
      </h2>

      <p className="mt-2 text-sm text-slate-500">
        Đây là dữ liệu minh họa trong giai đoạn khởi tạo.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statistics.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white p-6"
          >
            <p className="text-sm text-slate-500">
              {item.label}
            </p>
            <p className="mt-3 text-3xl font-bold text-primary-dark">
              {item.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

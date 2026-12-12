export const instant = false;
export default function FeedbackListPage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-bold text-slate-900">
        Danh sách ý kiến
      </h2>

      <p className="mt-3 text-slate-600">
        Danh sách các ý kiến được gửi đến hệ thống sẽ hiển thị tại đây.
      </p>

      <div className="mt-6 rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
        Chưa có dữ liệu góp ý.
      </div>
    </div>
  );
}

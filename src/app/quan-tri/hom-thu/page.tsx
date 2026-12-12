export const instant = false;
export default function MailboxManagementPage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-bold text-slate-900">
        Quản lý hòm thư QR
      </h2>

      <p className="mt-3 leading-7 text-slate-600">
        Quản lý danh sách địa điểm, mã hòm thư và trạng thái hoạt động
        của từng mã QR.
      </p>

      <div className="mt-6 rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
        Chưa có hòm thư nào được cấu hình.
      </div>
    </div>
  );
}

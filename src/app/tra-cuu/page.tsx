
export default function LookupPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-20">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-bold text-slate-900">
          Tra cứu ý kiến
        </h1>

        <p className="mt-3 leading-7 text-slate-600">
          Nhập mã tra cứu được cấp sau khi gửi ý kiến để theo dõi
          trạng thái xử lý và phản hồi.
        </p>

        <div className="mt-8">
          <label className="mb-2 block text-sm font-medium">
            Mã tra cứu
          </label>

          <input
            type="text"
            placeholder="Nhập mã tra cứu của bạn"
            className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-teal-600"
          />
        </div>

        <button
          type="button"
          disabled
          className="mt-5 w-full cursor-not-allowed rounded-lg bg-slate-300 px-6 py-3 font-semibold text-slate-600"
        >
          Chức năng tra cứu đang được xây dựng
        </button>
      </div>
    </div>
  );
}

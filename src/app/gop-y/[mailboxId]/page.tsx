
type FeedbackPageProps = {
  params: Promise<{
    mailboxId: string;
  }>;
};

export default async function FeedbackPage({
  params,
}: FeedbackPageProps) {
  const { mailboxId } = await params;

  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wider text-teal-700">
          Gửi ý kiến đóng góp
        </p>

        <h1 className="mt-3 text-3xl font-bold text-slate-900">
          Chúng tôi muốn lắng nghe bạn
        </h1>

        <p className="mt-3 text-slate-600">
          Ý kiến của bạn sẽ giúp chúng tôi cải thiện chất lượng phục vụ.
        </p>

        <div className="mt-8 rounded-lg bg-slate-50 p-4">
          <span className="text-sm text-slate-500">
            Mã hòm thư:
          </span>
          <p className="mt-1 font-bold text-teal-800">
            {mailboxId}
          </p>
        </div>

        <div className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Tiêu đề
            </label>
            <input
              type="text"
              placeholder="Nhập tiêu đề ý kiến"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Nội dung góp ý
            </label>
            <textarea
              rows={6}
              placeholder="Nhập nội dung góp ý của bạn..."
              className="w-full resize-y rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-teal-600"
            />
          </div>

          <p className="text-sm text-slate-500">
            Bạn có thể gửi ý kiến ẩn danh. Chức năng gửi sẽ được
            triển khai ở giai đoạn Backend.
          </p>

          <button
            type="button"
            disabled
            className="w-full cursor-not-allowed rounded-lg bg-slate-300 px-6 py-3 font-semibold text-slate-600"
          >
            Chưa kích hoạt chức năng gửi
          </button>
        </div>
      </div>
    </div>
  );
}

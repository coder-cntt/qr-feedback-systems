// Cho phép route xử lý dữ liệu runtime
import FeedbackForm from "./feedback-form";

type FeedbackPageProps = {
  params: Promise<{
    mailboxId: string;
  }>;
};

// Giữ cấu hình hiện tại của dự án.
export const instant = false;

export default async function FeedbackPage({
  params,
}: FeedbackPageProps) {
  const { mailboxId } = await params;

  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">
          Gửi ý kiến đóng góp
        </p>

        <h1 className="mt-3 text-3xl font-bold text-slate-900">
          Chúng tôi muốn lắng nghe bạn
        </h1>

        <p className="mt-3 text-slate-600">
          Ý kiến của bạn sẽ giúp chúng tôi cải thiện
          chất lượng phục vụ.
        </p>

        <div className="mt-8 rounded-lg bg-slate-50 p-4">
          <span className="text-sm text-slate-500">
            Mã hòm thư:
          </span>

          <p className="mt-1 font-bold text-primary-dark">
            {mailboxId}
          </p>
        </div>

        <FeedbackForm mailboxId={mailboxId} />
      </div>
    </div>
  );
}
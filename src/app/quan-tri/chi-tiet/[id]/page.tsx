
type FeedbackDetailPageProps = {
  params: Promise<{
    id: string;
  }>;
};
export const instant = false;
export default async function FeedbackDetailPage({
  params,
}: FeedbackDetailPageProps) {
  const { id } = await params;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-bold text-slate-900">
        Chi tiết ý kiến
      </h2>

      <div className="mt-5">
        <p className="text-sm text-slate-500">
          Mã ý kiến
        </p>
        <p className="mt-1 font-semibold text-primary-dark">
          {id}
        </p>
      </div>

      <p className="mt-6 text-sm text-slate-500">
        Thông tin chi tiết sẽ được kết nối với dữ liệu ở giai đoạn sau.
      </p>
    </div>
  );
}

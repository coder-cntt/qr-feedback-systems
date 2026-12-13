
import { connection } from "next/server";
import { callAppsScript } from "@/lib/app-script";
import FeedbackForm from "./feedback-form";

type FeedbackPageProps = {
  params: Promise<{
    mailboxId: string;
  }>;
};

type Mailbox = {
  mailboxId: string;
  name: string;
  description: string;
  location: string;
};

export const instant = false;

export default async function FeedbackPage({
  params,
}: FeedbackPageProps) {
  await connection();

  const { mailboxId } = await params;

  let mailbox: Mailbox | undefined;

  try {
    const mailboxes = await callAppsScript<Mailbox[]>(
      "listActiveMailboxes"
    );

    mailbox = mailboxes.find(
      (item) => item.mailboxId === mailboxId
    );
  } catch (error) {
    console.error("Load mailbox failed:", error);
  }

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

        {!mailbox ? (
          <div className="mt-8 rounded-lg border border-red-200 bg-red-50 p-5">
            <h2 className="font-semibold text-red-700">
              Hòm thư không khả dụng
            </h2>

            <p className="mt-2 text-sm text-red-600">
              Hòm thư không tồn tại, đã ngừng hoạt động
              hoặc hệ thống chưa thể tải thông tin.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-8 space-y-4 rounded-xl bg-slate-50 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tên hòm thư
                </p>

                <p className="mt-1 text-lg font-bold text-slate-900">
                  {mailbox.name}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Địa điểm
                </p>

                <p className="mt-1 font-semibold text-primary-dark">
                  {mailbox.location}
                </p>
              </div>

              {mailbox.description && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Mô tả
                  </p>

                  <p className="mt-1 text-sm text-slate-700">
                    {mailbox.description}
                  </p>
                </div>
              )}

              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs text-slate-500">
                  Mã hòm thư
                </p>

                <p className="mt-1 font-mono font-bold text-primary-dark">
                  {mailbox.mailboxId}
                </p>
              </div>
            </div>

            <FeedbackForm mailboxId={mailbox.mailboxId} />
          </>
        )}
      </div>
    </div>
  );
}

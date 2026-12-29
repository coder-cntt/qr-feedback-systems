
import { connection } from "next/server";
import { callAppsScript } from "@/lib/app-script";
import FeedbackForm from "./feedback-form";
import { formatMailboxName } from "@/lib/mailbox-name";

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
    <div className="public-page">
      <div className="public-panel p-4 sm:p-8">
        <p className="hidden text-sm font-semibold uppercase tracking-wider text-primary sm:block">
          Gửi ý kiến đóng góp
        </p>

        <h1 className="text-xl font-extrabold sm:mt-3 tracking-tight text-[#35451A] sm:text-3xl">
          Chúng tôi muốn lắng nghe bạn
        </h1>

        <p className="mt-3 hidden text-slate-600 sm:block">
          Ý kiến của bạn sẽ giúp chúng tôi cải thiện
          chất lượng phục vụ.
        </p>

        {!mailbox ? (
          <div className="mt-8 space-y-4 rounded-2xl border border-[#DCE4C8] bg-[#F5F7EF] p-5">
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
            <div className="mt-3 min-w-0 rounded-xl bg-slate-50 px-3 py-2 sm:mt-6 sm:px-4 sm:py-3">
              <p className="break-words text-base font-bold text-[#35451A]">
                {formatMailboxName(mailbox.name)}
              </p>

              {mailbox.location && (
                <p className="break-words text-sm text-[#64752F]">
                  {mailbox.location}
                </p>
              )}

              {mailbox.description && (
                <p className="mt-1 break-words text-sm text-slate-600">
                  {mailbox.description}
                </p>
              )}
            </div>

            <FeedbackForm mailboxId={mailbox.mailboxId} />
          </>
        )}
      </div>
    </div>
  );
}

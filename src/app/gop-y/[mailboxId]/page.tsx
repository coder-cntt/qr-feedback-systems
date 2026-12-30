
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
  status: string;
};

type MailboxResult = {
  success: boolean;
  errorCode?: string;
  mailbox?: Mailbox;
};

export const instant = false;

export default async function FeedbackPage({
  params,
}: FeedbackPageProps) {
  await connection();

  const { mailboxId } = await params;

  let mailbox: Mailbox | undefined;
  let errorTitle = "Không thể tải hòm thư";
  let errorMessage =
    "Hệ thống đang gặp sự cố. Vui lòng tải lại trang sau ít phút.";

  try {
    const result = await callAppsScript<MailboxResult>(
      "getMailboxById",
      { mailboxId }
    );

    if (result.success && result.mailbox) {
      if (result.mailbox.status === "ACTIVE") {
        mailbox = result.mailbox;
      } else {
        errorTitle = "Hòm thư đã ngừng tiếp nhận góp ý";
        errorMessage =
          "Hòm thư này hiện không hoạt động. Vui lòng chọn hòm thư khác.";
      }
    } else if (result.errorCode === "NOT_FOUND") {
      errorTitle = "Hòm thư không tồn tại";
      errorMessage =
        "Đường dẫn hoặc mã QR không đúng. Vui lòng quét lại mã QR.";
    }
  } catch (error) {
    console.error("Load mailbox failed:", error);
  }

  return (
    <div className="public-page">
      <div className="public-panel p-4 sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">
          Gửi ý kiến đóng góp
        </p>

        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#35451A] sm:text-3xl">
          Chúng tôi muốn lắng nghe bạn
        </h1>

        <p className="mt-3 text-slate-600">
          Ý kiến của bạn sẽ giúp chúng tôi cải thiện
          chất lượng phục vụ.
        </p>

        {!mailbox ? (
          <div className="mt-8 space-y-4 rounded-2xl border border-[#DCE4C8] bg-[#F5F7EF] p-5">
            <h2 className="font-semibold text-red-700">
              {errorTitle}
            </h2>

            <p className="mt-2 text-sm text-red-600">
              {errorMessage}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-8 min-w-0 space-y-4 rounded-xl bg-slate-50 p-4 sm:p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tên hòm thư
                </p>

                <p className="mt-1 break-words text-lg font-bold text-[#35451A]">
                  {mailbox.name}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Địa điểm
                </p>

                <p className="mt-1 break-words font-semibold text-[#64752F]">
                  {mailbox.location}
                </p>
              </div>

              {mailbox.description && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Mô tả
                  </p>

                  <p className="mt-1 break-words text-sm leading-6 text-slate-700">
                    {mailbox.description}
                  </p>
                </div>
              )}

              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs text-slate-500">
                  Mã hòm thư
                </p>

                <p className="mt-1 break-all font-mono font-bold text-primary-dark">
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

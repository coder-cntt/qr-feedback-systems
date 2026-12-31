
import { connection } from "next/server";
import { callBackend } from "@/lib/backend";
import FeedbackForm from "./feedback-form";
import { formatMailboxName } from "@/lib/mailbox-name";
import { getCachedMailboxes } from "@/lib/public-data";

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
  unitName?: string;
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
    // Hòm thư đang hoạt động lấy từ cache; chỉ hỏi cơ sở dữ liệu khi
    // không thấy, để biết là đã ngừng hay không tồn tại.
    const active = (await getCachedMailboxes()).find(
      (item) => item.mailboxId === mailboxId
    );
    const result: MailboxResult = active
      ? { success: true, mailbox: { ...active, status: "ACTIVE" } }
      : await callBackend<MailboxResult>("getMailboxById", { mailboxId });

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
    <div className="mx-auto w-full max-w-6xl px-3 py-5 sm:px-5 sm:py-10">
      <div className="grid items-start gap-3 sm:gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* Giới thiệu và thông tin hòm thư: cột trái trên máy tính */}
        <div className="rounded-2xl border border-[#DCE4C8] bg-white p-4 shadow-sm sm:p-6 lg:sticky lg:top-24 lg:border-transparent lg:bg-[#2F3A14] lg:p-8">
          <p className="hidden text-sm font-semibold uppercase tracking-wider text-primary sm:block lg:text-lime-200">
            Gửi ý kiến đóng góp
          </p>

          <h1 className="text-xl font-extrabold tracking-tight text-[#35451A] sm:mt-3 sm:text-3xl lg:text-white">
            Chúng tôi muốn lắng nghe bạn
          </h1>

          <p className="mt-3 hidden text-slate-600 sm:block lg:text-white/80">
            Ý kiến của bạn sẽ giúp chúng tôi cải thiện chất lượng phục vụ.
          </p>

          {mailbox && (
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

              {mailbox.unitName && (
                <p className="mt-2 break-words text-sm text-[#35451A]">
                  Đơn vị tiếp nhận: <strong>{mailbox.unitName}</strong>
                </p>
              )}
            </div>
          )}

          <ol className="mt-8 hidden space-y-3 text-sm text-white/85 lg:block">
            {[
              "Nhập nội dung góp ý",
              "Lưu lại mã tra cứu sau khi gửi",
              "Dùng mã để xem trạng thái và phản hồi tại trang Tra cứu",
            ].map((step, index) => (
              <li key={step} className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 font-bold text-lime-200">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        {/* Biểu mẫu */}
        <div className="public-panel p-4 sm:p-6 lg:p-8">
          {!mailbox ? (
            <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-5">
              <h2 className="font-semibold text-red-700">
                {errorTitle}
              </h2>

              <p className="text-sm text-red-700">
                {errorMessage}
              </p>
            </div>
          ) : (
            <FeedbackForm mailboxId={mailbox.mailboxId} />
          )}
        </div>
      </div>
    </div>
  );
}

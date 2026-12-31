import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import PublicFeedbackSection from "@/components/public-feedback-section";
import { getCachedMailboxes, getPublicFeedback } from "@/lib/public-data";
import { COLUMN_SIZE, publicFeedbackUrl } from "@/lib/public-feedback-url";

/** Kèm sẵn ba cột đầu trong trang, thường lấy từ cache của máy chủ. */
async function PublicFeedback() {
  await connection();

  let content: React.ComponentProps<typeof PublicFeedbackSection>;

  try {
    const mailboxes = await getCachedMailboxes();
    const requests = [
      { mailboxId: "", pageSize: 1 },
      ...mailboxes
        .slice(0, 3)
        .map(({ mailboxId }) => ({ mailboxId, pageSize: COLUMN_SIZE })),
    ];
    const entries = await Promise.all(
      requests.map(async ({ mailboxId, pageSize }) => [
        publicFeedbackUrl(mailboxId, "", 1, pageSize),
        await getPublicFeedback({ mailboxId, keyword: "", page: 1, pageSize }),
      ])
    );

    content = { mailboxes, initialData: Object.fromEntries(entries) };
  } catch (error) {
    console.error("Load public feedback failed:", error);

    content = {
      mailboxes: [],
      error: "Không thể tải danh sách hòm thư. Vui lòng thử lại sau.",
    };
  }

  return <PublicFeedbackSection {...content} />;
}

export default function HomePage() {
  return (
    <div>
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-[#26320f] via-[#35451a] to-[#4b5b27] text-white">
        {/* Hiệu ứng nền */}
        <div className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 left-1/3 h-80 w-80 rounded-full bg-lime-300/10 blur-3xl" />

        <div className="relative mx-auto grid w-full max-w-7xl min-w-0 grid-cols-1 items-center gap-4 px-4 py-6 sm:gap-12 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16 lg:px-8 lg:py-24">
          {/* Nội dung giới thiệu */}
          <div className="min-w-0">
            <div className="mb-6 hidden items-center sm:inline-flex gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-lime-100">
              <span className="h-2 w-2 rounded-full bg-lime-300" />
              Hệ thống tiếp nhận ý kiến đóng góp
            </div>

            <h1 className="max-w-[680px] text-2xl font-extrabold leading-[1.25] tracking-tight text-white [text-wrap:balance] sm:text-4xl lg:text-[2.65rem] xl:text-[2.9rem]">
              <span className="block">
                Lắng nghe ý kiến của bạn,
              </span>
              <span className="mt-1 block font-extrabold sm:mt-2 text-[#D9F99D]">
                cùng nhau cải thiện mỗi ngày.
              </span>
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-6 text-white/80 sm:mt-6 sm:text-lg sm:leading-8">
              <span className="hidden sm:inline">
                Hệ thống tiếp nhận ý kiến đóng góp thông qua mã QR.{" "}
              </span>
              Bạn có thể gửi ý kiến ẩn danh, theo dõi quá trình xử lý
              và xem kết quả phản hồi một cách minh bạch.
            </p>

            <div className="mt-4 flex flex-wrap gap-3 sm:mt-9">
              <Link
                href="/tra-cuu"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D9E6B8] sm:min-h-12 bg-[#D9E6B8] px-7 py-3 font-sans text-sm font-bold !text-[#26320F] shadow-md shadow-black/10 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C5D99A] hover:bg-[#C5D99A] hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9E6B8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#35451a]"
              >
                <span className="!text-[#26320F]">Tra cứu ý kiến</span>
                <span aria-hidden="true" className="!text-[#26320F]">→</span>
              </Link>
            </div>

            <div className="mt-8 hidden flex-wrap gap-x-6 gap-y-3 text-sm text-white/70 sm:flex">
              <span className="flex items-center gap-2">
                <span className="text-lime-300">✓</span>
                Gửi góp ý ẩn danh
              </span>
              <span className="flex items-center gap-2">
                <span className="text-lime-300">✓</span>
                Theo dõi kết quả xử lý
              </span>
            </div>
          </div>

          {/* Ba bước dạng rút gọn cho điện thoại */}
          <ol className="grid grid-cols-3 gap-2 sm:hidden">
            {["Gửi góp ý", "Theo dõi xử lý", "Công khai kết quả"].map(
              (step, index) => (
                <li
                  key={step}
                  className="rounded-xl bg-white/10 px-1 py-2 text-center text-xs font-semibold leading-4"
                >
                  <span className="block text-lime-200">0{index + 1}</span>
                  {step}
                </li>
              )
            )}
          </ol>

          {/* Bảng giới thiệu chức năng */}
          <div className="relative mx-auto hidden w-full sm:block max-w-[440px] lg:ml-auto lg:mr-0 min-w-0">
            <div className="absolute -inset-4 rounded-[2rem] bg-white/5 blur-xl" />

            <div className="relative min-w-0 rounded-3xl border border-white/15 bg-white/[0.09] p-4 shadow-2xl backdrop-blur-md sm:p-6">
              <div className="flex items-center justify-between border-b border-white/15 pb-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-lime-200">
                    Hệ thống tiếp nhận ý kiến đóng góp
                  </p>
                  <h2 className="mt-2 text-base font-bold leading-snug text-white [text-wrap:balance] sm:text-lg">
                    Ý kiến của bạn luôn được lắng nghe
                  </h2>
                </div>

                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime-200 text-xl font-extrabold text-[#35451a]">
                  QR
                </div>
              </div>

              <div className="space-y-4 pt-5">
                <div className="flex items-start gap-3 rounded-2xl bg-white/10 p-3.5 sm:p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-200/15 text-xl text-lime-200">
                    01
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-white">
                      Gửi ý kiến đóng góp
                    </h3>
                    <p className="mt-1 text-[13px] leading-5 text-white/70">
                      Quét mã QR tại hòm thư để gửi phản ánh, kiến nghị hoặc đề xuất cải thiện một cách thuận tiện.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-2xl bg-white/10 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-200/15 text-xl text-lime-200">
                    02
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-white">
                      Theo dõi quá trình xử lý
                    </h3>
                    <p className="mt-1 text-[13px] leading-5 text-white/70">
                      Sử dụng mã tra cứu riêng để theo dõi quá trình tiếp nhận và xử lý ý kiến.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-2xl bg-white/10 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-200/15 text-xl text-lime-200">
                    03
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-white">
                      Công khai và minh bạch
                    </h3>
                    <p className="mt-1 text-[13px] leading-5 text-white/70">
                      Theo dõi các ý kiến đã được giải quyết và phản hồi.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-lime-200/20 bg-lime-200/10 px-4 py-3 text-center text-sm font-medium text-lime-100">
                Lắng nghe hôm nay – Cải thiện ngày mai
              </div>
            </div>
          </div>
        </div>
      </section>
      
      {/* Danh sách góp ý công khai */}
      <Suspense
        fallback={<PublicFeedbackSection mailboxes={[]} mailboxesLoading />}
      >
        <PublicFeedback />
      </Suspense>

      {/* TRA CỨU */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-12 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              Ý kiến của bạn rất quan trọng
            </h2>
            <p className="mt-2 text-slate-600">
              Hãy quét mã QR tại địa điểm tương ứng để gửi góp ý.
            </p>
          </div>

          <Link
            href="/tra-cuu"
            className="rounded-lg bg-primary px-6 py-3 font-semibold text-white hover:bg-primary-dark"
          >
            Tra cứu mã
          </Link>
        </div>
      </section>
    </div>
  );
}

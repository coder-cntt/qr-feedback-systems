"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PublicFeedbackSection from "@/components/public-feedback-section";

const features = [
  {
    number: "01",
    title: "Gửi ý kiến đóng góp",
    description:
      "Gửi phản ánh, kiến nghị hoặc đề xuất cải thiện một cách thuận tiện.",
  },
  {
    number: "02",
    title: "Tra cứu kết quả",
    description:
      "Sử dụng mã tra cứu để theo dõi quá trình tiếp nhận và xử lý ý kiến.",
  },
  {
    number: "03",
    title: "Theo dõi công khai",
    description:
      "Xem các ý kiến đã được giải quyết và phản hồi được công bố.",
  },
];

type Mailbox = {
  mailboxId: string;
  name: string;
  description: string;
  location: string;
};

export default function HomePage() {
  const [mailboxes, setMailboxes] = useState<Mailbox[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadMailboxes() {
      try {
        const response = await fetch("/api/mailboxes");

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Không thể tải danh sách hộp thư."
          );
        }

        setMailboxes(result.mailboxes ?? []);
      } catch (err) {
        console.error("Load mailboxes failed:", err);

        setError("Không thể tải danh sách hộp thư. Vui lòng thử lại.");
      } finally {
        setLoading(false);
      }
    }

    loadMailboxes();
  }, []);

  return (
    <div>
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-[#26320f] via-[#35451a] to-[#4b5b27] text-white">
        {/* Hiệu ứng nền */}
        <div className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 left-1/3 h-80 w-80 rounded-full bg-lime-300/10 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:px-8 lg:py-24">
          {/* Nội dung giới thiệu */}
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-lime-100">
              <span className="h-2 w-2 rounded-full bg-lime-300" />
              QR Feedback System
            </div>

            <h1 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-[3.5rem]">
              Lắng nghe ý kiến của bạn,
              <span className="mt-1 block text-lime-200">
                cùng nhau cải thiện mỗi ngày.
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-8 text-white/80 sm:text-lg">
              Hệ thống tiếp nhận ý kiến đóng góp thông qua mã QR.
              Bạn có thể gửi ý kiến ẩn danh, theo dõi quá trình xử lý
              và xem kết quả phản hồi một cách minh bạch.
            </p>

            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                href="/tra-cuu"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-[#35451a] shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:bg-lime-100 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-[#35451a]"
              >
                Tra cứu ý kiến
                <span aria-hidden="true">→</span>
              </Link>

              <Link
                href="/dang-nhap"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/40 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white"
              >
                Khu vực quản trị
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white/70">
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

          {/* Bảng giới thiệu chức năng */}
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div className="absolute -inset-4 rounded-[2rem] bg-white/5 blur-xl" />

            <div className="relative rounded-3xl border border-white/15 bg-white/[0.09] p-5 shadow-2xl backdrop-blur-md sm:p-7">
              <div className="flex items-center justify-between border-b border-white/15 pb-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-lime-200">
                    Hệ thống QR Feedback
                  </p>
                  <h2 className="mt-2 text-xl font-bold text-white">
                    Ý kiến của bạn luôn được lắng nghe
                  </h2>
                </div>

                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime-200 text-xl font-extrabold text-[#35451a]">
                  QR
                </div>
              </div>

              <div className="space-y-4 pt-5">
                <div className="flex items-start gap-4 rounded-2xl bg-white/10 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-200/15 text-xl text-lime-200">
                    01
                  </div>
                  <div>
                    <h3 className="font-bold text-white">
                      Gửi ý kiến đóng góp
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-white/65">
                      Quét mã QR tại hòm thư để gửi phản ánh và đề xuất.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-2xl bg-white/10 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-200/15 text-xl text-lime-200">
                    02
                  </div>
                  <div>
                    <h3 className="font-bold text-white">
                      Theo dõi quá trình xử lý
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-white/65">
                      Sử dụng mã tra cứu riêng để kiểm tra trạng thái góp ý.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-2xl bg-white/10 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime-200/15 text-xl text-lime-200">
                    03
                  </div>
                  <div>
                    <h3 className="font-bold text-white">
                      Công khai và minh bạch
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-white/65">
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
      <PublicFeedbackSection mailboxes={mailboxes} />
      
      {/* CÁCH THỨC HOẠT ĐỘNG */}
      <section className="mx-auto max-w-7xl px-5 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold text-slate-900">
            Cách thức hoạt động
          </h2>
          <p className="mt-3 text-slate-600">
            Ba bước đơn giản để gửi và theo dõi ý kiến đóng góp.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {features.map((feature) => (
            <article
              key={feature.number}
              className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
            >
              <p className="text-sm font-bold text-primary">
                {feature.number}
              </p>

              <h3 className="mt-4 text-xl font-bold text-slate-900">
                {feature.title}
              </h3>

              <p className="mt-3 leading-7 text-slate-600">
                {feature.description}
              </p>
            </article>
          ))}
        </div>
      </section>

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

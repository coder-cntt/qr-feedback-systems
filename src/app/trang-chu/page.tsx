"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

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
      <section className="bg-gradient-to-br from-teal-800 to-teal-600 text-white">
        <div className="mx-auto max-w-7xl px-5 py-24">
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-teal-100">
            QR Feedback System
          </p>

          <h1 className="max-w-3xl text-4xl font-bold leading-tight md:text-5xl">
            Lắng nghe ý kiến của bạn,
            <br />
            cùng nhau cải thiện mỗi ngày.
          </h1>

          <p className="mt-6 max-w-2xl leading-7 text-teal-50">
            Hệ thống tiếp nhận ý kiến đóng góp thông qua mã QR.
            Bạn có thể gửi ý kiến ẩn danh và theo dõi kết quả xử lý
            bằng mã tra cứu riêng.
          </p>

          <div className="mt-9 flex flex-wrap gap-4">
            <Link
              href="/tra-cuu"
              className="rounded-lg bg-white px-6 py-3 font-semibold text-teal-800 transition hover:bg-teal-50"
            >
              Tra cứu ý kiến
            </Link>

            <Link
              href="/dang-nhap"
              className="rounded-lg border border-white/70 px-6 py-3 font-semibold text-white transition hover:bg-white/10"
            >
              Khu vực quản trị
            </Link>
          </div>
        </div>
      </section>

      {/* DANH SÁCH HỘP THƯ GÓP Ý */}
      <section className="mx-auto max-w-7xl px-5 py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-widest text-teal-700">
            Gửi góp ý
          </p>

          <h2 className="mt-2 text-3xl font-bold text-slate-900">
            Chọn hộp thư góp ý
          </h2>

          <p className="mt-3 text-slate-600">
            Chọn địa điểm tương ứng để gửi ý kiến đóng góp của bạn.
          </p>
        </div>

        {loading && (
          <div className="mt-8 rounded-xl border border-slate-200 p-8 text-center text-slate-500">
            Đang tải danh sách hộp thư...
          </div>
        )}

        {!loading && error && (
          <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">
            {error}
            <button
              onClick={() => window.location.reload()}
              className="ml-2 font-semibold underline"
            >
              Thử lại
            </button>
          </div>
        )}

        {!loading && !error && mailboxes.length === 0 && (
          <div className="mt-8 rounded-xl border border-slate-200 p-8 text-center text-slate-500">
            Hiện chưa có hộp thư góp ý nào đang hoạt động.
          </div>
        )}

        {!loading && !error && mailboxes.length > 0 && (
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {mailboxes.map((mailbox) => (
              <article
                key={mailbox.mailboxId}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="25"
                    height="25"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15a4 4 0 0 1-4 4H7l-4 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
                  </svg>
                </div>

                <h3 className="mt-5 text-xl font-bold text-slate-900">
                  {mailbox.name}
                </h3>

                <p className="mt-3 flex-1 leading-7 text-slate-600">
                  {mailbox.description}
                </p>

                <p className="mt-4 text-sm text-slate-500">
                  Địa điểm: {mailbox.location || "Chưa cập nhật"}
                </p>

                <Link
                  href={`/gop-y/${encodeURIComponent(mailbox.mailboxId)}`}
                  className="mt-6 inline-flex items-center justify-center rounded-lg bg-teal-700 px-5 py-3 font-semibold text-white transition hover:bg-teal-800"
                >
                  Gửi góp ý
                  <span className="ml-2">→</span>
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>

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
              <p className="text-sm font-bold text-teal-700">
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
            className="rounded-lg bg-teal-700 px-6 py-3 font-semibold text-white hover:bg-teal-800"
          >
            Tra cứu mã
          </Link>
        </div>
      </section>
    </div>
  );
}

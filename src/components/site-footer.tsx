import Image from "next/image";
import { cacheLife } from "next/cache";

// Lấy năm trong cache để tương thích với cacheComponents, làm mới mỗi ngày.
async function CurrentYear() {
  "use cache";
  cacheLife("days");

  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
}

export default function SiteFooter() {
  return (
    <footer className="mt-auto bg-[#26320F] text-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white">
            <Image
              src="/branding/logo-su-doan-330.png"
              alt="Biểu trưng Sư đoàn 330"
              fill
              sizes="44px"
              className="object-contain p-1"
            />
          </div>

          <div className="min-w-0">
            <p className="font-extrabold tracking-wide">SƯ ĐOÀN 330</p>
            <p className="text-xs text-lime-100/80">
              © <CurrentYear /> · Công khai - Minh bạch
            </p>
          </div>
        </div>

        <dl className="space-y-1 text-sm sm:text-right">
          <div>
            <dt className="inline text-slate-300">Đơn vị vận hành: </dt>
            <dd className="inline font-semibold">Tổ CNTT - Phòng Tham mưu</dd>
          </div>
          <div>
            <dt className="inline text-slate-300">Hỗ trợ kỹ thuật: </dt>
            <dd className="inline font-semibold">Tổ CNTT</dd>
          </div>
        </dl>
      </div>

      <div className="h-1 w-full bg-gradient-to-r from-[#4B5320] via-[#C9A227] to-[#4B5320]" />
    </footer>
  );
}

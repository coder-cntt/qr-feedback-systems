import Image from "next/image";
import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[#56652F] bg-[#26320F] text-white">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-6 sm:py-12 lg:px-8">

        {/* Nhận diện đơn vị và ứng dụng */}
        <div className="grid gap-10 border-b border-white/15 pb-9 md:grid-cols-[1.2fr_1fr]">

          <div>
            <div className="flex min-w-0 items-center gap-4">
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-white p-1">
                <Image
                  src="/branding/logo-su-doan-330.png"
                  alt="Biểu trưng Sư đoàn 330"
                  fill
                  sizes="64px"
                  className="object-contain p-1"
                />
              </div>

              <div className="min-w-0">
                <h2 className="break-words text-lg font-extrabold tracking-wide text-white sm:text-xl">
                  SƯ ĐOÀN 330
                </h2>
                <p className="mt-1 break-words text-sm text-lime-100/80">
                  Hệ thống tiếp nhận ý kiến đóng góp
                </p>
              </div>
            </div>

            <div className="mt-6">
              <h3 className="text-xl font-extrabold uppercase tracking-wide text-lime-200 sm:text-2xl">
                Công khai - Minh bạch
              </h3>

              <p className="mt-3 max-w-lg text-sm leading-7 text-slate-300">
                Lắng nghe ý kiến đóng góp, tiếp nhận phản ánh
                và theo dõi quá trình xử lý. Mỗi ý kiến là một
                đóng góp thiết thực nhằm nâng cao chất lượng
                hoạt động và phục vụ.
              </p>
            </div>
          </div>

          {/* Thông tin hệ thống */}
          <div className="grid gap-7 sm:grid-cols-2">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-lime-200">
                Thông tin vận hành
              </h3>

              <div className="mt-4 space-y-4">
                <div>
                  <p className="text-xs font-medium text-slate-400">
                    Đơn vị vận hành website
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    Tổ CNTT - Phòng Tham mưu
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-400">
                    Đơn vị
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    Sư đoàn 330
                  </p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-lime-200">
                Hỗ trợ kỹ thuật
              </h3>

              <div className="mt-4 space-y-4">
                <div>
                  <p className="text-xs font-medium text-slate-400">
                    Hỗ trợ kỹ thuật và bảo trì hệ thống
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    Tổ CNTT
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-400">
                    Chức năng hệ thống
                  </p>
                  <p className="mt-1 text-sm leading-6 text-slate-300">
                    Tiếp nhận, quản lý và theo dõi ý kiến đóng góp.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Thông tin và liên kết */}
        <div className="flex flex-col justify-between gap-4 pt-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs leading-6 text-slate-400">
              © 2027 Sư đoàn 330. Bản quyền thuộc đơn vị.
            </p>
            <p className="text-xs text-slate-500">
              Hệ thống tiếp nhận ý kiến đóng góp.
            </p>
          </div>
        </div>
      </div>

      {/* Dải màu nhận diện */}
      <div className="h-1 w-full bg-gradient-to-r from-[#4B5320] via-[#C9A227] to-[#4B5320]" />
    </footer>
  );
}

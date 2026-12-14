
import Link from "next/link";
import Image from "next/image";

const links = [
  { href: "/trang-chu", label: "Trang chủ" },
  { href: "/tra-cuu", label: "Tra cứu ý kiến" },
  { href: "/quan-tri", label: "Quản trị" },
];

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white">
      <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-6 lg:px-8">

        {/* Logo và thông tin đơn vị */}
        <Link
          href="/trang-chu"
          className="flex shrink-0 items-center gap-3"
        >
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
            <Image
              src="/branding/logo-su-doan-330.png"
              alt="Logo Sư đoàn 330"
              fill
              priority
              sizes="44px"
              className="object-contain p-0.5"
            />
          </div>

          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-wide text-slate-900 sm:text-base">
              SƯ ĐOÀN 330
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Hệ thống tiếp nhận góp ý đóng góp
            </p>
          </div>
        </Link>

        {/* Menu điều hướng */}
        <nav className="flex items-center gap-3 text-xs font-semibold text-slate-600 sm:gap-7 sm:text-sm">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="whitespace-nowrap rounded-lg py-2 transition-colors hover:text-primary"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

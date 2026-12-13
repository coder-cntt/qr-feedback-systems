
import Link from "next/link";

const links = [
  { href: "/trang-chu", label: "Trang chủ" },
  { href: "/tra-cuu", label: "Tra cứu ý kiến" },
  { href: "/quan-tri", label: "Quản trị" },
];

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white">
      <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-6 lg:px-8">
        <Link href="/trang-chu" className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-lg font-bold text-white">
            QR
          </div>

          <div>
            <p className="font-bold text-slate-900">
              QR Feedback
            </p>
            <p className="text-xs text-slate-500">
              Hệ thống tiếp nhận góp ý
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-4 text-sm font-semibold text-slate-600 sm:gap-7">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg py-2 transition-colors hover:text-primary"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

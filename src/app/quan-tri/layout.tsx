
import Link from "next/link";

const adminLinks = [
  { href: "/quan-tri", label: "Tổng quan" },
  { href: "/quan-tri/danh-sach", label: "Danh sách góp ý" },
  { href: "/quan-tri/hom-thu", label: "Quản lý hòm thư" },
];

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-[70vh] bg-slate-50">
      <div className="mx-auto max-w-7xl px-5 py-8">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-900">
            Khu vực quản trị
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Quản lý ý kiến đóng góp và hòm thư QR.
          </p>
        </div>

        <div className="grid gap-8 md:grid-cols-[240px_1fr]">
          <aside className="h-fit rounded-xl border border-slate-200 bg-white p-4">
            <nav className="space-y-2">
              {adminLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="block rounded-lg px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-primary-light hover:text-primary-dark"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </aside>

          <section className="min-w-0">
            {children}
          </section>
        </div>
      </div>
    </div>
  );
}

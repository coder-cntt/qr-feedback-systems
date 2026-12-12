
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import LogoutButton from "@/components/logout-button";

export const instant = false;

const adminLinks: {
  href: string;
  label: string;
  adminOnly?: boolean;
}[] = [
  { href: "/quan-tri", label: "Tổng quan" },
  { href: "/quan-tri/danh-sach", label: "Danh sách góp ý" },
  { href: "/quan-tri/hom-thu", label: "Quản lý hòm thư" },
  {
    href: "/quan-tri/tai-khoan",
    label: "Quản lý tài khoản",
    adminOnly: true,
  },
];

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Chuyển việc kiểm tra session sang thời điểm có request thực tế.
  await connection();

  const user = await getCurrentUser();

  if (!user) {
    redirect("/dang-nhap");
  }

  return (
    <div className="min-h-[70vh] bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-5 sm:py-8">
        <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Khu vực quản trị
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Quản lý ý kiến đóng góp và hòm thư QR.
            </p>

            <p className="mt-2 text-sm text-slate-600">
              Xin chào,{" "}
              <span className="font-semibold">
                {user.fullName || user.username}
              </span>
              {" · "}
              <span className="font-medium">
                {user.role}
              </span>
            </p>
          </div>

          <LogoutButton />
        </div>

        <div className="grid gap-6 md:grid-cols-[240px_1fr] md:gap-8">
          <aside className="h-fit rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
            <nav className="flex gap-2 overflow-x-auto md:flex-col">
              {adminLinks
              .filter((link) => !link.adminOnly || user.role === "ADMIN")
              .map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="shrink-0 rounded-lg px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-primary-light hover:text-primary-dark"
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

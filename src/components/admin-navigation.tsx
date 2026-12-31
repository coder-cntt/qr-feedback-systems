"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type AdminNavigationProps = {
  isAdmin: boolean;
};

const adminLinks = [
  { href: "/quan-tri", label: "Tổng quan", icon: "▦" },
  { href: "/quan-tri/danh-sach", label: "Danh sách góp ý", icon: "☷" },
  { href: "/quan-tri/bao-cao", label: "Báo cáo", icon: "▤" },
  { href: "/quan-tri/hom-thu", label: "Quản lý hòm thư", icon: "▣" },
  {
    href: "/quan-tri/don-vi",
    label: "Quản lý đơn vị",
    icon: "⚑",
    adminOnly: true,
  },
  {
    href: "/quan-tri/tai-khoan",
    label: "Quản lý tài khoản",
    icon: "♙",
    adminOnly: true,
  },
  {
    href: "/quan-tri/cai-dat",
    label: "Cài đặt",
    icon: "⚙",
    adminOnly: true,
  },
];

export default function AdminNavigation({
  isAdmin,
}: AdminNavigationProps) {
  const pathname = usePathname();

  return (
    <aside className="print:hidden h-fit rounded-2xl border border-[#DCE4C8] bg-white p-2 shadow-sm sm:p-4">
      <p className="mb-3 hidden px-3 text-xs md:block font-bold uppercase tracking-wider text-[#59652C]">
        Menu quản trị
      </p>

      <nav className="grid grid-cols-2 gap-2 md:flex md:flex-col">
        {adminLinks
          .filter((link) => !link.adminOnly || isAdmin)
          .map((link) => {
            const active =
              link.href === "/quan-tri"
                ? pathname === "/quan-tri"
                : pathname === link.href ||
                  pathname.startsWith(`${link.href}/`);

            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`group flex min-w-0 items-center gap-2 min-h-11 rounded-xl px-2 py-1.5 text-left md:py-3 text-xs font-semibold transition-all duration-200 sm:gap-3 sm:px-3 sm:text-sm md:px-4 ${
                  active
                    ? "bg-[#4B5320] text-white shadow-md shadow-[#4B5320]/20"
                    : "text-slate-600 hover:bg-[#F2F4E9] hover:text-[#4B5320]"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 md:h-8 md:w-8 items-center justify-center rounded-lg text-base ${
                    active
                      ? "bg-white/15 text-white"
                      : "bg-[#F1F3E8] text-[#59652C] group-hover:bg-[#E5EACF]"
                  }`}
                  aria-hidden="true"
                >
                  {link.icon}
                </span>

                <span className="min-w-0 flex-1 break-words">
                  {link.label}
                </span>

                {active && (
                  <span className="hidden h-2 w-2 shrink-0 rounded-full bg-[#D9F99D] md:block" />
                )}
              </Link>
            );
          })}
      </nav>
    </aside>
  );
}

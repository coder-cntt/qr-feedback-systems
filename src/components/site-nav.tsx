"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const links = [
  { href: "/", label: "Trang chủ" },
  { href: "/tra-cuu", label: "Tra cứu ý kiến" },
  { href: "/quan-tri", label: "Quản trị" },
];

function NavLinks({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Điều hướng chính"
      className="grid w-full grid-cols-3 gap-1 border-t border-slate-100 pt-2 text-center text-[13px] font-semibold text-slate-600 sm:flex sm:w-auto sm:items-center sm:gap-7 sm:border-0 sm:pt-0 sm:text-sm"
    >
      {links.map((link) => {
        const active =
          link.href === "/"
            ? pathname === "/"
            : pathname === link.href || pathname.startsWith(`${link.href}/`);

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-10 min-w-0 items-center justify-center rounded-lg px-1 py-2 leading-4 transition-colors sm:whitespace-nowrap sm:px-2 ${
              active
                ? "bg-primary-light font-bold text-primary-dark"
                : "hover:bg-slate-50 hover:text-primary"
            }`}
          >
            <span className="break-words">{link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function MainNav() {
  return <NavLinks pathname={usePathname()} />;
}

export default function SiteNav() {
  return (
    <Suspense fallback={<NavLinks pathname="" />}>
      <MainNav />
    </Suspense>
  );
}

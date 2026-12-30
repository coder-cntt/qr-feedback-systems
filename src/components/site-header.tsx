"use client";

import Link from "next/link";
import Image from "next/image";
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
      className="grid w-full grid-cols-3 gap-1 border-t border-slate-100 pt-2 text-center text-[11px] font-semibold text-slate-600 sm:flex sm:w-auto sm:items-center sm:gap-7 sm:border-0 sm:pt-0 sm:text-sm"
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

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-3 py-3 sm:min-h-[76px] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-3"
        >
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white sm:h-11 sm:w-11">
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
            <p className="mt-0.5 break-words text-[11px] text-slate-500 sm:text-xs">
              Hệ thống tiếp nhận ý kiến đóng góp
            </p>
          </div>
        </Link>

        <Suspense fallback={<NavLinks pathname="" />}>
          <MainNav />
        </Suspense>
      </div>
    </header>
  );
}

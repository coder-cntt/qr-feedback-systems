import Link from "next/link";
import { Suspense } from "react";

import { BrandLogo, getBrand } from "@/components/brand";
import SiteNav from "@/components/site-nav";

async function HeaderBrand() {
  const brand = await getBrand();

  return (
    <>
      <BrandLogo brand={brand} />
      <div className="min-w-0">
        <p className="text-lg font-bold leading-6 tracking-wide text-primary-dark sm:text-xl">
          {brand.orgName}
        </p>
        <p className="mt-0.5 break-words text-xs text-slate-600">
          Hệ thống tiếp nhận ý kiến đóng góp
        </p>
      </div>
    </>
  );
}

export default function SiteHeader() {
  return (
    <header className="print:hidden sticky top-0 z-50 border-b border-slate-200 bg-white">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-3 py-2 sm:py-3 sm:min-h-[76px] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          aria-label="Về trang chủ"
          className="flex min-h-11 min-w-0 items-center gap-3"
        >
          <Suspense fallback={null}>
            <HeaderBrand />
          </Suspense>
        </Link>

        <SiteNav />
      </div>
    </header>
  );
}

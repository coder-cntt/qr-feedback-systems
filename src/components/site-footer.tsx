import { Suspense } from "react";

import { BrandLogo, getBrand } from "@/components/brand";
import CurrentYear from "@/components/current-year";

async function FooterContent() {
  const brand = await getBrand();
  const contacts = [
    ["Đơn vị vận hành", brand.operatorName],
    ["Hỗ trợ kỹ thuật", brand.supportName],
  ].filter(([, value]) => value);

  return (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <BrandLogo brand={brand} />
        <div className="min-w-0">
          <p className="text-lg font-bold tracking-wide">{brand.orgName}</p>
          <p className="text-xs text-lime-100/80">
            © <CurrentYear /> · Công khai - Minh bạch
          </p>
        </div>
      </div>

      <dl className="space-y-1 text-sm sm:text-right">
        {contacts.map(([label, value]) => (
          <div key={label}>
            <dt className="inline text-slate-300">{label}: </dt>
            <dd className="inline font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export default function SiteFooter() {
  return (
    <footer className="print:hidden mt-auto bg-[#26320F] text-white">
      <div className="mx-auto flex min-h-[76px] max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-6 lg:px-8">
        <Suspense fallback={null}>
          <FooterContent />
        </Suspense>
      </div>

      <div className="h-1 w-full bg-gradient-to-r from-[#4B5320] via-[#C9A227] to-[#4B5320]" />
    </footer>
  );
}

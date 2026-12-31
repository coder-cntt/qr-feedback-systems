
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import AdminNavigation from "@/components/admin-navigation";
import { getSessionUser } from "@/lib/auth";
import LogoutButton from "@/components/logout-button";
import PendingFeedbackNotice from "@/components/pending-feedback-notice";

export const metadata: Metadata = {
  title: {
    default: "Quản trị",
    template: "%s | Hệ thống tiếp nhận ý kiến đóng góp",
  },
};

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

  const user = await getSessionUser();

  if (!user) {
    redirect("/dang-nhap");
  }

  return (
    <div className="min-h-[70vh] bg-background">
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-5 sm:py-8">
        <div className="print:hidden mb-3 flex items-center justify-between gap-3 rounded-2xl border border-[#DCE4C8] bg-gradient-to-r from-[#F4F7EB] to-white px-4 py-3 sm:mb-8 sm:p-5 ">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900">
              Khu vực quản trị
            </h1>

            <p className="mt-1 hidden text-sm text-slate-500 sm:block">
              Quản lý ý kiến đóng góp và hòm thư QR.
            </p>

            <p className="text-sm text-slate-600 sm:mt-2">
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

        <div className="print:hidden">
          <PendingFeedbackNotice />
        </div>

        <div className="grid items-start gap-4 md:grid-cols-[240px_minmax(0,1fr)] md:gap-8 print:block">
          <AdminNavigation isAdmin={user.role === "ADMIN"} />

          <section className="min-w-0">
            {children}
          </section>
        </div>
      </div>
    </div>
  );
}

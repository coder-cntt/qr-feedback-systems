import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import AdminDashboard from "@/components/admin-dashboard";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Tổng quan hệ thống",
};
export const instant = false;

export default async function AdminDashboardPage() {
  await connection();

  // Trang và layout được render độc lập nên phải tự kiểm tra phiên.
  const user = await getCurrentUser();

  if (!user) {
    redirect("/dang-nhap");
  }

  return <AdminDashboard isAdmin={user.role === "ADMIN"} />;
}

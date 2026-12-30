import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import AdminUnitsManager from "@/components/admin-units-manager";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Quản lý đơn vị",
};

export const instant = false;

export default async function AdminUnitsPage() {
  await connection();

  const user = await getCurrentUser();

  if (user?.role !== "ADMIN") {
    redirect("/quan-tri");
  }

  return <AdminUnitsManager />;
}

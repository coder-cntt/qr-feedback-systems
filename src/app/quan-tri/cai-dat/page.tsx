import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import AdminSettings from "@/components/admin-settings";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Cài đặt",
};

export const instant = false;

export default async function AdminSettingsPage() {
  await connection();

  const user = await getSessionUser();

  if (user?.role !== "ADMIN") {
    redirect("/quan-tri");
  }

  return <AdminSettings />;
}

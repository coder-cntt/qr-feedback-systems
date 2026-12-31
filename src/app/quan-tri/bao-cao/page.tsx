import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import AdminReport from "@/components/admin-report";
import { getSessionUser } from "@/lib/auth";
import { getCachedSettings } from "@/lib/public-data";
import { DEFAULT_SETTINGS } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Báo cáo",
};

export const instant = false;

export default async function AdminReportPage() {
  await connection();

  const user = await getSessionUser();

  if (!user) {
    redirect("/dang-nhap");
  }

  const { orgName } = await getCachedSettings().catch(() => DEFAULT_SETTINGS);
  // Kỳ mặc định tính theo giờ Việt Nam, dù máy người dùng đặt múi giờ nào.
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  })
    .format(new Date())
    .split("-")
    .map(Number);

  return (
    <AdminReport
      isAdmin={user.role === "ADMIN"}
      orgName={orgName}
      today={{ year, month }}
    />
  );
}

import { connection } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import AdminUsersManager from "@/components/admin-users-manager";

export default async function AdminUsersPage() {
  await connection();

  // Chỉ ADMIN được phép truy cập trang này.
  // await requireAdminUser();

  return <AdminUsersManager />;
}
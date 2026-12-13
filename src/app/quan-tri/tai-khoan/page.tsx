import { connection } from "next/server";
import AdminUsersManager from "@/components/admin-users-manager";

export const instant = false;

export default async function AdminUsersPage() {
  await connection();

  return <AdminUsersManager />;
}
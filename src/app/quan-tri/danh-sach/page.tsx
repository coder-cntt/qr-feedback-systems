import { connection } from "next/server";
import { redirect } from "next/navigation";

import FeedbackList from "@/components/feedback-list";
import { getCurrentUser } from "@/lib/auth";

export const instant = false;

export default async function FeedbackListPage() {
  await connection();

  const user = await getCurrentUser();

  if (!user) {
    redirect("/dang-nhap");
  }

  return <FeedbackList isAdmin={user.role === "ADMIN"} />;
}

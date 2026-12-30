import { connection } from "next/server";
import { redirect } from "next/navigation";

import FeedbackList from "@/components/feedback-list";
import { getCurrentUser } from "@/lib/auth";

export const instant = false;

type FeedbackListPageProps = {
  searchParams: Promise<{ unit?: string | string[] }>;
};

export default async function FeedbackListPage({
  searchParams,
}: FeedbackListPageProps) {
  await connection();

  const user = await getCurrentUser();

  if (!user) {
    redirect("/dang-nhap");
  }

  const { unit } = await searchParams;
  const isAdmin = user.role === "ADMIN";

  // STAFF mặc định xem góp ý của đơn vị mình.
  const initialUnit =
    typeof unit === "string" ? unit : isAdmin ? "" : "MINE";

  return (
    <FeedbackList
      key={initialUnit}
      initialUnit={initialUnit}
      isAdmin={isAdmin}
    />
  );
}

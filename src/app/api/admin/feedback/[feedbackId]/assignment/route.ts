import { connection, NextRequest } from "next/server";

import { runAdminAction, text } from "@/lib/admin-api";

/**
 * ADMIN chuyển góp ý cho đơn vị hoặc phòng ban.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ feedbackId: string }> }
) {
  await connection();

  const { feedbackId } = await context.params;

  return runAdminAction(request, {
    action: "assignFeedbackUnit",
    adminOnly: true,
    getData: (body) => ({
      feedbackId,
      unitId: text(body.unitId),
      note: text(body.note),
    }),
  });
}

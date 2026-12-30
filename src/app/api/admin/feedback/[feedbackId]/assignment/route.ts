import { connection, NextRequest } from "next/server";

import { runAdminAction, text } from "@/lib/admin-api";

/**
 * Phân công góp ý cho đơn vị.
 * Apps Script kiểm tra quyền: ADMIN hoặc đơn vị đang phụ trách.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ feedbackId: string }> }
) {
  await connection();

  const { feedbackId } = await context.params;

  return runAdminAction(request, {
    action: "assignFeedbackUnit",
    getData: (body) => ({
      feedbackId,
      unitId: text(body.unitId),
      note: text(body.note),
    }),
  });
}

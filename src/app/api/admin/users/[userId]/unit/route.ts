import { connection, NextRequest } from "next/server";

import { runAdminAction, text } from "@/lib/admin-api";

/** Gán tài khoản STAFF vào đơn vị: chỉ ADMIN. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  await connection();

  const { userId } = await context.params;

  return runAdminAction(request, {
    action: "updateUserUnit",
    adminOnly: true,
    getData: (body) => ({ userId, unitId: text(body.unitId) }),
  });
}

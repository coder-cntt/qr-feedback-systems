import { connection, type NextRequest } from "next/server";

import { runAdminAction } from "@/lib/admin-api";

/** Xác nhận lĩnh vực cho một hoặc nhiều góp ý. */
export async function PATCH(request: NextRequest) {
  await connection();

  return runAdminAction(request, {
    action: "setFeedbackTopics",
    getData: (body) => ({ items: body.items }),
  });
}

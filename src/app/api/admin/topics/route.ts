import { connection, type NextRequest } from "next/server";

import { runAdminAction } from "@/lib/admin-api";

export async function GET(request: NextRequest) {
  await connection();

  return runAdminAction(request, { action: "getTopics" });
}

export async function PATCH(request: NextRequest) {
  await connection();

  return runAdminAction(request, {
    action: "updateTopics",
    adminOnly: true,
    getData: (body) => ({ topics: body.topics }),
  });
}

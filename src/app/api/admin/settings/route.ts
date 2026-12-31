import { connection, NextRequest } from "next/server";

import { runAdminAction, text } from "@/lib/admin-api";

export async function GET(request: NextRequest) {
  await connection();

  return runAdminAction(request, {
    action: "getAdminSettings",
    adminOnly: true,
  });
}

export async function PATCH(request: NextRequest) {
  await connection();

  return runAdminAction(request, {
    action: "updateSettings",
    adminOnly: true,
    getData: (body) => ({
      orgName: text(body.orgName),
      logoPath: text(body.logoPath),
      operatorName: text(body.operatorName),
      supportName: text(body.supportName),
      codePrefix: text(body.codePrefix),
      showUnitPublic: body.showUnitPublic,
      requirePublishApproval: body.requirePublishApproval,
    }),
  });
}

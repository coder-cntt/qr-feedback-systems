import { connection, NextRequest } from "next/server";

import { runAdminAction, text } from "@/lib/admin-api";

/** Danh sách đơn vị: ADMIN và STAFF. */
export async function GET(request: NextRequest) {
  await connection();

  return runAdminAction(request, { action: "listUnits" });
}

/** Tạo đơn vị: chỉ ADMIN. */
export async function POST(request: NextRequest) {
  await connection();

  return runAdminAction(request, {
    action: "createUnit",
    adminOnly: true,
    getData: (body) => ({
      name: text(body.name),
      description: text(body.description),
      type: text(body.type),
    }),
  });
}

/** Cập nhật đơn vị: chỉ ADMIN. */
export async function PATCH(request: NextRequest) {
  await connection();

  return runAdminAction(request, {
    action: "updateUnit",
    adminOnly: true,
    getData: (body) => ({
      unitId: text(body.unitId),
      name: text(body.name),
      description: text(body.description),
      type: text(body.type),
      status: text(body.status),
    }),
  });
}

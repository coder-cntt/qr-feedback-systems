import { connection, NextRequest } from "next/server";

import { runAdminAction, text } from "@/lib/admin-api";

type RouteContext = { params: Promise<{ feedbackId: string }> };

/** Đơn vị kiến nghị góp ý lên phòng ban cấp trên. */
export async function POST(request: NextRequest, context: RouteContext) {
  await connection();

  const { feedbackId } = await context.params;

  return runAdminAction(request, {
    action: "escalateFeedback",
    getData: (body) => ({
      feedbackId,
      unitId: text(body.unitId),
      note: text(body.note),
    }),
  });
}

/** Phòng ban tiếp nhận hoặc trả lại kiến nghị. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  await connection();

  const { feedbackId } = await context.params;

  return runAdminAction(request, {
    action: "respondEscalation",
    getData: (body) => ({
      feedbackId,
      decision: text(body.decision),
      note: text(body.note),
    }),
  });
}

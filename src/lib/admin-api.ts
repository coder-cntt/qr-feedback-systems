import { NextRequest, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";

import { getErrorStatus } from "@/lib/api-error";
import { callBackend } from "@/lib/backend";
import { getCurrentUser, readAsUser } from "@/lib/auth";

type BackendResult = {
  success: boolean;
  errorCode?: string;
  message?: string;
};

type AdminActionOptions = {
  action: string;
  adminOnly?: boolean;
  // Dữ liệu gửi kèm; actorUserId luôn lấy từ session.
  getData?: (body: Record<string, unknown>) => Record<string, unknown>;
};

export function jsonError(message: string, status: number) {
  return NextResponse.json({ success: false, message }, { status });
}

export function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * Xử lý một request quản trị: kiểm tra nguồn, phiên đăng nhập,
 * quyền, rồi gọi action tương ứng của Apps Script.
 */
export async function runAdminAction(
  request: NextRequest,
  { action, adminOnly = false, getData }: AdminActionOptions
) {
  try {
    const isRead = request.method === "GET";

    if (!isRead && !isSameOrigin(request)) {
      return jsonError("Nguồn yêu cầu không hợp lệ.", 403);
    }

    let user;
    let result: BackendResult | undefined;

    if (isRead) {
      const read = await readAsUser((actorUserId) =>
        callBackend<BackendResult>(action, { ...getData?.({}), actorUserId })
      );

      user = read?.user;
      result = read?.result;
    } else {
      user = await getCurrentUser();
    }

    if (!user) {
      return jsonError("Vui lòng đăng nhập để tiếp tục.", 401);
    }

    if (adminOnly && user.role !== "ADMIN") {
      return jsonError("Chỉ ADMIN được thực hiện thao tác này.", 403);
    }

    let body: unknown = {};

    if (!isRead) {
      try {
        body = await request.json();
      } catch {
        return jsonError("Dữ liệu gửi lên không hợp lệ.", 400);
      }

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonError("Dữ liệu gửi lên không hợp lệ.", 400);
      }
    }

    result ??= await callBackend<BackendResult>(action, {
      ...getData?.(body as Record<string, unknown>),
      actorUserId: user.userId,
    });

    if (!result.success) {
      return jsonError(
        result.message || "Không thể thực hiện yêu cầu.",
        getErrorStatus(result.errorCode, 502)
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    unstable_rethrow(error);

    console.error(`Admin action ${action} failed:`, error);

    return jsonError(
      "Hệ thống chưa thể xử lý yêu cầu. Vui lòng thử lại sau.",
      502
    );
  }
}

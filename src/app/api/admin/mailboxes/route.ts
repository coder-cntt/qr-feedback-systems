
import {
  connection,
  NextRequest,
  NextResponse,
} from "next/server";

import { unstable_rethrow } from "next/navigation";

import { getCurrentUser, readAsUser } from "@/lib/auth";
import { getErrorStatus } from "@/lib/api-error";
import { callBackend } from "@/lib/backend";
import { DEFAULT_SETTINGS } from "@/lib/settings";

type MailboxStats = {
  total: number;
  NEW: number;
  RECEIVED: number;
  IN_PROGRESS: number;
  RESOLVED: number;
  REJECTED: number;
};

type MailboxItem = {
  mailboxId: string;
  name: string;
  description: string;
  location: string;
  status: "ACTIVE" | "INACTIVE";
  unitId: string;
  unitName: string;
  canEdit: boolean;
  overdueCount: number;
  stats: MailboxStats;
};

type MailboxResult = {
  logoPath?: string;
  success: boolean;
  message?: string;
  errorCode?: string;
  viewer?: { role: string; unitId: string; unitName: string };
  total?: number;
  items?: MailboxItem[];
  mailbox?: MailboxItem;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    {
      success: false,
      message,
    },
    { status }
  );
}

/**
 * Kiểm tra request đến từ cùng website.
 */
function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return false;
  }

  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

/**
 * Kiểm tra đăng nhập và quyền ADMIN / STAFF.
 */
async function getMailboxOperator() {
  const user = await getCurrentUser();

  if (!user) {
    throw new Error("UNAUTHORIZED");
  }

  if (!["ADMIN", "STAFF"].includes(user.role)) {
    throw new Error("FORBIDDEN");
  }

  return user;
}

/**
 * Chuyển lỗi xác thực thành HTTP response.
 */
function handleAuthError(error: unknown) {
  if (
    error instanceof Error &&
    error.message === "UNAUTHORIZED"
  ) {
    return jsonError("Vui lòng đăng nhập.", 401);
  }

  if (
    error instanceof Error &&
    error.message === "FORBIDDEN"
  ) {
    return jsonError("Bạn không có quyền quản lý hòm thư.", 403);
  }

  return null;
}

/**
 * GET /api/admin/mailboxes
 *
 * Lấy toàn bộ hòm thư và thống kê góp ý.
 * ADMIN và STAFF đều được sử dụng.
 */
export async function GET() {
  await connection();

  try {
    const read = await readAsUser((actorUserId) =>
      callBackend<MailboxResult>("listAdminMailboxes", { actorUserId })
    );

    if (!read) throw new Error("UNAUTHORIZED");

    const { result } = read;

    if (!result.success) {
      return jsonError(
        result.message || "Không thể tải danh sách hòm thư.",
        getErrorStatus(result.errorCode, 502)
      );
    }

    return NextResponse.json({
      success: true,
      viewer: result.viewer,
      logoPath: result.logoPath ?? DEFAULT_SETTINGS.logoPath,
      total: result.total || 0,
      items: result.items || [],
    });

  } catch (error) {
    unstable_rethrow(error);

    const authResponse = handleAuthError(error);

    if (authResponse) {
      return authResponse;
    }

    console.error("List mailboxes API error:", error);

    return jsonError(
      "Hệ thống chưa thể tải danh sách hòm thư.",
      500
    );
  }
}

/**
 * POST /api/admin/mailboxes
 *
 * Tạo hòm thư mới.
 */
export async function POST(request: NextRequest) {
  await connection();

  try {
    if (!isSameOrigin(request)) {
      return jsonError("Nguồn yêu cầu không hợp lệ.", 403);
    }

    const user = await getMailboxOperator();

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return jsonError("Dữ liệu gửi lên không hợp lệ.", 400);
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonError("Dữ liệu tạo hòm thư không hợp lệ.", 400);
    }

    const data = body as Record<string, unknown>;

    const name =
      typeof data.name === "string"
        ? data.name.trim()
        : "";

    const description =
      typeof data.description === "string"
        ? data.description.trim()
        : "";

    const location =
      typeof data.location === "string"
        ? data.location.trim()
        : "";

    const unitId =
      typeof data.unitId === "string"
        ? data.unitId.trim()
        : undefined;

    if (!name) {
      return jsonError("Vui lòng nhập tên hòm thư.", 400);
    }

    if (!location) {
      return jsonError("Vui lòng nhập địa điểm hòm thư.", 400);
    }

    if (name.length > 200) {
      return jsonError("Tên hòm thư quá dài.", 400);
    }

    if (location.length > 300) {
      return jsonError("Địa điểm quá dài.", 400);
    }

    if (description.length > 1000) {
      return jsonError("Mô tả quá dài.", 400);
    }

    const result = await callBackend<MailboxResult>(
      "createMailbox",
      {
        actorUserId: user.userId,
        name,
        description,
        location,
        unitId,
      }
    );

    if (!result.success) {
      return jsonError(
        result.message || "Không thể tạo hòm thư.",
        getErrorStatus(result.errorCode, 400)
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Tạo hòm thư thành công.",
      mailbox: result.mailbox,
    });

  } catch (error) {
    unstable_rethrow(error);

    const authResponse = handleAuthError(error);

    if (authResponse) {
      return authResponse;
    }

    console.error("Create mailbox API error:", error);

    return jsonError(
      "Hệ thống chưa thể tạo hòm thư.",
      500
    );
  }
}

/**
 * PATCH /api/admin/mailboxes
 *
 * Cập nhật thông tin hoặc trạng thái hòm thư.
 */
export async function PATCH(request: NextRequest) {
  await connection();

  try {
    if (!isSameOrigin(request)) {
      return jsonError("Nguồn yêu cầu không hợp lệ.", 403);
    }

    const user = await getMailboxOperator();

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return jsonError("Dữ liệu gửi lên không hợp lệ.", 400);
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonError("Dữ liệu cập nhật không hợp lệ.", 400);
    }

    const data = body as Record<string, unknown>;

    const mailboxId =
      typeof data.mailboxId === "string"
        ? data.mailboxId.trim()
        : "";

    const name =
      typeof data.name === "string"
        ? data.name.trim()
        : "";

    const description =
      typeof data.description === "string"
        ? data.description.trim()
        : "";

    const location =
      typeof data.location === "string"
        ? data.location.trim()
        : "";

    const status =
      typeof data.status === "string"
        ? data.status.trim().toUpperCase()
        : "";

    // Bỏ trống trường này để giữ nguyên đơn vị phụ trách.
    const unitId =
      typeof data.unitId === "string"
        ? data.unitId.trim()
        : undefined;

    if (!mailboxId || mailboxId.length > 100) {
      return jsonError("Mã hòm thư không hợp lệ.", 400);
    }

    if (!name || name.length > 200) {
      return jsonError("Tên hòm thư không hợp lệ.", 400);
    }

    if (!location || location.length > 300) {
      return jsonError("Địa điểm hòm thư không hợp lệ.", 400);
    }

    if (description.length > 1000) {
      return jsonError("Mô tả quá dài.", 400);
    }

    if (!["ACTIVE", "INACTIVE"].includes(status)) {
      return jsonError("Trạng thái hòm thư không hợp lệ.", 400);
    }

    const result = await callBackend<MailboxResult>(
      "updateMailbox",
      {
        actorUserId: user.userId,
        mailboxId,
        name,
        description,
        location,
        status,
        unitId,
      }
    );

    if (!result.success) {
      return jsonError(
        result.message || "Không thể cập nhật hòm thư.",
        getErrorStatus(result.errorCode, 400)
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Cập nhật hòm thư thành công.",
      mailbox: result.mailbox,
    });

  } catch (error) {
    unstable_rethrow(error);

    const authResponse = handleAuthError(error);

    if (authResponse) {
      return authResponse;
    }

    console.error("Update mailbox API error:", error);

    return jsonError(
      "Hệ thống chưa thể cập nhật hòm thư.",
      500
    );
  }
}

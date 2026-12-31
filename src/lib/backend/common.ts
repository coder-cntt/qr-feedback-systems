import { query, type Db } from "@/lib/db";
import { AppError } from "./errors";

export type Input = Record<string, unknown>;

export type Actor = {
  userId: string;
  username: string;
  fullName: string;
  role: "ADMIN" | "STAFF";
  unitId: string;
};

/** Chuẩn hóa NFC để tìm kiếm tiếng Việt không phụ thuộc cách gõ dấu. */
export function text(value: unknown): string {
  return value === undefined || value === null
    ? ""
    : String(value).normalize("NFC").trim();
}

export function upper(value: unknown): string {
  return text(value).toUpperCase();
}

export function assertMax(value: string, max: number, message: string) {
  if (value.length > max) throw new AppError("INVALID_INPUT", message);
}

export function toIso(value: unknown): string | null {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(String(value));

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const ACTOR_COLUMNS = `
  id AS "userId", username, full_name AS "fullName", role,
  COALESCE(unit_id, '') AS "unitId"`;

/**
 * Đọc lại tài khoản từ cơ sở dữ liệu trước mỗi thao tác, nên khóa tài khoản
 * hoặc đổi đơn vị có hiệu lực ngay.
 */
export async function requireOperator(
  actorUserId: unknown,
  tx?: Db
): Promise<Actor> {
  const id = text(actorUserId);

  if (!id) {
    throw new AppError(
      "UNAUTHORIZED",
      "Thiếu thông tin người thực hiện. Vui lòng đăng nhập lại."
    );
  }

  const sql = `SELECT ${ACTOR_COLUMNS} FROM users WHERE id = $1 AND status = 'ACTIVE'`;
  const rows = tx
    ? (await tx.query<Actor>(sql, [id])).rows
    : await query<Actor>(sql, [id]);

  if (!rows[0]) {
    throw new AppError(
      "FORBIDDEN",
      "Tài khoản không hoạt động hoặc không có quyền thực hiện."
    );
  }

  return rows[0];
}

export async function requireAdmin(
  actorUserId: unknown,
  tx?: Db
): Promise<Actor> {
  const actor = await requireOperator(actorUserId, tx);

  if (actor.role !== "ADMIN") {
    throw new AppError("FORBIDDEN", "Chỉ ADMIN được thực hiện thao tác này.");
  }

  return actor;
}

/** Xếp hàng các thao tác cấp mã hoặc kiểm tra trùng, theo từng loại. */
export async function lockFor(tx: Db, name: string): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [name]);
}

export type UnitRow = {
  id: string;
  name: string;
  type: "UNIT" | "DEPARTMENT";
  status: "ACTIVE" | "INACTIVE";
};

/** Giữ khóa đọc để đơn vị không bị ngừng hoạt động giữa chừng. */
export async function requireActiveUnit(
  tx: Db,
  unitId: string
): Promise<UnitRow> {
  const { rows } = await tx.query<UnitRow>(
    "SELECT id, name, type, status FROM units WHERE id = $1 FOR SHARE",
    [unitId]
  );

  if (!rows[0]) throw new AppError("NOT_FOUND", "Không tìm thấy đơn vị.");

  if (rows[0].status !== "ACTIVE") {
    throw new AppError("CONFLICT", "Đơn vị này đã ngừng hoạt động.");
  }

  return rows[0];
}

export const UNIT_DEADLINE = "interval '7 days'";
export const DEPARTMENT_DEADLINE = "interval '3 days'";
export const IS_OPEN = "status NOT IN ('RESOLVED', 'REJECTED')";

export function isOpenStatus(status: string): boolean {
  return !["RESOLVED", "REJECTED"].includes(status);
}

/**
 * ADMIN xử lý được mọi góp ý. STAFF chỉ xử lý góp ý đang giao cho đơn vị mình
 * và không trong lúc chờ trả lời kiến nghị.
 */
export function canProcess(
  actor: Actor,
  assignedUnitId: string,
  escalationState: string
): boolean {
  if (actor.role === "ADMIN") return true;
  if (["PENDING", "ADMIN_REVIEW"].includes(escalationState)) return false;

  return assignedUnitId !== "" && assignedUnitId === actor.unitId;
}

export function requireProcessor(
  actor: Actor,
  assignedUnitId: string,
  escalationState: string
): void {
  if (canProcess(actor, assignedUnitId, escalationState)) return;

  if (!actor.unitId) {
    throw new AppError(
      "FORBIDDEN",
      "Tài khoản của bạn chưa được gán đơn vị. Vui lòng liên hệ ADMIN."
    );
  }

  if (actor.unitId === assignedUnitId) {
    throw new AppError(
      "CONFLICT",
      escalationState === "PENDING"
        ? "Hãy tiếp nhận kiến nghị trước khi xử lý góp ý."
        : "Kiến nghị đang chờ ADMIN quyết định nên chưa thể xử lý."
    );
  }

  throw new AppError(
    "FORBIDDEN",
    assignedUnitId
      ? "Góp ý này thuộc đơn vị khác nên bạn chỉ có thể xem."
      : "Hòm thư của góp ý này chưa có đơn vị phụ trách nên bạn chỉ có thể xem."
  );
}

export type LockedFeedback = {
  id: string;
  status: string;
  visibility: "PRIVATE" | "PENDING" | "PUBLIC";
  assignedUnitId: string;
  ownerUnitId: string;
  escalationState: string;
  escalationCount: number;
  updatedAt: Date;
};

/** Khóa đúng một góp ý; các góp ý khác vẫn xử lý song song được. */
export async function lockFeedback(
  tx: Db,
  value: unknown
): Promise<LockedFeedback> {
  const id = text(value);

  if (!id || id.length > 100) {
    throw new AppError("INVALID_INPUT", "Mã góp ý không hợp lệ.");
  }

  const { rows } = await tx.query<LockedFeedback>(
    `SELECT id, status, visibility,
            COALESCE(assigned_unit_id, '') AS "assignedUnitId",
            COALESCE(owner_unit_id, '')    AS "ownerUnitId",
            escalation_state               AS "escalationState",
            escalation_count               AS "escalationCount",
            updated_at                     AS "updatedAt"
       FROM feedbacks WHERE id = $1 FOR UPDATE`,
    [id]
  );

  if (!rows[0]) throw new AppError("NOT_FOUND", "Không tìm thấy góp ý.");

  return rows[0];
}

export async function addStatusHistory(
  tx: Db,
  record: {
    feedbackId: string;
    oldStatus: string;
    newStatus: string;
    changedBy: string;
    note: string;
  }
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO status_history (id, feedback_id, old_status, new_status, changed_by, note)
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5) RETURNING id`,
    [
      record.feedbackId,
      record.oldStatus,
      record.newStatus,
      record.changedBy,
      record.note,
    ]
  );

  return rows[0].id;
}

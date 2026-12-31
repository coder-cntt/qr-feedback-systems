import { query, withTransaction } from "@/lib/db";
import {
  assertMax,
  IS_OPEN,
  lockFor,
  requireActiveUnit,
  requireOperator,
  text,
  UNIT_DEADLINE,
  upper,
  type Actor,
  type Input,
} from "./common";
import { AppError } from "./errors";
import { getSettings } from "./settings";

/** Tên đơn vị chỉ trả cho người chưa đăng nhập khi ADMIN cho phép hiện. */
export function listActiveMailboxes() {
  return query(
    `SELECT m.id AS "mailboxId", m.name, m.description, m.location,
            CASE WHEN s.show_unit_public THEN COALESCE(u.name, '') ELSE '' END AS "unitName"
       FROM mailboxes m
       CROSS JOIN settings s
       LEFT JOIN units u ON u.id = m.unit_id
      WHERE m.status = 'ACTIVE'
      ORDER BY m.created_order`
  );
}

export async function getMailboxById(input: Input) {
  const rows = await query(
    `SELECT m.id AS "mailboxId", m.name, m.description, m.location, m.status,
            CASE WHEN s.show_unit_public AND u.status = 'ACTIVE'
                 THEN u.name ELSE '' END AS "unitName"
       FROM mailboxes m
       CROSS JOIN settings s
       LEFT JOIN units u ON u.id = m.unit_id
      WHERE m.id = $1`,
    [text(input.mailboxId)]
  );

  if (!rows[0]) throw new AppError("NOT_FOUND", "Không tìm thấy hòm thư.");

  return { success: true, mailbox: rows[0] };
}

export function canEditMailbox(actor: Actor, unitId: string): boolean {
  return (
    actor.role === "ADMIN" || (actor.unitId !== "" && actor.unitId === unitId)
  );
}

type MailboxRow = {
  mailboxId: string;
  unitId: string;
  overdueCount: number;
} & Record<string, unknown>;

export async function listAdminMailboxes(input: Input) {
  const actor = await requireOperator(input.actorUserId);
  const [rows, viewerUnit, settings] = await Promise.all([
    query<MailboxRow>(
      `SELECT m.id AS "mailboxId", m.name, m.description, m.location, m.status,
              COALESCE(m.unit_id, '') AS "unitId", COALESCE(u.name, '') AS "unitName",
              COALESCE(o.count, 0) AS "overdueCount",
              jsonb_build_object('total', 0, 'NEW', 0, 'RECEIVED', 0,
                'IN_PROGRESS', 0, 'RESOLVED', 0, 'REJECTED', 0)
                || COALESCE(c.stats, '{}') AS stats
         FROM mailboxes m
         LEFT JOIN units u ON u.id = m.unit_id
         LEFT JOIN (
           SELECT mailbox_id,
                  jsonb_object_agg(status, n) || jsonb_build_object('total', sum(n)) AS stats
             FROM (SELECT mailbox_id, status, count(*)::int AS n
                     FROM feedbacks GROUP BY mailbox_id, status) g
            GROUP BY mailbox_id
         ) c ON c.mailbox_id = m.id
         LEFT JOIN (
           SELECT mailbox_id, count(*)::int AS count
             FROM feedbacks WHERE ${IS_OPEN} AND due_at < now()
            GROUP BY mailbox_id
         ) o ON o.mailbox_id = m.id
        ORDER BY m.created_order DESC`
    ),
    query<{ name: string }>("SELECT name FROM units WHERE id = $1", [
      actor.unitId,
    ]),
    getSettings(),
  ]);

  return {
    success: true,
    viewer: {
      role: actor.role,
      unitId: actor.unitId,
      unitName: viewerUnit[0]?.name ?? "",
    },
    logoPath: settings.logoPath,
    total: rows.length,
    items: rows.map((row) => ({
      ...row,
      canEdit: canEditMailbox(actor, row.unitId),
    })),
  };
}

function readMailboxInput(input: Input) {
  const name = text(input.name);
  const description = text(input.description);
  const location = text(input.location);

  if (!name) throw new AppError("INVALID_INPUT", "Vui lòng nhập tên hòm thư.");
  if (!location) {
    throw new AppError("INVALID_INPUT", "Vui lòng nhập địa điểm hòm thư.");
  }

  assertMax(name, 200, "Tên hòm thư không được vượt quá 200 ký tự.");
  assertMax(location, 300, "Địa điểm không được vượt quá 300 ký tự.");
  assertMax(description, 1000, "Mô tả không được vượt quá 1000 ký tự.");

  return { name, description, location };
}

/**
 * ADMIN chọn đơn vị phụ trách; hòm thư do STAFF tạo thuộc đơn vị của STAFF.
 * Mã theo dạng BOX0001, BOX0002...
 */
export function createMailbox(input: Input) {
  const data = readMailboxInput(input);

  return withTransaction(async (tx) => {
    const actor = await requireOperator(input.actorUserId, tx);
    const unitId =
      actor.role === "ADMIN" ? upper(input.unitId) : actor.unitId;

    if (actor.role !== "ADMIN" && !unitId) {
      throw new AppError(
        "FORBIDDEN",
        "Tài khoản của bạn chưa được gán đơn vị nên chưa thể tạo hòm thư."
      );
    }

    if (unitId) await requireActiveUnit(tx, unitId);

    await lockFor(tx, "mailbox-id");

    const { rows } = await tx.query<{ mailboxId: string }>(
      `INSERT INTO mailboxes (id, name, description, location, unit_id)
       SELECT 'BOX' || lpad(n::text, GREATEST(4, length(n::text)), '0'), $1, $2, $3, $4
         FROM (SELECT COALESCE(max(substring(id FROM '^BOX(\\d{1,9})$')::int), 0) + 1 AS n
                 FROM mailboxes) next
       RETURNING id AS "mailboxId"`,
      [data.name, data.description, data.location, unitId || null]
    );

    return {
      success: true,
      message: "Tạo hòm thư thành công.",
      mailbox: { ...rows[0], ...data, status: "ACTIVE" },
      createdBy: actor.userId,
    };
  });
}

/** Không cho đổi mã hòm thư vì mã đã in trên QR. */
export function updateMailbox(input: Input) {
  const mailboxId = text(input.mailboxId);
  const status = upper(input.status);

  if (!mailboxId) throw new AppError("INVALID_INPUT", "Thiếu mã hòm thư.");

  const data = readMailboxInput(input);

  if (!["ACTIVE", "INACTIVE"].includes(status)) {
    throw new AppError("INVALID_INPUT", "Trạng thái hòm thư không hợp lệ.");
  }

  return withTransaction(async (tx) => {
    const actor = await requireOperator(input.actorUserId, tx);
    const { rows } = await tx.query<{ unitId: string }>(
      `SELECT COALESCE(unit_id, '') AS "unitId" FROM mailboxes WHERE id = $1 FOR UPDATE`,
      [mailboxId]
    );

    if (!rows[0]) {
      throw new AppError("NOT_FOUND", "Không tìm thấy hòm thư cần cập nhật.");
    }

    const oldUnitId = rows[0].unitId;

    if (!canEditMailbox(actor, oldUnitId)) {
      throw new AppError(
        "FORBIDDEN",
        "Hòm thư này không thuộc đơn vị của bạn nên bạn chỉ có thể xem."
      );
    }

    // Không gửi unitId nghĩa là giữ nguyên đơn vị phụ trách.
    const unitId = input.unitId === undefined ? oldUnitId : upper(input.unitId);
    const unitChanged = unitId !== oldUnitId;

    if (unitChanged && actor.role !== "ADMIN") {
      throw new AppError(
        "FORBIDDEN",
        "Chỉ ADMIN được đổi đơn vị phụ trách hòm thư."
      );
    }

    if (unitChanged && unitId) await requireActiveUnit(tx, unitId);

    await tx.query(
      `UPDATE mailboxes SET name = $2, description = $3, location = $4,
              status = $5, unit_id = $6 WHERE id = $1`,
      [
        mailboxId,
        data.name,
        data.description,
        data.location,
        status,
        unitId || null,
      ]
    );

    let routedCount = 0;

    // Góp ý chưa phân công của hòm thư tự về đơn vị mới.
    if (unitChanged && unitId) {
      const routed = await tx.query(
        `WITH routed AS (
           UPDATE feedbacks SET assigned_unit_id = $2, owner_unit_id = $2,
                  due_at = CASE WHEN ${IS_OPEN} THEN now() + ${UNIT_DEADLINE} ELSE due_at END
            WHERE mailbox_id = $1 AND assigned_unit_id IS NULL
           RETURNING id
         )
         INSERT INTO assignment_history (id, feedback_id, to_unit_id, changed_by, action)
         SELECT gen_random_uuid()::text, id, $2, $3, 'MAILBOX' FROM routed`,
        [mailboxId, unitId, actor.userId]
      );
      routedCount = routed.rowCount ?? 0;
    }

    return {
      success: true,
      message:
        routedCount > 0
          ? `Cập nhật hòm thư thành công. Đã chuyển ${routedCount} góp ý chưa phân công về đơn vị.`
          : "Cập nhật hòm thư thành công.",
      routedCount,
      mailbox: { mailboxId, ...data, status },
    };
  });
}

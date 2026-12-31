import { query, withTransaction } from "@/lib/db";
import {
  assertMax,
  IS_OPEN,
  lockFor,
  requireActiveUnit,
  requireAdmin,
  requireOperator,
  text,
  upper,
  type Input,
} from "./common";
import { AppError, getPgCode } from "./errors";

export async function listUnits(input: Input) {
  await requireOperator(input.actorUserId);

  const units = await query(
    `SELECT u.id AS "unitId", u.name, u.type, u.description, u.status,
            (SELECT count(*)::int FROM mailboxes m WHERE m.unit_id = u.id) AS "mailboxCount",
            (SELECT count(*)::int FROM users s
              WHERE s.unit_id = u.id AND s.status = 'ACTIVE') AS "staffCount",
            COALESCE(c.open, 0) AS "openCount", COALESCE(c.total, 0) AS "totalCount"
       FROM units u
       LEFT JOIN (
         SELECT assigned_unit_id, count(*)::int AS total,
                (count(*) FILTER (WHERE ${IS_OPEN}))::int AS open
           FROM feedbacks GROUP BY assigned_unit_id
       ) c ON c.assigned_unit_id = u.id
      ORDER BY u.created_at, u.id`
  );

  return { success: true, units };
}

function readUnitInput(input: Input) {
  const name = text(input.name);
  const description = text(input.description);

  if (!name) throw new AppError("INVALID_INPUT", "Vui lòng nhập tên đơn vị.");

  assertMax(name, 200, "Tên đơn vị không được vượt quá 200 ký tự.");
  assertMax(description, 1000, "Mô tả không được vượt quá 1000 ký tự.");

  return {
    name,
    description,
    type: upper(input.type) === "DEPARTMENT" ? "DEPARTMENT" : "UNIT",
  };
}

function rethrowDuplicate(error: unknown): never {
  if (getPgCode(error) === "23505") {
    throw new AppError("CONFLICT", "Tên đơn vị đã tồn tại.");
  }

  throw error;
}

export async function createUnit(input: Input) {
  const data = readUnitInput(input);

  try {
    return await withTransaction(async (tx) => {
      await requireAdmin(input.actorUserId, tx);
      await lockFor(tx, "unit-id");

      const { rows } = await tx.query<{ unitId: string }>(
        `INSERT INTO units (id, name, description, type)
         SELECT 'DV' || lpad(n::text, GREATEST(3, length(n::text)), '0'), $1, $2, $3
           FROM (SELECT COALESCE(max(substring(id FROM '^DV(\\d{1,9})$')::int), 0) + 1 AS n
                   FROM units) next
         RETURNING id AS "unitId"`,
        [data.name, data.description, data.type]
      );

      return {
        success: true,
        message: "Tạo đơn vị thành công.",
        unitId: rows[0].unitId,
      };
    });
  } catch (error) {
    rethrowDuplicate(error);
  }
}

export async function updateUnit(input: Input) {
  const unitId = upper(input.unitId);
  const status = upper(input.status);
  const data = readUnitInput(input);

  if (!["ACTIVE", "INACTIVE"].includes(status)) {
    throw new AppError("INVALID_INPUT", "Trạng thái đơn vị không hợp lệ.");
  }

  try {
    return await withTransaction(async (tx) => {
      await requireAdmin(input.actorUserId, tx);

      const { rows } = await tx.query<{ type: string }>(
        "SELECT type FROM units WHERE id = $1 FOR UPDATE",
        [unitId]
      );

      if (!rows[0]) throw new AppError("NOT_FOUND", "Không tìm thấy đơn vị.");

      const counts = (
        await tx.query<{ mailboxes: number; open: number }>(
          `SELECT (SELECT count(*)::int FROM mailboxes WHERE unit_id = $1) AS mailboxes,
                  (SELECT count(*)::int FROM feedbacks
                    WHERE ${IS_OPEN} AND $1 IN (assigned_unit_id, owner_unit_id)) AS open`,
          [unitId]
        )
      ).rows[0];

      if (status === "INACTIVE" && counts.mailboxes > 0) {
        throw new AppError(
          "CONFLICT",
          `Đơn vị đang phụ trách ${counts.mailboxes} hòm thư. Hãy gán hòm thư cho đơn vị khác trước.`
        );
      }

      // Không để góp ý đang xử lý bị kẹt ở đơn vị đã ngừng hoạt động
      // hoặc bị sai quy trình khi đổi loại đơn vị.
      if (
        (status === "INACTIVE" || rows[0].type !== data.type) &&
        counts.open > 0
      ) {
        throw new AppError(
          "CONFLICT",
          `Đơn vị còn ${counts.open} góp ý chưa xử lý xong. Hãy xử lý hoặc chuyển sang đơn vị khác trước.`
        );
      }

      await tx.query(
        `UPDATE units SET name = $2, description = $3, type = $4, status = $5
          WHERE id = $1`,
        [unitId, data.name, data.description, data.type, status]
      );

      return { success: true, message: "Cập nhật đơn vị thành công." };
    });
  } catch (error) {
    rethrowDuplicate(error);
  }
}

/** unitId rỗng: bỏ gán, tài khoản chỉ còn quyền xem. */
export function updateUserUnit(input: Input) {
  const unitId = upper(input.unitId);

  return withTransaction(async (tx) => {
    await requireAdmin(input.actorUserId, tx);

    const { rows } = await tx.query<{ role: string }>(
      "SELECT role FROM users WHERE id = $1 FOR UPDATE",
      [text(input.userId)]
    );

    if (!rows[0]) {
      throw new AppError("NOT_FOUND", "Không tìm thấy tài khoản.");
    }

    if (rows[0].role !== "STAFF") {
      throw new AppError(
        "CONFLICT",
        "Chỉ gán đơn vị cho tài khoản STAFF. ADMIN quản lý tất cả đơn vị."
      );
    }

    if (unitId) await requireActiveUnit(tx, unitId);

    await tx.query("UPDATE users SET unit_id = $2 WHERE id = $1", [
      text(input.userId),
      unitId || null,
    ]);

    return {
      success: true,
      message: unitId
        ? "Đã gán đơn vị cho tài khoản."
        : "Đã bỏ gán đơn vị của tài khoản.",
    };
  });
}

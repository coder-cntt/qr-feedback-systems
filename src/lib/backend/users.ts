import { query, withTransaction } from "@/lib/db";
import {
  lockFor,
  requireActiveUnit,
  requireAdmin,
  text,
  upper,
  type Actor,
  type Input,
} from "./common";
import { AppError, getPgCode } from "./errors";

/** Chỉ dùng phía máy chủ khi đăng nhập; không bao giờ trả ra trình duyệt. */
export async function getUserAuthRecord(input: Input) {
  const rows = await query(
    `SELECT id AS "userId", username, password_hash AS "passwordHash",
            full_name AS "fullName", role, status, session_version AS "sessionVersion"
       FROM users WHERE username = $1`,
    [text(input.username).toLowerCase()]
  );

  return rows[0]
    ? { success: true, user: rows[0] }
    : { success: false, message: "Invalid username or password." };
}

/** Tài khoản đang hoạt động ứng với phiên, hoặc null khi phiên đã bị hủy. */
export async function getSessionActor(
  userId: string,
  sessionVersion: number
): Promise<Actor | null> {
  const rows = await query<Actor>(
    `SELECT id AS "userId", username, full_name AS "fullName", role,
            COALESCE(unit_id, '') AS "unitId"
       FROM users WHERE id = $1 AND session_version = $2 AND status = 'ACTIVE'`,
    [userId, sessionVersion]
  );

  return rows[0] ?? null;
}

// Phải khớp với hashPassword() trong security.ts.
function requirePasswordHash(value: unknown): string {
  const hash = String(value ?? "");

  if (
    !/^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{86}$/.test(hash)
  ) {
    throw new Error("Invalid password hash.");
  }

  return hash;
}

export async function listUsers(input: Input) {
  await requireAdmin(input.actorUserId);

  const users = await query(
    `SELECT s.id AS "userId", s.username, s.full_name AS "fullName", s.role, s.status,
            COALESCE(s.unit_id, '') AS "unitId", COALESCE(u.name, '') AS "unitName",
            s.created_at AS "createdAt"
       FROM users s LEFT JOIN units u ON u.id = s.unit_id
      ORDER BY s.username`
  );

  return { success: true, users };
}

export async function createStaff(input: Input) {
  const username = text(input.username).toLowerCase();
  const fullName = text(input.fullName);
  const passwordHash = requirePasswordHash(input.passwordHash);
  const unitId = upper(input.unitId);

  if (!/^[a-z0-9._-]{3,50}$/.test(username)) {
    throw new AppError(
      "INVALID_INPUT",
      "Username phải có 3-50 ký tự, chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang."
    );
  }

  if (!fullName || fullName.length > 150) {
    throw new AppError("INVALID_INPUT", "Họ tên không hợp lệ.");
  }

  try {
    return await withTransaction(async (tx) => {
      await requireAdmin(input.actorUserId, tx);
      if (unitId) await requireActiveUnit(tx, unitId);

      const { rows } = await tx.query(
        `INSERT INTO users (id, username, password_hash, full_name, role, unit_id)
         VALUES (gen_random_uuid()::text, $1, $2, $3, 'STAFF', $4)
         RETURNING id AS "userId", username, full_name AS "fullName", role, status,
                   COALESCE(unit_id, '') AS "unitId", created_at AS "createdAt"`,
        [username, passwordHash, fullName, unitId || null]
      );

      return {
        success: true,
        message: "Tạo tài khoản STAFF thành công.",
        user: rows[0],
      };
    });
  } catch (error) {
    if (getPgCode(error) === "23505") {
      throw new AppError("CONFLICT", "Username đã tồn tại.");
    }

    throw error;
  }
}

/** Đổi mật khẩu đồng thời đăng xuất tài khoản khỏi mọi thiết bị. */
export function resetUserPassword(input: Input) {
  const passwordHash = requirePasswordHash(input.passwordHash);

  return withTransaction(async (tx) => {
    await requireAdmin(input.actorUserId, tx);

    const { rowCount } = await tx.query(
      `UPDATE users SET password_hash = $2, session_version = session_version + 1
        WHERE id = $1`,
      [text(input.userId), passwordHash]
    );

    if (!rowCount) throw new AppError("NOT_FOUND", "Không tìm thấy tài khoản.");

    return { success: true, message: "Đặt lại mật khẩu thành công." };
  });
}

export function updateUserStatus(input: Input) {
  const userId = text(input.userId);
  const status = upper(input.status);

  if (!["ACTIVE", "INACTIVE"].includes(status)) {
    throw new AppError("INVALID_INPUT", "Trạng thái tài khoản không hợp lệ.");
  }

  return withTransaction(async (tx) => {
    // Hai ADMIN khóa lẫn nhau cùng lúc không được làm mất ADMIN cuối cùng.
    await lockFor(tx, "user-status");
    await requireAdmin(input.actorUserId, tx);

    const { rows } = await tx.query<{ role: string; otherAdmins: number }>(
      `SELECT role, (SELECT count(*)::int FROM users
                      WHERE role = 'ADMIN' AND status = 'ACTIVE' AND id <> $1) AS "otherAdmins"
         FROM users WHERE id = $1`,
      [userId]
    );

    if (!rows[0]) throw new AppError("NOT_FOUND", "Không tìm thấy tài khoản.");

    if (
      status === "INACTIVE" &&
      rows[0].role === "ADMIN" &&
      rows[0].otherAdmins === 0
    ) {
      throw new AppError(
        "CONFLICT",
        "Không thể khóa ADMIN cuối cùng đang hoạt động."
      );
    }

    await tx.query(
      "UPDATE users SET status = $2, session_version = session_version + 1 WHERE id = $1",
      [userId, status]
    );

    return {
      success: true,
      message:
        status === "ACTIVE" ? "Đã kích hoạt tài khoản." : "Đã khóa tài khoản.",
    };
  });
}

// Dữ liệu thử cho cơ sở dữ liệu TRỐNG: npm run db:seed
// Tên đơn vị, địa điểm đều là tên giả. Mật khẩu ngẫu nhiên, in ra một lần.
import { randomBytes, randomInt, randomUUID, scryptSync } from "node:crypto";

import { connect } from "./lib/connect.mjs";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const secret = () =>
  Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });

  return ["scrypt", 16384, 8, 1, salt.toString("base64url"), key.toString("base64url")].join("$");
}

const UNITS = [
  ["DV001", "Đơn vị A", "UNIT"],
  ["DV002", "Đơn vị B", "UNIT"],
  ["DV003", "Đơn vị C", "UNIT"],
  ["DV004", "Phòng Một", "DEPARTMENT"],
  ["DV005", "Phòng Hai", "DEPARTMENT"],
];

const USERS = [
  ["admin", "Quản trị thử", "ADMIN", null],
  ["donvi.a", "Cán bộ đơn vị A", "STAFF", "DV001"],
  ["donvi.b", "Cán bộ đơn vị B", "STAFF", "DV002"],
  ["phong.mot", "Cán bộ phòng Một", "STAFF", "DV004"],
];

const MAILBOXES = [
  ["BOX0001", "Hòm thư số 1", "Khu A", "DV001"],
  ["BOX0002", "Hòm thư số 2", "Nhà ăn khu A", "DV001"],
  ["BOX0003", "Hòm thư số 3", "Khu B", "DV002"],
  ["BOX0004", "Hòm thư số 4", "Khu C", "DV003"],
  ["BOX0005", "Hòm thư chưa gán", "Cổng chính", null],
];

// [hòm thư, nội dung, trạng thái, hiển thị, số ngày trước, phản hồi, thay đổi khác]
const FEEDBACKS = [
  [1, "Đề nghị sửa vòi nước khu nhà tắm.", "RESOLVED", "PUBLIC", 14, "Đã thay mới 4 vòi nước bị hỏng."],
  [2, "Quạt trần nhà ăn hỏng 3 chiếc.", "RESOLVED", "PUBLIC", 12, "Đã lắp mới 3 quạt trần."],
  [3, "Đề nghị cắt tỉa cây gần đường dây điện.", "RESOLVED", "PUBLIC", 10, "Đã cắt tỉa toàn bộ cây trong khu vực."],
  [1, "Đề nghị thêm sách mới cho phòng đọc.", "RESOLVED", "PENDING", 8, "Đã bổ sung 50 đầu sách."],
  [2, "Bàn ăn số 5 gãy chân, cần gọi 0900 000 000 gặp đại đội 3.", "RESOLVED", "PENDING", 5, "Đã sửa bàn cho c3."],
  [4, "Đèn hành lang tầng 2 không sáng.", "RESOLVED", "PRIVATE", 7, "Đã thay bóng đèn."],
  [1, "Nước uống buổi trưa hay hết sớm.", "NEW", "PRIVATE", 1],
  [2, "Đề nghị đổi thực đơn cuối tuần.", "IN_PROGRESS", "PRIVATE", 3],
  [3, "Sân bóng cần kẻ lại vạch.", "NEW", "PRIVATE", 9],
  [3, "Đề nghị sửa mái nhà kho bị dột.", "IN_PROGRESS", "PRIVATE", 2, null, { assigned: "DV004", state: "PENDING" }],
  [5, "Cổng chính cần thêm mái che mưa.", "NEW", "PRIVATE", 1],
  [4, "Góp ý không rõ nội dung.", "REJECTED", "PRIVATE", 6, "Chưa đủ thông tin để xử lý."],
];

const db = await connect();

try {
  const { rows } = await db.query(
    "SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM mailboxes) AS n"
  );

  if (Number(rows[0].n) > 0) {
    console.error("Cơ sở dữ liệu đã có dữ liệu nên không tạo dữ liệu thử.");
    process.exit(1);
  }

  const credentials = USERS.map(([username]) => [
    username,
    randomBytes(12).toString("base64url"),
  ]);
  const userIds = USERS.map(() => randomUUID());

  await db.query("BEGIN");

  for (const unit of UNITS) {
    await db.query("INSERT INTO units (id, name, type) VALUES ($1, $2, $3)", unit);
  }

  for (const [index, [username, fullName, role, unitId]] of USERS.entries()) {
    await db.query(
      `INSERT INTO users (id, username, password_hash, full_name, role, unit_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userIds[index], username, hashPassword(credentials[index][1]), fullName, role, unitId]
    );
  }

  for (const mailbox of MAILBOXES) {
    await db.query(
      "INSERT INTO mailboxes (id, name, location, unit_id) VALUES ($1, $2, $3, $4)",
      mailbox
    );
  }

  const { codePrefix } = (
    await db.query('SELECT code_prefix AS "codePrefix" FROM settings')
  ).rows[0];

  for (const [box, content, status, visibility, daysAgo, reply, extra] of FEEDBACKS) {
    const [mailboxId, , , unitId] = MAILBOXES[box - 1];
    const { sequence } = (
      await db.query(
        `UPDATE mailboxes SET last_sequence = last_sequence + 1 WHERE id = $1
         RETURNING last_sequence AS sequence`,
        [mailboxId]
      )
    ).rows[0];
    const id = `${codePrefix}-${mailboxId}-${String(sequence).padStart(6, "0")}-${secret()}`;
    const closed = ["RESOLVED", "REJECTED"].includes(status);

    await db.query(
      `INSERT INTO feedbacks (id, mailbox_id, content, status, visibility,
         assigned_unit_id, owner_unit_id, escalation_state, escalation_count,
         created_at, updated_at, responded_at, resolved_at, due_at)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, t, u,
              CASE WHEN $11::boolean THEN u END, CASE WHEN $4 = 'RESOLVED' THEN u END,
              t + interval '7 days'
         FROM (SELECT now() - make_interval(days => $10) AS t,
                      now() - make_interval(days => $10) + interval '20 hours' AS u) times`,
      [
        id, mailboxId, `[Dữ liệu thử] ${content}`, status, visibility,
        extra?.assigned ?? unitId, unitId, extra?.state ?? "", extra ? 1 : 0,
        daysAgo, Boolean(reply),
      ]
    );

    if (reply) {
      await db.query(
        `INSERT INTO responses (id, feedback_id, user_id, content, created_at)
         SELECT $1, id, $2, $3, responded_at FROM feedbacks WHERE id = $4`,
        [randomUUID(), userIds[0], `[Dữ liệu thử] ${reply}`, id]
      );
    }

    if (closed) {
      await db.query(
        `INSERT INTO status_history (id, feedback_id, old_status, new_status, changed_by, created_at)
         SELECT $1, id, 'NEW', status, $2, updated_at FROM feedbacks WHERE id = $3`,
        [randomUUID(), userIds[0], id]
      );
    }

    if (extra) {
      await db.query(
        `INSERT INTO assignment_history (id, feedback_id, from_unit_id, to_unit_id, changed_by, note, action)
         VALUES ($1, $2, $3, $4, $5, 'Vượt khả năng của đơn vị.', 'ESCALATE')`,
        [randomUUID(), id, unitId, extra.assigned, userIds[2]]
      );
    }
  }

  await db.query("COMMIT");

  console.log(`Đã tạo ${FEEDBACKS.length} góp ý thử. Tài khoản (chỉ hiện một lần):`);
  for (const [username, password] of credentials) {
    console.log(`  ${username.padEnd(10)} ${password}`);
  }
} finally {
  await db.end();
}

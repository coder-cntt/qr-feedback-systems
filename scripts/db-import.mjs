// Chuyển dữ liệu từ Google Sheets sang cơ sở dữ liệu TRỐNG:
//   1. Google Sheets: Tệp > Tải xuống > Microsoft Excel (.xlsx)
//   2. npm run db:import -- <file.xlsx> --dry-run   (chỉ kiểm tra)
//   3. npm run db:import -- <file.xlsx>
// Tất cả nằm trong một transaction: đối chiếu sai thì không ghi gì cả.
import readExcelFile from "read-excel-file/node";

import { connect } from "./lib/connect.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const file = args.find((arg) => !arg.startsWith("--"));

if (!file) {
  console.error("Cách dùng: npm run db:import -- <file.xlsx> [--dry-run]");
  process.exit(1);
}

const VN_OFFSET = 7 * 60 * 60 * 1000;
const warnings = new Map();
const warn = (message) =>
  warnings.set(message, (warnings.get(message) ?? 0) + 1);

const text = (value) =>
  value === null || value === undefined
    ? ""
    : String(value).normalize("NFC").trim();
const upper = (value) => text(value).toUpperCase();

/** Bỏ dấu nháy mà bản cũ thêm để Google Sheets không hiểu nhầm là công thức. */
const plain = (value) => text(value).replace(/^'(?=[=+\-@0-9])/, "");

/** Giờ trong Sheets là giờ Việt Nam và không kèm múi giờ. */
function parseDate(value) {
  if (value instanceof Date) return new Date(value.getTime() - VN_OFFSET);

  const source = text(value);
  if (!source) return null;

  const date = source.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const time = source.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);

  if (date) {
    const [, day, month, year] = date.map(Number);
    const [, hour = 0, minute = 0, second = 0] = (time ?? []).map(Number);
    const result = new Date(
      Date.UTC(year, month - 1, day, hour, minute, second || 0) - VN_OFFSET
    );

    if (month <= 12 && day <= 31) return result;
  }

  if (/^\d{4}-\d{2}-\d{2}T.*Z$/.test(source)) return new Date(source);

  warn(`Không đọc được thời gian "${source}"`);

  return null;
}

const workbook = new Map(
  (await readExcelFile(file)).map(({ sheet, data }) => [sheet, data])
);

function readTable(name, required = true) {
  const data = workbook.get(name);

  if (!data) {
    if (!required) return [];
    console.error(`File thiếu sheet ${name}.`);
    process.exit(1);
  }

  const headers = (data[0] ?? []).map(text);

  return data
    .slice(1)
    .map((row) =>
      Object.fromEntries(headers.map((header, index) => [header, row[index]]))
    );
}

/** Bỏ dòng thiếu mã và dòng trùng mã. */
function readRecords(name, idColumn, required) {
  const seen = new Set();

  return readTable(name, required).filter((row) => {
    const id = text(row[idColumn]);
    if (!id) return false;

    const key = id.toUpperCase();
    if (seen.has(key)) {
      warn(`${name}: bỏ dòng trùng mã ${id}`);
      return false;
    }
    seen.add(key);

    return true;
  });
}

const units = readRecords("Units", "UnitID", false);
const users = readRecords("Users", "UserID");
const mailboxes = readRecords("Mailboxes", "MailboxID");
const feedbacks = readRecords("Feedbacks", "FeedbackID");
const allResponses = readRecords("Responses", "ResponseID");
const allHistory = readRecords("StatusHistory", "HistoryID");
const allAssignments = readRecords("AssignmentHistory", "HistoryID", false);

const unitIds = new Set(units.map((row) => text(row.UnitID)));
const userIds = new Set(users.map((row) => text(row.UserID)));
const feedbackIds = new Set(feedbacks.map((row) => text(row.FeedbackID)));

function reference(ids, value, label) {
  const id = text(value);
  if (!id || ids.has(id)) return id || null;
  warn(`${label} "${id}" không còn tồn tại, để trống`);
  return null;
}
const unitRef = (value) => reference(unitIds, value, "Đơn vị");
const userRef = (value) => reference(userIds, value, "Tài khoản");

const ofKnownFeedback = (name) => (row) => {
  const known = feedbackIds.has(text(row.FeedbackID));
  if (!known) warn(`${name}: bỏ dòng của góp ý không còn tồn tại`);
  return known;
};
const responses = allResponses.filter(ofKnownFeedback("Responses"));
const history = allHistory.filter(ofKnownFeedback("StatusHistory"));
const assignments = allAssignments.filter(ofKnownFeedback("AssignmentHistory"));

// Hòm thư đã bị xóa khỏi sheet nhưng còn góp ý.
const mailboxIds = new Set(mailboxes.map((row) => text(row.MailboxID)));
for (const row of feedbacks) {
  const id = text(row.MailboxID) || "KHONG-RO";
  if (mailboxIds.has(id)) continue;
  mailboxIds.add(id);
  warn(`Tạo hòm thư ngừng hoạt động cho mã "${id}" không còn trong sheet`);
  mailboxes.push({
    MailboxID: id,
    Name: `Hòm thư cũ ${id}`,
    Location: "Không rõ",
    Status: "INACTIVE",
  });
}

const activeOr = (value) => (upper(value) === "ACTIVE" ? "ACTIVE" : "INACTIVE");
const now = new Date();
const CODE = /-(\d+)(-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8})?$/;
const parseCode = (row) =>
  text(row.FeedbackID).startsWith(`SD330-${text(row.MailboxID)}-`)
    ? text(row.FeedbackID).match(CODE)
    : null;

const db = await connect();

async function insertAll(table, columns, rows) {
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");

  for (const row of rows) {
    try {
      await db.query(
        `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`,
        row
      );
    } catch (error) {
      console.error(`Lỗi khi ghi ${table}, mã "${row[0]}": ${error.message}`);
      throw error;
    }
  }
}

let failed = false;

try {
  const { rows: existing } = await db.query(
    "SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM mailboxes) + (SELECT count(*) FROM units) AS n"
  );

  if (Number(existing[0].n) > 0) {
    throw new Error(
      "Cơ sở dữ liệu đã có dữ liệu. Chỉ chuyển vào cơ sở dữ liệu trống."
    );
  }

  await db.query("BEGIN");

  await insertAll(
    "units",
    ["id", "name", "description", "type", "status", "created_at"],
    units.map((row) => [
      text(row.UnitID),
      plain(row.Name),
      plain(row.Description),
      upper(row.Type) === "DEPARTMENT" ? "DEPARTMENT" : "UNIT",
      activeOr(row.Status),
      parseDate(row.CreatedAt) ?? now,
    ])
  );

  await insertAll(
    "users",
    ["id", "username", "password_hash", "full_name", "role", "status", "unit_id", "created_at"],
    users.map((row) => [
      text(row.UserID),
      text(row.Username).toLowerCase(),
      text(row.PasswordHash),
      plain(row.FullName),
      upper(row.Role) === "ADMIN" ? "ADMIN" : "STAFF",
      activeOr(row.Status),
      unitRef(row.UnitID),
      parseDate(row.CreatedAt) ?? now,
    ])
  );

  // Tiếp tục đánh số từ mã lớn nhất đã cấp.
  const lastSequence = new Map();
  for (const row of feedbacks) {
    const id = text(row.MailboxID);
    const sequence = Number(parseCode(row)?.[1] ?? 0);
    lastSequence.set(id, Math.max(lastSequence.get(id) ?? 0, sequence));
  }

  await insertAll(
    "mailboxes",
    ["id", "name", "description", "location", "status", "unit_id", "last_sequence"],
    mailboxes.map((row) => [
      text(row.MailboxID),
      plain(row.Name),
      plain(row.Description),
      plain(row.Location),
      activeOr(row.Status),
      unitRef(row.UnitID),
      lastSequence.get(text(row.MailboxID)) ?? 0,
    ])
  );

  const resolvedAt = new Map();
  for (const row of history) {
    if (upper(row.NewStatus) !== "RESOLVED") continue;
    const id = text(row.FeedbackID);
    const date = parseDate(row.CreatedAt);
    if (date && !(resolvedAt.get(id) > date)) resolvedAt.set(id, date);
  }

  await insertAll(
    "feedbacks",
    [
      "id", "mailbox_id", "content", "status", "visibility", "has_secret",
      "assigned_unit_id", "owner_unit_id", "escalation_state", "escalation_count",
      "due_at", "sender_name", "sender_phone", "sender_rank", "sender_unit",
      "created_at", "updated_at", "responded_at", "resolved_at",
    ],
    feedbacks.map((row) => {
      const createdAt = parseDate(row.CreatedAt) ?? parseDate(row.UpdatedAt) ?? now;

      return [
        text(row.FeedbackID),
        text(row.MailboxID) || "KHONG-RO",
        plain(row.Content),
        upper(row.Status),
        upper(row.IsPublic) === "TRUE" ? "PUBLIC" : "PRIVATE",
        Boolean(parseCode(row)?.[2]),
        unitRef(row.AssignedUnitID),
        unitRef(row.OwnerUnitID) ?? unitRef(row.AssignedUnitID),
        upper(row.EscalationState),
        Number(row.EscalationCount) || 0,
        parseDate(row.DueAt),
        plain(row.SenderName),
        plain(row.SenderPhone),
        plain(row.SenderRank),
        plain(row.SenderUnit),
        createdAt,
        parseDate(row.UpdatedAt) ?? createdAt,
        parseDate(row.RespondedAt),
        resolvedAt.get(text(row.FeedbackID)) ?? null,
      ];
    })
  );

  await insertAll(
    "responses",
    ["id", "feedback_id", "user_id", "content", "created_at"],
    responses.map((row) => [
      text(row.ResponseID),
      text(row.FeedbackID),
      userRef(row.AdminID),
      plain(row.Content),
      parseDate(row.CreatedAt) ?? now,
    ])
  );

  await insertAll(
    "status_history",
    ["id", "feedback_id", "old_status", "new_status", "changed_by", "note", "created_at"],
    history.map((row) => [
      text(row.HistoryID),
      text(row.FeedbackID),
      upper(row.OldStatus),
      upper(row.NewStatus),
      userRef(row.ChangedBy),
      plain(row.Note),
      parseDate(row.CreatedAt) ?? now,
    ])
  );

  await insertAll(
    "assignment_history",
    ["id", "feedback_id", "from_unit_id", "to_unit_id", "changed_by", "note", "action", "created_at"],
    assignments.map((row) => [
      text(row.HistoryID),
      text(row.FeedbackID),
      unitRef(row.FromUnitID),
      unitRef(row.ToUnitID),
      userRef(row.ChangedBy),
      plain(row.Note),
      upper(row.Action) || "ASSIGN",
      parseDate(row.CreatedAt) ?? now,
    ])
  );

  // Đối chiếu lại bằng số liệu đọc từ cơ sở dữ liệu.
  const countBy = (rows, column) =>
    rows.reduce((counts, row) => {
      const key = upper(row[column]) || "(trống)";
      return { ...counts, [key]: (counts[key] ?? 0) + 1 };
    }, {});
  const checks = [
    ["Đơn vị", units.length, "SELECT count(*) AS n FROM units"],
    ["Tài khoản", users.length, "SELECT count(*) AS n FROM users"],
    ["Hòm thư", mailboxes.length, "SELECT count(*) AS n FROM mailboxes"],
    ["Góp ý", feedbacks.length, "SELECT count(*) AS n FROM feedbacks"],
    ["Phản hồi", responses.length, "SELECT count(*) AS n FROM responses"],
    ["Lịch sử trạng thái", history.length, "SELECT count(*) AS n FROM status_history"],
    ["Lịch sử chuyển", assignments.length, "SELECT count(*) AS n FROM assignment_history"],
    [
      "Góp ý công khai",
      feedbacks.filter((row) => upper(row.IsPublic) === "TRUE").length,
      "SELECT count(*) AS n FROM feedbacks WHERE visibility = 'PUBLIC'",
    ],
    ...Object.entries(countBy(feedbacks, "Status")).map(([status, count]) => [
      `Góp ý ${status}`,
      count,
      `SELECT count(*) AS n FROM feedbacks WHERE status = '${status.replaceAll("'", "''")}'`,
    ]),
  ];

  console.log("\nĐối chiếu (trong file / trong cơ sở dữ liệu):");
  for (const [label, expected, sql] of checks) {
    const actual = Number((await db.query(sql)).rows[0].n);
    const ok = actual === expected;
    if (!ok) failed = true;
    console.log(`  ${ok ? "OK " : "SAI"} ${label}: ${expected} / ${actual}`);
  }

  if (warnings.size) {
    console.log("\nCần xem lại:");
    for (const [message, count] of warnings) {
      console.log(`  - ${message}${count > 1 ? ` (${count} dòng)` : ""}`);
    }
  }

  if (failed) throw new Error("Số liệu không khớp.");

  await db.query(dryRun ? "ROLLBACK" : "COMMIT");
  console.log(
    dryRun ? "\nChỉ kiểm tra, chưa ghi gì." : "\nĐã chuyển xong dữ liệu."
  );
} catch (error) {
  await db.query("ROLLBACK").catch(() => {});
  console.error(`\nKhông ghi dữ liệu nào. ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.end();
}

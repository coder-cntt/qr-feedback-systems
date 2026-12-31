import { query } from "@/lib/db";
import { findSensitiveTerms } from "@/lib/sensitive-terms";
import {
  canProcess,
  IS_OPEN,
  isOpenStatus,
  requireOperator,
  text,
  toIso,
  upper,
  type Actor,
  type Input,
} from "./common";
import { AppError } from "./errors";
import { getSettings } from "./settings";

function readPaging(input: Input, defaultSize: number) {
  const page = Math.max(1, Math.floor(Number(input.page) || 1));
  const pageSize = Math.min(
    50,
    Math.max(1, Math.floor(Number(input.pageSize) || defaultSize))
  );

  // Chặn số trang quá lớn làm tràn kiểu số của cơ sở dữ liệu.
  return { page: Math.min(page, 1_000_000), pageSize };
}

type ResponseJson = {
  id: string;
  content: string;
  publicContent: string;
  createdAt: string;
};

const RESPONSES_JSON = `
  COALESCE((
    SELECT json_agg(json_build_object(
             'id', r.id, 'content', r.content,
             'publicContent', COALESCE(r.public_content, r.content),
             'createdAt', r.created_at)
             ORDER BY r.created_at, r.id)
      FROM responses r WHERE r.feedback_id = f.id
  ), '[]') AS responses`;

/** Chỉ người gửi, có mã đầy đủ, mới được đọc nguyên văn. */
function toResponses(responses: ResponseJson[], original: boolean) {
  return responses.map((item) => ({
    responseId: item.id,
    content: original ? item.content : item.publicContent,
    createdAt: toIso(item.createdAt),
  }));
}

/**
 * Tra cứu bằng mã. Nội dung và phản hồi chỉ được trả khi góp ý đã công khai,
 * hoặc mã có đuôi ngẫu nhiên và góp ý đã xử lý xong.
 */
export async function getFeedbackById(input: Input) {
  const code = upper(input.feedbackId).replace(/\s+/g, "");

  if (!code) throw new AppError("INVALID_INPUT", "Vui lòng nhập FeedbackID.");
  if (code.length > 200) {
    throw new AppError("INVALID_INPUT", "FeedbackID không hợp lệ.");
  }

  const rows = await query<{
    id: string;
    mailboxId: string;
    content: string;
    publicContent: string;
    status: string;
    visibility: string;
    hasSecret: boolean;
    createdAt: Date;
    updatedAt: Date;
    responses: ResponseJson[];
  }>(
    `SELECT f.id, f.mailbox_id AS "mailboxId", f.content,
            COALESCE(f.public_content, f.content) AS "publicContent",
            f.status, f.visibility, f.has_secret AS "hasSecret", f.created_at AS "createdAt",
            f.updated_at AS "updatedAt", ${RESPONSES_JSON}
       FROM feedbacks f WHERE upper(f.id) = $1`,
    [code]
  );
  const feedback = rows[0];

  if (!feedback) {
    throw new AppError(
      "NOT_FOUND",
      "Không tìm thấy góp ý với mã tra cứu này."
    );
  }

  const isPublic =
    feedback.status === "RESOLVED" && feedback.visibility === "PUBLIC";
  const canViewContent =
    isPublic || (feedback.hasSecret && !isOpenStatus(feedback.status));
  const responses = canViewContent
    ? toResponses(feedback.responses, feedback.hasSecret)
    : [];

  return {
    success: true,
    feedback: {
      feedbackId: feedback.id,
      mailboxId: feedback.mailboxId,
      isPublic,
      hasSecret: feedback.hasSecret,
      canViewContent,
      content: !canViewContent
        ? ""
        : feedback.hasSecret
          ? feedback.content
          : feedback.publicContent,
      status: feedback.status,
      createdAt: toIso(feedback.createdAt),
      updatedAt: toIso(feedback.updatedAt),
      respondedAt: responses.at(-1)?.createdAt ?? null,
      responses,
    },
  };
}

// Tìm kiếm cũng chỉ trên bản công khai, để không dò ra phần đã che.
const PUBLIC_CONTENT = "COALESCE(f.public_content, f.content)";
const IS_PUBLIC = "f.visibility = 'PUBLIC' AND f.status = 'RESOLVED'";

export async function listPublicResolvedFeedbacks(input: Input) {
  const { page, pageSize } = readPaging(input, 9);
  const values: unknown[] = [];
  const where = [IS_PUBLIC];
  const mailboxId = text(input.mailboxId);
  const keyword = text(input.keyword).toLowerCase();

  if (mailboxId) where.push(`f.mailbox_id = $${values.push(mailboxId)}`);
  if (keyword) {
    where.push(
      `strpos(lower(m.name || ' ' || ${PUBLIC_CONTENT}), $${values.push(keyword)}) > 0`
    );
  }

  const from = `FROM feedbacks f JOIN mailboxes m ON m.id = f.mailbox_id
                WHERE ${where.join(" AND ")}`;

  const [stats, count, items] = await Promise.all([
    query(
      `SELECT count(*)::int AS "resolvedPublicCount",
              count(DISTINCT f.mailbox_id)::int AS "mailboxCount"
         FROM feedbacks f WHERE ${IS_PUBLIC}`
    ),
    query<{ total: number }>(`SELECT count(*)::int AS total ${from}`, values),
    query<{
      mailboxName: string;
      location: string;
      content: string;
      createdAt: Date;
      resolvedAt: Date;
      responses: ResponseJson[];
    }>(
      `SELECT m.name AS "mailboxName", m.location,
              ${PUBLIC_CONTENT} AS content, f.created_at AS "createdAt",
              COALESCE(f.resolved_at, f.responded_at, f.updated_at) AS "resolvedAt",
              ${RESPONSES_JSON}
         ${from}
        ORDER BY COALESCE(f.responded_at, f.updated_at) DESC, f.id
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, (page - 1) * pageSize]
    ),
  ]);
  const total = count[0].total;

  return {
    success: true,
    stats: stats[0],
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
    items: items.map((item) => ({
      ...item,
      createdAt: toIso(item.createdAt),
      resolvedAt: toIso(item.resolvedAt),
      responses: toResponses(item.responses, false),
    })),
  };
}

/**
 * Điều kiện của từng bộ lọc nhanh. $1: người xem là ADMIN, $2: đơn vị của họ.
 * OVERDUE lọc mọi đơn vị, còn số đếm của STAFF chỉ tính đơn vị mình.
 */
const VIEWS: Record<string, string> = {
  OVERDUE: `f.${IS_OPEN} AND f.due_at < now()`,
  PENDING: `f.${IS_OPEN} AND f.escalation_state = 'PENDING'
            AND ($1::boolean OR f.assigned_unit_id = $2::text)`,
  ADMIN_REVIEW: `f.${IS_OPEN} AND f.escalation_state = 'ADMIN_REVIEW'`,
  ESCALATED: `f.${IS_OPEN} AND f.escalation_state IN ('PENDING', 'ACCEPTED', 'ADMIN_REVIEW')
              AND ($1::boolean OR f.owner_unit_id = $2::text)`,
  APPROVAL: `f.visibility = 'PENDING' AND ($1::boolean OR f.assigned_unit_id = $2::text)`,
};

async function getStats(actor: Actor) {
  const count = (condition: string) =>
    `count(*) FILTER (WHERE ${condition})::int`;
  const [byStatus, open, approval] = await Promise.all([
    query<{ status: string; count: number }>(
      "SELECT status, count(*)::int AS count FROM feedbacks GROUP BY status"
    ),
    // Chỉ đọc góp ý chưa xử lý xong, thường là phần nhỏ của bảng.
    query(
      `SELECT ${count("f.assigned_unit_id IS NULL")} AS "UNASSIGNED",
              ${count("f.assigned_unit_id = $2::text")} AS "MY_UNIT_OPEN",
              ${count("f.assigned_unit_id = $2::text AND f.status = 'NEW'")} AS "MY_UNIT_NEW",
              ${count("f.assigned_unit_id = $2::text AND f.status = 'IN_PROGRESS'")} AS "MY_UNIT_IN_PROGRESS",
              ${count("f.due_at < now() AND ($1::boolean OR f.assigned_unit_id = $2::text)")} AS "OVERDUE",
              ${count(VIEWS.PENDING)} AS "PENDING",
              ${count(VIEWS.ADMIN_REVIEW)} AS "ADMIN_REVIEW",
              ${count(VIEWS.ESCALATED)} AS "ESCALATED"
         FROM feedbacks f WHERE f.${IS_OPEN}`,
      [actor.role === "ADMIN", actor.unitId]
    ),
    query(
      `SELECT count(*)::int AS "APPROVAL" FROM feedbacks f WHERE ${VIEWS.APPROVAL}`,
      [actor.role === "ADMIN", actor.unitId]
    ),
  ]);
  const statuses = { NEW: 0, RECEIVED: 0, IN_PROGRESS: 0, RESOLVED: 0, REJECTED: 0 };

  for (const row of byStatus) {
    statuses[row.status as keyof typeof statuses] = row.count;
  }

  return {
    total: byStatus.reduce((sum, row) => sum + row.count, 0),
    ...statuses,
    ...open[0],
    ...approval[0],
  };
}

async function getUnitName(unitId: string): Promise<string> {
  if (!unitId) return "";

  const rows = await query<{ name: string }>(
    "SELECT name FROM units WHERE id = $1",
    [unitId]
  );

  return rows[0]?.name ?? "";
}

type ListRow = {
  assignedUnitId: string;
  escalationState: string;
  status: string;
  visibility: string;
  dueAt: Date | null;
} & Record<string, unknown>;

const LIST_COLUMNS = `
  f.id AS "feedbackId", f.mailbox_id AS "mailboxId",
  m.name AS "mailboxName", m.location,
  COALESCE(f.assigned_unit_id, '') AS "assignedUnitId",
  COALESCE(au.name, '') AS "assignedUnitName",
  COALESCE(ou.name, '') AS "ownerUnitName",
  f.escalation_state AS "escalationState", f.due_at AS "dueAt",
  f.content, f.status, f.visibility,
  f.created_at AS "createdAt", f.updated_at AS "updatedAt",
  f.responded_at AS "respondedAt"`;

const LIST_JOINS = `
  JOIN mailboxes m ON m.id = f.mailbox_id
  LEFT JOIN units au ON au.id = f.assigned_unit_id
  LEFT JOIN units ou ON ou.id = f.owner_unit_id`;

function toListItem<T extends ListRow>(row: T, actor: Actor) {
  return {
    ...row,
    dueAt: isOpenStatus(row.status) ? row.dueAt : null,
    isPublic: row.visibility === "PUBLIC",
    canProcess: canProcess(actor, row.assignedUnitId, row.escalationState),
  };
}

export async function listAdminFeedbacks(input: Input) {
  const { page, pageSize } = readPaging(input, 10);
  const status = upper(input.status);
  const view = upper(input.view);
  const unitId = upper(input.unitId);
  const mailboxId = text(input.mailboxId);
  const keyword = text(input.keyword).toLowerCase();

  if (view && !Object.hasOwn(VIEWS, view)) {
    throw new AppError("INVALID_INPUT", "Bộ lọc không hợp lệ.");
  }

  if (
    status &&
    !["NEW", "RECEIVED", "IN_PROGRESS", "RESOLVED", "REJECTED"].includes(status)
  ) {
    throw new AppError("INVALID_INPUT", "Trạng thái lọc không hợp lệ.");
  }

  const actor = await requireOperator(input.actorUserId);
  // Hai tham số đầu luôn có mặt vì các bộ lọc nhanh dùng chung.
  const values: unknown[] = [actor.role === "ADMIN", actor.unitId];
  const where = ["($1::boolean IS NOT NULL AND $2::text IS NOT NULL)"];

  if (status) where.push(`f.status = $${values.push(status)}`);
  if (mailboxId) where.push(`f.mailbox_id = $${values.push(mailboxId)}`);
  if (unitId === "NONE") {
    where.push("f.assigned_unit_id IS NULL");
  } else if (unitId === "MINE") {
    where.push("f.assigned_unit_id = $2::text");
  } else if (unitId) {
    where.push(`f.assigned_unit_id = $${values.push(unitId)}`);
  }
  if (view) where.push(VIEWS[view]);
  if (keyword) {
    where.push(
      `strpos(lower(concat_ws(' ', f.id, f.mailbox_id, m.name, f.content)), $${values.push(keyword)}) > 0`
    );
  }

  const condition = where.join(" AND ");

  const [stats, unitName, count, items] = await Promise.all([
    getStats(actor),
    getUnitName(actor.unitId),
    query<{ total: number }>(
      `SELECT count(*)::int AS total FROM feedbacks f
       ${keyword ? "JOIN mailboxes m ON m.id = f.mailbox_id" : ""}
       WHERE ${condition}`,
      values
    ),
    query<ListRow & { publicTexts: string[] | null }>(
      // Chỉ đọc phản hồi của góp ý đang hoặc sắp công khai.
      `SELECT ${LIST_COLUMNS},
              CASE WHEN f.visibility <> 'PRIVATE' THEN
                ARRAY(SELECT COALESCE(r.public_content, r.content)
                        FROM responses r WHERE r.feedback_id = f.id)
                  || COALESCE(f.public_content, f.content)
              END AS "publicTexts"
         FROM feedbacks f ${LIST_JOINS}
        WHERE ${condition}
        ORDER BY f.created_at DESC, f.id
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, (page - 1) * pageSize]
    ),
  ]);
  const total = count[0].total;

  return {
    success: true,
    viewer: { role: actor.role, unitId: actor.unitId, unitName },
    stats,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
    items: items.map(({ publicTexts, ...item }) => ({
      ...toListItem(item, actor),
      needsCare: findSensitiveTerms(publicTexts ?? []).length > 0,
    })),
  };
}

export async function getAdminFeedbackDetail(input: Input) {
  const feedbackId = text(input.feedbackId);

  if (!feedbackId) throw new AppError("INVALID_INPUT", "Thiếu FeedbackID.");

  const actor = await requireOperator(input.actorUserId);
  const unknownUser = "'Người quản trị'";

  const [feedbacks, responses, history, assignments, settings] = await Promise.all([
    query<
      ListRow & {
        assignedUnitType: string | null;
        publicContent: string | null;
        senderName: string;
        senderPhone: string;
        senderRank: string;
        senderUnit: string;
      }
    >(
      `SELECT ${LIST_COLUMNS}, m.description, au.type AS "assignedUnitType",
              f.public_content AS "publicContent",
              f.sender_name AS "senderName", f.sender_phone AS "senderPhone",
              f.sender_rank AS "senderRank", f.sender_unit AS "senderUnit"
         FROM feedbacks f ${LIST_JOINS} WHERE f.id = $1`,
      [feedbackId]
    ),
    query(
      `SELECT r.id AS "responseId", r.feedback_id AS "feedbackId",
              COALESCE(r.user_id, '') AS "adminId",
              COALESCE(u.full_name, ${unknownUser}) AS "adminName",
              r.content, r.public_content AS "publicContent", r.created_at AS "createdAt"
         FROM responses r LEFT JOIN users u ON u.id = r.user_id
        WHERE r.feedback_id = $1 ORDER BY r.created_at, r.id`,
      [feedbackId]
    ),
    query(
      `SELECT h.id AS "historyId", h.old_status AS "oldStatus", h.new_status AS "newStatus",
              COALESCE(h.changed_by, '') AS "changedBy",
              COALESCE(u.full_name, ${unknownUser}) AS "changedByName",
              h.note, h.created_at AS "createdAt"
         FROM status_history h LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.feedback_id = $1 ORDER BY h.created_at, h.id`,
      [feedbackId]
    ),
    query(
      `SELECT a.id AS "historyId", a.action,
              COALESCE(fu.name, '') AS "fromUnitName", COALESCE(tu.name, '') AS "toUnitName",
              COALESCE(u.full_name, ${unknownUser}) AS "changedByName",
              a.note, a.created_at AS "createdAt"
         FROM assignment_history a
         LEFT JOIN units fu ON fu.id = a.from_unit_id
         LEFT JOIN units tu ON tu.id = a.to_unit_id
         LEFT JOIN users u ON u.id = a.changed_by
        WHERE a.feedback_id = $1 ORDER BY a.created_at, a.id`,
      [feedbackId]
    ),
    getSettings(),
  ]);

  if (!feedbacks[0]) throw new AppError("NOT_FOUND", "Không tìm thấy góp ý.");

  const {
    assignedUnitType,
    senderName,
    senderPhone,
    senderRank,
    senderUnit,
    ...row
  } = feedbacks[0];
  const isMine = actor.unitId !== "" && actor.unitId === row.assignedUnitId;
  const isOpen = isOpenStatus(row.status);

  return {
    success: true,
    feedback: {
      ...toListItem(row, actor),
      canPublish:
        actor.role === "ADMIN" || !settings.requirePublishApproval,
      canAssign: actor.role === "ADMIN",
      canEscalate:
        isOpen &&
        isMine &&
        ["", "RETURNED"].includes(row.escalationState) &&
        assignedUnitType === "UNIT",
      canRespondEscalation:
        isOpen && isMine && row.escalationState === "PENDING",
    },
    responses,
    history,
    assignments,
    // Thông tin người gửi chỉ trả cho tài khoản ADMIN.
    sender:
      actor.role === "ADMIN"
        ? {
            name: senderName,
            phone: senderPhone,
            rank: senderRank,
            unit: senderUnit,
          }
        : null,
  };
}

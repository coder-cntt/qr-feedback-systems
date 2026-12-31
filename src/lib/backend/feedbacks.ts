import { randomInt } from "node:crypto";

import { withTransaction, type Db } from "@/lib/db";
import { findSensitiveTerms } from "@/lib/sensitive-terms";
import {
  addStatusHistory,
  assertMax,
  isOpenStatus,
  lockFeedback,
  requireOperator,
  requireProcessor,
  text,
  UNIT_DEADLINE,
  upper,
  type Input,
} from "./common";
import { AppError } from "./errors";
import { getSettings } from "./settings";

// Bỏ các ký tự dễ nhầm: 0, 1, I, L, O.
const SECRET_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Đuôi ngẫu nhiên 8 ký tự để người khác không đoán được mã tra cứu. */
function createSecret(): string {
  return Array.from({ length: 8 }, () =>
    SECRET_ALPHABET.charAt(randomInt(SECRET_ALPHABET.length))
  ).join("");
}

export async function createFeedback(input: Input) {
  const mailboxId = text(input.mailboxId);
  const content = text(input.content);

  if (!mailboxId) throw new AppError("INVALID_INPUT", "Thiếu mã hộp thư.");
  if (!content) {
    throw new AppError("INVALID_INPUT", "Vui lòng nhập nội dung góp ý.");
  }

  assertMax(content, 5000, "Nội dung góp ý không được vượt quá 5000 ký tự.");

  const { codePrefix } = await getSettings();

  return withTransaction(async (tx) => {
    // Khóa dòng hòm thư nên hai góp ý cùng lúc không trùng số thứ tự.
    const { rows } = await tx.query<{
      status: string;
      sequence: number;
      unitId: string | null;
    }>(
      `UPDATE mailboxes m SET last_sequence = last_sequence + 1
        WHERE id = $1
       RETURNING status, last_sequence AS sequence,
         -- Đơn vị ngừng hoạt động không nhận góp ý mới.
         (SELECT u.id FROM units u WHERE u.id = m.unit_id AND u.status = 'ACTIVE') AS "unitId"`,
      [mailboxId]
    );
    const mailbox = rows[0];

    if (!mailbox) throw new AppError("NOT_FOUND", "Hộp thư không tồn tại.");

    if (mailbox.status !== "ACTIVE") {
      throw new AppError("CONFLICT", "Hộp thư hiện không tiếp nhận góp ý.");
    }

    const feedbackId = [
      codePrefix,
      mailboxId,
      String(mailbox.sequence).padStart(6, "0"),
      createSecret(),
    ].join("-");

    const inserted = await tx.query<{ createdAt: Date }>(
      `INSERT INTO feedbacks (id, mailbox_id, content, assigned_unit_id, owner_unit_id,
         due_at, sender_name, sender_phone, sender_rank, sender_unit)
       VALUES ($1, $2, $3, $4, $4, now() + ${UNIT_DEADLINE}, $5, $6, $7, $8)
       RETURNING created_at AS "createdAt"`,
      [
        feedbackId,
        mailboxId,
        content,
        mailbox.unitId,
        text(input.senderName).slice(0, 100),
        text(input.senderPhone).slice(0, 20),
        text(input.senderRank).slice(0, 50),
        text(input.senderUnit).slice(0, 100),
      ]
    );

    return {
      success: true,
      message: "Gửi góp ý thành công.",
      feedbackId,
      status: "NEW",
      createdAt: inserted.rows[0].createdAt.toISOString(),
    };
  });
}

export async function addResponse(input: Input) {
  const content = text(input.content);

  if (!content) {
    throw new AppError("INVALID_INPUT", "Vui lòng nhập nội dung phản hồi.");
  }

  assertMax(content, 5000, "Nội dung phản hồi không được vượt quá 5000 ký tự.");

  const { requirePublishApproval } = await getSettings();

  return withTransaction(async (tx) => {
    const actor = await requireOperator(input.actorUserId, tx);
    const feedback = await lockFeedback(tx, input.feedbackId);

    requireProcessor(
      actor,
      feedback.assignedUnitId,
      feedback.escalationState
    );

    // Phản hồi mới của STAFF, hoặc có cụm từ cần che, phải được duyệt lại
    // trước khi hiện trên trang công khai.
    const needsReview =
      feedback.visibility === "PUBLIC" &&
      ((actor.role !== "ADMIN" && requirePublishApproval) ||
        findSensitiveTerms([content]).length > 0);

    const { rows } = await tx.query<{ id: string; createdAt: Date }>(
      `INSERT INTO responses (id, feedback_id, user_id, content)
       VALUES (gen_random_uuid()::text, $1, $2, $3)
       RETURNING id, created_at AS "createdAt"`,
      [feedback.id, actor.userId, content]
    );

    await tx.query(
      `UPDATE feedbacks SET updated_at = now(), responded_at = now(),
              visibility = $2 WHERE id = $1`,
      [feedback.id, needsReview ? "PENDING" : feedback.visibility]
    );

    return {
      success: true,
      message: needsReview
        ? "Đã gửi phản hồi. Góp ý tạm ẩn khỏi trang công khai cho đến khi phản hồi mới được duyệt."
        : "Gửi phản hồi thành công.",
      responseId: rows[0].id,
      feedbackId: feedback.id,
      createdAt: rows[0].createdAt.toISOString(),
      needsReview,
    };
  });
}

export function updateFeedbackStatus(input: Input) {
  const newStatus = upper(input.newStatus);
  const note = text(input.note);

  if (!["NEW", "IN_PROGRESS", "RESOLVED", "REJECTED"].includes(newStatus)) {
    throw new AppError("INVALID_INPUT", "Trạng thái góp ý không hợp lệ.");
  }

  assertMax(note, 1000, "Ghi chú không được vượt quá 1000 ký tự.");

  return withTransaction(async (tx) => {
    const actor = await requireOperator(input.actorUserId, tx);
    const feedback = await lockFeedback(tx, input.feedbackId);

    requireProcessor(
      actor,
      feedback.assignedUnitId,
      feedback.escalationState
    );

    const oldStatus = feedback.status;
    const result = { success: true, feedbackId: feedback.id, oldStatus, newStatus };

    if (oldStatus === newStatus) {
      return {
        ...result,
        message: "Góp ý đang ở trạng thái này.",
        historyId: null,
        updatedAt: feedback.updatedAt.toISOString(),
        changed: false,
      };
    }

    const historyId = await addStatusHistory(tx, {
      feedbackId: feedback.id,
      oldStatus,
      newStatus,
      changedBy: actor.userId,
      note,
    });

    // Mở lại góp ý đã đóng thì tính lại thời hạn.
    const reopened = !isOpenStatus(oldStatus) && isOpenStatus(newStatus);

    const { rows } = await tx.query<{ updatedAt: Date }>(
      `UPDATE feedbacks SET status = $2, updated_at = now(),
              due_at = CASE WHEN $3 THEN now() + ${UNIT_DEADLINE} ELSE due_at END,
              resolved_at = CASE WHEN $2 = 'RESOLVED' THEN now() ELSE resolved_at END
        WHERE id = $1 RETURNING updated_at AS "updatedAt"`,
      [feedback.id, newStatus, reopened]
    );

    return {
      ...result,
      message: "Cập nhật trạng thái thành công.",
      historyId,
      updatedAt: rows[0].updatedAt.toISOString(),
      changed: true,
    };
  });
}

function readPublicText(value: unknown, label: string): string {
  const content = text(value);

  if (!content) {
    throw new AppError("INVALID_INPUT", `${label} không được để trống.`);
  }

  assertMax(content, 5000, `${label} không được vượt quá 5000 ký tự.`);

  return content;
}

/**
 * Lưu bản công khai mà người duyệt đã đọc. Phải có đủ mọi phản hồi, để không
 * công khai nhầm phản hồi vừa được thêm trong lúc đang duyệt.
 */
async function savePublicVersion(
  tx: Db,
  feedbackId: string,
  input: Input
): Promise<void> {
  const content = readPublicText(input.publicContent, "Nội dung công khai");
  const reviewed = new Map(
    (Array.isArray(input.publicResponses) ? input.publicResponses : []).map(
      (item: Input) => [
        text(item?.responseId),
        readPublicText(item?.content, "Phản hồi công khai"),
      ]
    )
  );
  const { rows } = await tx.query<{ id: string }>(
    "SELECT id FROM responses WHERE feedback_id = $1",
    [feedbackId]
  );

  if (
    rows.length !== reviewed.size ||
    rows.some((row) => !reviewed.has(row.id))
  ) {
    throw new AppError(
      "CONFLICT",
      "Góp ý vừa có phản hồi mới. Hãy đóng bản xem trước và duyệt lại."
    );
  }

  const terms = findSensitiveTerms([content, ...reviewed.values()]);

  if (terms.length > 0 && input.confirmSensitive !== true) {
    throw new AppError(
      "INVALID_INPUT",
      `Bản công khai còn cụm từ cần xem lại: ${terms.join(", ")}. Hãy che đi hoặc xác nhận vẫn công khai.`
    );
  }

  // Giống nguyên văn thì để NULL.
  await tx.query(
    "UPDATE feedbacks SET public_content = NULLIF($2, content) WHERE id = $1",
    [feedbackId, content]
  );
  await tx.query(
    `UPDATE responses r SET public_content = NULLIF(v.content, r.content)
       FROM unnest($1::text[], $2::text[]) AS v (id, content)
      WHERE r.id = v.id`,
    [[...reviewed.keys()], [...reviewed.values()]]
  );
}

/**
 * Người được quyền công khai phải gửi kèm bản công khai đã xem lại.
 * STAFF chỉ gửi đề nghị, trừ khi ADMIN đã tắt bước duyệt trong Cài đặt.
 */
export async function updateFeedbackVisibility(input: Input) {
  const { isPublic } = input;

  if (typeof isPublic !== "boolean") {
    throw new AppError("INVALID_INPUT", "Trạng thái công khai không hợp lệ.");
  }

  const { requirePublishApproval } = await getSettings();

  return withTransaction(async (tx) => {
    const actor = await requireOperator(input.actorUserId, tx);
    const feedback = await lockFeedback(tx, input.feedbackId);

    requireProcessor(
      actor,
      feedback.assignedUnitId,
      feedback.escalationState
    );

    const canPublish = actor.role === "ADMIN" || !requirePublishApproval;
    const visibility = !isPublic
      ? "PRIVATE"
      : canPublish || feedback.visibility === "PUBLIC"
        ? "PUBLIC"
        : "PENDING";
    const changed = visibility !== feedback.visibility;

    if (isPublic && canPublish) {
      await savePublicVersion(tx, feedback.id, input);
    }

    if (changed) {
      await tx.query(
        "UPDATE feedbacks SET visibility = $2, updated_at = now() WHERE id = $1",
        [feedback.id, visibility]
      );
    }

    const messages = {
      PUBLIC: changed ? "Đã công khai góp ý." : "Đã cập nhật bản công khai.",
      PENDING: "Đã gửi ADMIN duyệt. Góp ý chưa hiện trên trang công khai.",
      PRIVATE:
        feedback.visibility === "PENDING"
          ? "Đã hủy đề nghị công khai."
          : "Đã chuyển góp ý về chế độ riêng tư.",
    };

    return {
      success: true,
      feedbackId: feedback.id,
      isPublic: visibility === "PUBLIC",
      visibility,
      changed,
      message: messages[visibility],
    };
  });
}

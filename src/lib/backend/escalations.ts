import { withTransaction, type Db } from "@/lib/db";
import {
  addStatusHistory,
  assertMax,
  DEPARTMENT_DEADLINE,
  isOpenStatus,
  lockFeedback,
  requireActiveUnit,
  requireAdmin,
  requireOperator,
  text,
  UNIT_DEADLINE,
  upper,
  type Input,
} from "./common";
import { AppError } from "./errors";

function readNote(input: Input, requiredMessage = ""): string {
  const note = text(input.note);

  assertMax(note, 1000, "Ghi chú không được vượt quá 1000 ký tự.");

  if (!note && requiredMessage) {
    throw new AppError("INVALID_INPUT", requiredMessage);
  }

  return note;
}

function requireOpen(status: string) {
  if (!isOpenStatus(status)) {
    throw new AppError(
      "CONFLICT",
      "Góp ý đã xử lý xong. Hãy chuyển về Đang xử lý trước."
    );
  }
}

async function addAssignmentHistory(
  tx: Db,
  record: {
    feedbackId: string;
    from: string;
    to: string;
    changedBy: string;
    note: string;
    action: string;
  }
) {
  await tx.query(
    `INSERT INTO assignment_history
       (id, feedback_id, from_unit_id, to_unit_id, changed_by, note, action)
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6)`,
    [
      record.feedbackId,
      record.from || null,
      record.to || null,
      record.changedBy,
      record.note,
      record.action,
    ]
  );
}

/**
 * ADMIN chuyển góp ý cho đơn vị hoặc phòng ban bất kỳ, hoặc bỏ phân công
 * (unitId rỗng). Quyết định của ADMIN kết thúc kiến nghị đang chờ.
 */
export function assignFeedbackUnit(input: Input) {
  const note = readNote(input);
  const unitId = upper(input.unitId);

  return withTransaction(async (tx) => {
    const actor = await requireAdmin(input.actorUserId, tx);
    const feedback = await lockFeedback(tx, input.feedbackId);

    if (
      unitId === feedback.assignedUnitId &&
      !["PENDING", "ADMIN_REVIEW"].includes(feedback.escalationState)
    ) {
      return {
        success: true,
        changed: false,
        message: "Góp ý đang ở đơn vị này.",
      };
    }

    const unit = unitId ? await requireActiveUnit(tx, unitId) : null;
    const isDepartment = unit?.type === "DEPARTMENT";

    await addAssignmentHistory(tx, {
      feedbackId: feedback.id,
      from: feedback.assignedUnitId,
      to: unitId,
      changedBy: actor.userId,
      note,
      action: "ASSIGN",
    });

    await tx.query(
      `UPDATE feedbacks SET assigned_unit_id = $2, owner_unit_id = $3,
              escalation_state = $4, due_at = now() + ${UNIT_DEADLINE}, updated_at = now()
        WHERE id = $1`,
      [
        feedback.id,
        unitId || null,
        // Phòng ban xử lý thay, đơn vị gốc vẫn theo dõi.
        (isDepartment ? feedback.ownerUnitId : unitId) || null,
        isDepartment ? "ACCEPTED" : "",
      ]
    );

    return {
      success: true,
      changed: true,
      message: unit
        ? `Đã chuyển góp ý cho ${unit.name}.`
        : "Đã bỏ phân công góp ý.",
    };
  });
}

/**
 * Đơn vị kiến nghị góp ý vượt thẩm quyền lên phòng ban cấp trên.
 * Lần đầu đi thẳng tới phòng ban; từ lần thứ hai ADMIN quyết định.
 */
export function escalateFeedback(input: Input) {
  const note = readNote(input, "Vui lòng nhập lý do kiến nghị.");
  const departmentId = upper(input.unitId);

  return withTransaction(async (tx) => {
    const actor = await requireOperator(input.actorUserId, tx);
    const feedback = await lockFeedback(tx, input.feedbackId);

    if (!actor.unitId || actor.unitId !== feedback.assignedUnitId) {
      throw new AppError(
        "FORBIDDEN",
        "Chỉ đơn vị đang phụ trách góp ý mới được kiến nghị."
      );
    }

    if (!["", "RETURNED"].includes(feedback.escalationState)) {
      throw new AppError("CONFLICT", "Góp ý này đã được kiến nghị.");
    }

    requireOpen(feedback.status);

    if ((await requireActiveUnit(tx, actor.unitId)).type !== "UNIT") {
      throw new AppError(
        "CONFLICT",
        "Phòng ban cấp trên không thể kiến nghị tiếp."
      );
    }

    const department = await requireActiveUnit(tx, departmentId);

    if (department.type !== "DEPARTMENT") {
      throw new AppError(
        "INVALID_INPUT",
        "Chỉ được kiến nghị lên phòng ban cấp trên."
      );
    }

    const needsAdmin = feedback.escalationCount >= 1;

    await addAssignmentHistory(tx, {
      feedbackId: feedback.id,
      from: actor.unitId,
      to: departmentId,
      changedBy: actor.userId,
      note,
      action: needsAdmin ? "ADMIN_REVIEW" : "ESCALATE",
    });

    // Người gửi thấy "Đang xử lý" khi góp ý được kiến nghị.
    if (feedback.status !== "IN_PROGRESS") {
      await addStatusHistory(tx, {
        feedbackId: feedback.id,
        oldStatus: feedback.status,
        newStatus: "IN_PROGRESS",
        changedBy: actor.userId,
        note: "Kiến nghị cấp trên",
      });
    }

    await tx.query(
      `UPDATE feedbacks SET status = 'IN_PROGRESS', assigned_unit_id = $2,
              owner_unit_id = $3, escalation_state = $4,
              escalation_count = escalation_count + 1,
              due_at = now() + ${DEPARTMENT_DEADLINE}, updated_at = now()
        WHERE id = $1`,
      [
        feedback.id,
        needsAdmin ? actor.unitId : departmentId,
        actor.unitId,
        needsAdmin ? "ADMIN_REVIEW" : "PENDING",
      ]
    );

    return {
      success: true,
      message: needsAdmin
        ? `Đây là lần kiến nghị thứ ${feedback.escalationCount + 1} nên ADMIN sẽ quyết định nơi xử lý.`
        : `Đã gửi kiến nghị tới ${department.name}.`,
    };
  });
}

/** Phòng ban tiếp nhận (ACCEPT) hoặc trả lại kèm ý kiến chỉ đạo (RETURN). */
export function respondEscalation(input: Input) {
  const decision = upper(input.decision);

  if (!["ACCEPT", "RETURN"].includes(decision)) {
    throw new AppError("INVALID_INPUT", "Lựa chọn không hợp lệ.");
  }

  const isReturn = decision === "RETURN";
  const note = readNote(
    input,
    isReturn ? "Vui lòng nhập ý kiến chỉ đạo khi trả lại đơn vị." : ""
  );

  return withTransaction(async (tx) => {
    const actor = await requireOperator(input.actorUserId, tx);
    const feedback = await lockFeedback(tx, input.feedbackId);

    if (!actor.unitId || actor.unitId !== feedback.assignedUnitId) {
      throw new AppError(
        "FORBIDDEN",
        "Kiến nghị này không gửi tới phòng ban của bạn."
      );
    }

    if (feedback.escalationState !== "PENDING") {
      throw new AppError("CONFLICT", "Kiến nghị này đã được trả lời.");
    }

    requireOpen(feedback.status);

    const owner = isReturn
      ? await requireActiveUnit(tx, feedback.ownerUnitId)
      : null;
    const toUnitId = owner ? owner.id : actor.unitId;

    await addAssignmentHistory(tx, {
      feedbackId: feedback.id,
      from: actor.unitId,
      to: toUnitId,
      changedBy: actor.userId,
      note,
      action: decision,
    });

    await tx.query(
      `UPDATE feedbacks SET assigned_unit_id = $2, escalation_state = $3,
              due_at = now() + ${UNIT_DEADLINE}, updated_at = now()
        WHERE id = $1`,
      [feedback.id, toUnitId, isReturn ? "RETURNED" : "ACCEPTED"]
    );

    return {
      success: true,
      message: owner
        ? `Đã trả lại góp ý cho ${owner.name}.`
        : "Đã tiếp nhận góp ý.",
    };
  });
}

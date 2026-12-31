import { revalidateTag } from "next/cache";

import { query } from "@/lib/db";
import { MAILBOXES_TAG, PUBLIC_FEEDBACK_TAG, SETTINGS_TAG } from "@/lib/cache-tags";
import type { Input } from "./common";
import { toErrorResult } from "./errors";
import * as escalations from "./escalations";
import * as queries from "./feedback-queries";
import * as feedbacks from "./feedbacks";
import * as mailboxes from "./mailboxes";
import * as rateLimits from "./rate-limits";
import * as settings from "./settings";
import * as units from "./units";
import * as users from "./users";

async function ping() {
  // Đọc bảng settings để phát hiện luôn trường hợp chưa chạy migration.
  await query("SELECT 1 FROM settings");

  return { success: true, message: "Database connection successful." };
}

const HANDLERS = {
  ping,
  getMailboxById: mailboxes.getMailboxById,
  listAdminMailboxes: mailboxes.listAdminMailboxes,
  createMailbox: mailboxes.createMailbox,
  updateMailbox: mailboxes.updateMailbox,
  createFeedback: feedbacks.createFeedback,
  addResponse: feedbacks.addResponse,
  updateFeedbackStatus: feedbacks.updateFeedbackStatus,
  updateFeedbackVisibility: feedbacks.updateFeedbackVisibility,
  getFeedbackById: queries.getFeedbackById,
  listPublicResolvedFeedbacks: queries.listPublicResolvedFeedbacks,
  listAdminFeedbacks: queries.listAdminFeedbacks,
  getAdminFeedbackDetail: queries.getAdminFeedbackDetail,
  getUserAuthRecord: users.getUserAuthRecord,
  listUsers: users.listUsers,
  createStaff: users.createStaff,
  resetUserPassword: users.resetUserPassword,
  updateUserStatus: users.updateUserStatus,
  listUnits: units.listUnits,
  createUnit: units.createUnit,
  updateUnit: units.updateUnit,
  updateUserUnit: units.updateUserUnit,
  assignFeedbackUnit: escalations.assignFeedbackUnit,
  escalateFeedback: escalations.escalateFeedback,
  respondEscalation: escalations.respondEscalation,
  checkLoginRateLimit: rateLimits.checkLoginRateLimit,
  recordLoginFailure: rateLimits.recordLoginFailure,
  clearLoginFailures: rateLimits.clearLoginFailures,
  consumeFeedbackRateLimit: rateLimits.consumeFeedbackRateLimit,
  consumeFeedbackLookupRateLimit: rateLimits.consumeFeedbackLookupRateLimit,
  getAdminSettings: settings.getAdminSettings,
  updateSettings: settings.updateSettings,
} satisfies Record<string, (input: Input) => Promise<{ success: boolean }>>;

export type Action = keyof typeof HANDLERS;

/** Cache công khai cần bỏ ngay sau khi thao tác thành công. */
const INVALIDATES: Partial<Record<Action, string[]>> = {
  updateFeedbackStatus: [PUBLIC_FEEDBACK_TAG],
  updateFeedbackVisibility: [PUBLIC_FEEDBACK_TAG],
  addResponse: [PUBLIC_FEEDBACK_TAG],
  escalateFeedback: [PUBLIC_FEEDBACK_TAG],
  createMailbox: [MAILBOXES_TAG],
  updateMailbox: [MAILBOXES_TAG, PUBLIC_FEEDBACK_TAG],
  updateUnit: [MAILBOXES_TAG],
  updateSettings: [SETTINGS_TAG, MAILBOXES_TAG],
};

/**
 * Điểm vào duy nhất của mọi thao tác dữ liệu. Lỗi nghiệp vụ được trả về dạng
 * { success: false, errorCode, message } thay vì ném ra.
 */
export async function callBackend<T>(
  action: Action,
  data: Input = {}
): Promise<T> {
  try {
    const result = await HANDLERS[action](data);

    if (result.success) {
      for (const tag of INVALIDATES[action] ?? []) {
        revalidateTag(tag, { expire: 0 });
      }
    }

    return result as T;
  } catch (error) {
    return toErrorResult(error) as T;
  }
}

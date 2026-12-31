import { revalidateTag } from "next/cache";

import { callAppsScript } from "@/lib/app-script";
import { MAILBOXES_TAG, PUBLIC_FEEDBACK_TAG, SETTINGS_TAG } from "@/lib/cache-tags";

/** Cache công khai cần bỏ ngay sau khi thao tác thành công. */
const INVALIDATES: Record<string, string[]> = {
  updateFeedbackStatus: [PUBLIC_FEEDBACK_TAG],
  updateFeedbackVisibility: [PUBLIC_FEEDBACK_TAG],
  reviewFeedbackVisibility: [PUBLIC_FEEDBACK_TAG],
  addResponse: [PUBLIC_FEEDBACK_TAG],
  escalateFeedback: [PUBLIC_FEEDBACK_TAG],
  createMailbox: [MAILBOXES_TAG],
  updateMailbox: [MAILBOXES_TAG, PUBLIC_FEEDBACK_TAG],
  updateUnit: [MAILBOXES_TAG],
  updateSettings: [SETTINGS_TAG, MAILBOXES_TAG],
};

/**
 * Điểm vào duy nhất của mọi thao tác dữ liệu. Lỗi nghiệp vụ được trả về dạng
 * { success: false, errorCode, message }; chỉ ném lỗi khi mất kết nối.
 */
export async function callBackend<T>(
  action: string,
  data: Record<string, unknown> = {}
): Promise<T> {
  const result = await callAppsScript<{
    success?: boolean;
    errorCode?: string;
    message?: string;
  }>(action, data);

  if (result.success) {
    for (const tag of INVALIDATES[action] ?? []) {
      revalidateTag(tag, { expire: 0 });
    }
  }

  // Apps Script vẫn chạy bản Code.gs cũ nên chưa có chức năng này.
  if (result.success === false && result.message === "Unsupported action.") {
    return {
      success: false,
      errorCode: "SETUP_REQUIRED",
      message:
        "Chức năng này cần bản Code.gs mới. Hãy chép Code.gs vào Apps Script và triển khai New version.",
    } as T;
  }

  return result as T;
}

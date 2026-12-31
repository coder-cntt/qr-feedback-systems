import { cacheLife, cacheTag } from "next/cache";

import { listPublicResolvedFeedbacks } from "@/lib/backend/feedback-queries";
import { listActiveMailboxes } from "@/lib/backend/mailboxes";
import { getSettings, type Settings } from "@/lib/backend/settings";
import { MAILBOXES_TAG, PUBLIC_FEEDBACK_TAG, SETTINGS_TAG } from "@/lib/cache-tags";

/*
 * Cache phía máy chủ, dùng chung cho mọi người nên CHỈ chứa dữ liệu công khai.
 * callBackend() bỏ cache ngay khi dữ liệu liên quan thay đổi.
 */

export type PublicMailbox = {
  mailboxId: string;
  name: string;
  description: string;
  location: string;
  unitName: string;
};

export type PublicFeedbackResult = Awaited<
  ReturnType<typeof listPublicResolvedFeedbacks>
>;

export async function getCachedSettings(): Promise<Settings> {
  "use cache: remote";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");

  return getSettings();
}

export async function getCachedMailboxes(): Promise<PublicMailbox[]> {
  "use cache: remote";
  cacheTag(MAILBOXES_TAG);
  cacheLife("hours");

  return (await listActiveMailboxes()) as PublicMailbox[];
}

async function getCachedPage(
  mailboxId: string,
  page: number,
  pageSize: number
): Promise<PublicFeedbackResult> {
  "use cache: remote";
  cacheTag(PUBLIC_FEEDBACK_TAG);
  cacheLife({ stale: 30, revalidate: 300, expire: 3600 });

  return listPublicResolvedFeedbacks({ mailboxId, page, pageSize });
}

/**
 * Chỉ cache các trang thường xem. Từ khóa và mã hòm thư lạ do người dùng nhập
 * có vô số giá trị nên đọc thẳng, tránh làm đầy bộ nhớ.
 */
export async function getPublicFeedback(params: {
  mailboxId: string;
  keyword: string;
  page: number;
  pageSize: number;
}): Promise<PublicFeedbackResult> {
  const { mailboxId, keyword, page, pageSize } = params;
  const cacheable =
    !keyword &&
    page <= 20 &&
    [1, 5, 10].includes(pageSize) &&
    (!mailboxId ||
      (await getCachedMailboxes()).some((item) => item.mailboxId === mailboxId));

  return cacheable
    ? getCachedPage(mailboxId, page, pageSize)
    : listPublicResolvedFeedbacks({ mailboxId, keyword, page, pageSize });
}

import { cacheLife, cacheTag } from "next/cache";

import { callBackend } from "@/lib/backend";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";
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

export type PublicFeedbackResult = {
  success: boolean;
  stats: { resolvedPublicCount: number; mailboxCount: number };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  items: {
    mailboxName: string;
    location: string;
    content: string;
    createdAt: string | null;
    responses: {
      responseId: string;
      content: string;
      createdAt: string | null;
    }[];
    responseContent: string;
    resolvedAt: string | null;
  }[];
};

async function listPublicResolvedFeedbacks(params: {
  mailboxId: string;
  keyword?: string;
  page: number;
  pageSize: number;
}): Promise<PublicFeedbackResult> {
  const result = await callBackend<PublicFeedbackResult>(
    "listPublicResolvedFeedbacks",
    params
  );

  // Ném lỗi để kết quả hỏng không bị giữ trong cache.
  if (!result.success) throw new Error("Unable to list public feedback.");

  return result;
}

export async function getCachedSettings(): Promise<Settings> {
  "use cache: remote";
  cacheTag(SETTINGS_TAG);

  const result = await callBackend<{ settings?: Settings }>("getPublicSettings");

  // Bản Code.gs cũ chưa có cài đặt: sớm hỏi lại.
  if (result.settings) cacheLife("hours");
  else cacheLife("minutes");

  return result.settings ?? DEFAULT_SETTINGS;
}

export async function getCachedMailboxes(): Promise<PublicMailbox[]> {
  "use cache: remote";
  cacheTag(MAILBOXES_TAG);
  // Google Sheets có thể được sửa tay nên không giữ quá lâu.
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });

  const result = await callBackend<PublicMailbox[]>("listActiveMailboxes");

  if (!Array.isArray(result)) throw new Error("Unable to list mailboxes.");

  return result;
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

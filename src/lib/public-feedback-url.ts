// Số góp ý trong mỗi cột và mỗi trang của một hòm thư.
export const COLUMN_SIZE = 5;
export const DETAIL_SIZE = 10;

/** Dùng chung cho máy chủ và trình duyệt để khớp khóa cache. */
export function publicFeedbackUrl(
  mailboxId: string,
  keyword: string,
  page: number,
  pageSize: number
): string {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });

  if (mailboxId) params.set("mailboxId", mailboxId);
  if (keyword) params.set("keyword", keyword);

  return `/api/public-feedback?${params}`;
}

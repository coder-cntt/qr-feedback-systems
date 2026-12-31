const DAY_MS = 24 * 60 * 60 * 1000;

/** Nhãn và màu thời hạn xử lý; null khi góp ý không có thời hạn. */
export function getDeadline(dueAt: string | null | undefined) {
  if (!dueAt) return null;

  const remaining = new Date(dueAt).getTime() - Date.now();

  if (Number.isNaN(remaining)) return null;

  if (remaining < 0) {
    const days = Math.floor(-remaining / DAY_MS);

    return {
      label: days > 0 ? `Quá hạn ${days} ngày` : "Quá hạn",
      className: "border-red-200 bg-red-50 text-red-700",
    };
  }

  const days = Math.ceil(remaining / DAY_MS);

  return {
    label: days <= 1 ? "Còn dưới 1 ngày" : `Còn ${days} ngày`,
    className:
      days <= 2
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-slate-200 bg-slate-50 text-slate-700",
  };
}

/** Nhãn ngắn cho tình trạng kiến nghị. */
export const ESCALATION_LABELS: Record<string, string> = {
  PENDING: "Chờ phòng ban trả lời",
  ACCEPTED: "Phòng ban đã tiếp nhận",
  RETURNED: "Phòng ban trả lại",
  ADMIN_REVIEW: "Chờ ADMIN quyết định",
};

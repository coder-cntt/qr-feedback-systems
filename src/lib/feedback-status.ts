/** Nhãn và màu trạng thái góp ý, dùng chung cho mọi trang. */
export const FEEDBACK_STATUS_LABELS: Record<string, string> = {
  NEW: "Mới tiếp nhận",
  RECEIVED: "Đã tiếp nhận",
  IN_PROGRESS: "Đang xử lý",
  RESOLVED: "Đã giải quyết",
  REJECTED: "Đã từ chối",
};

const FEEDBACK_STATUS_CLASSES: Record<string, string> = {
  NEW: "border-amber-200 bg-amber-50 text-amber-800",
  RECEIVED: "border-indigo-200 bg-indigo-50 text-indigo-700",
  IN_PROGRESS: "border-blue-200 bg-blue-50 text-blue-700",
  RESOLVED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  REJECTED: "border-red-200 bg-red-50 text-red-700",
};

export function getFeedbackStatusLabel(status: string) {
  return FEEDBACK_STATUS_LABELS[status] || status;
}

/** Trả về màu viền, nền và chữ; nơi dùng tự thêm class `border`. */
export function getFeedbackStatusClass(status: string) {
  return (
    FEEDBACK_STATUS_CLASSES[status] ||
    "border-slate-200 bg-slate-50 text-slate-700"
  );
}

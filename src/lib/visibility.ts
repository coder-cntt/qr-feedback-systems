export type Visibility = "PRIVATE" | "PENDING" | "PUBLIC";

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  PRIVATE: "Riêng tư",
  PENDING: "Chờ duyệt công khai",
  PUBLIC: "Công khai",
};

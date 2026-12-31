export type Settings = {
  orgName: string;
  logoPath: string;
  operatorName: string;
  supportName: string;
  codePrefix: string;
  showUnitPublic: boolean;
  requirePublishApproval: boolean;
};

/** Dùng khi Apps Script chưa trả được cài đặt. Giống DEFAULT_SETTINGS trong Code.gs. */
export const DEFAULT_SETTINGS: Settings = {
  orgName: "SƯ ĐOÀN 330",
  logoPath: "/branding/logo-su-doan-330.png",
  operatorName: "Tổ CNTT - Phòng Tham mưu",
  supportName: "Tổ CNTT",
  codePrefix: "SD330",
  showUnitPublic: true,
  requirePublishApproval: false,
};

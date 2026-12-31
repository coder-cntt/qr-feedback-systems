import { query, withTransaction } from "@/lib/db";
import { assertMax, requireAdmin, text, upper, type Input } from "./common";
import { AppError } from "./errors";

export type Settings = {
  orgName: string;
  logoPath: string;
  operatorName: string;
  supportName: string;
  codePrefix: string;
  showUnitPublic: boolean;
  requirePublishApproval: boolean;
};

export async function getSettings(): Promise<Settings> {
  const rows = await query<Settings>(
    `SELECT org_name AS "orgName", logo_path AS "logoPath",
            operator_name AS "operatorName", support_name AS "supportName",
            code_prefix AS "codePrefix", show_unit_public AS "showUnitPublic",
            require_publish_approval AS "requirePublishApproval"
       FROM settings`
  );

  return rows[0];
}

export async function getAdminSettings(input: Input) {
  await requireAdmin(input.actorUserId);

  return { success: true, settings: await getSettings() };
}

export async function updateSettings(input: Input) {
  const orgName = text(input.orgName);
  const logoPath = text(input.logoPath);
  const operatorName = text(input.operatorName);
  const supportName = text(input.supportName);
  const codePrefix = upper(input.codePrefix);

  if (!orgName) {
    throw new AppError("INVALID_INPUT", "Vui lòng nhập tên hiển thị.");
  }

  assertMax(orgName, 100, "Tên hiển thị không được vượt quá 100 ký tự.");
  assertMax(operatorName, 200, "Đơn vị vận hành không được vượt quá 200 ký tự.");
  assertMax(supportName, 200, "Hỗ trợ kỹ thuật không được vượt quá 200 ký tự.");

  // Chỉ dùng ảnh có sẵn trong public/branding, không tải ảnh từ nơi khác.
  if (logoPath && !/^\/branding\/[\w.-]{1,100}$/.test(logoPath)) {
    throw new AppError(
      "INVALID_INPUT",
      "Logo phải là đường dẫn dạng /branding/ten-file.png hoặc để trống."
    );
  }

  if (!/^[A-Z0-9]{2,10}$/.test(codePrefix)) {
    throw new AppError(
      "INVALID_INPUT",
      "Tiền tố mã gồm 2-10 chữ cái không dấu hoặc chữ số."
    );
  }

  if (
    typeof input.showUnitPublic !== "boolean" ||
    typeof input.requirePublishApproval !== "boolean"
  ) {
    throw new AppError("INVALID_INPUT", "Cài đặt không hợp lệ.");
  }

  await withTransaction(async (tx) => {
    await requireAdmin(input.actorUserId, tx);
    await tx.query(
      `UPDATE settings SET org_name = $1, logo_path = $2, operator_name = $3,
              support_name = $4, code_prefix = $5, show_unit_public = $6,
              require_publish_approval = $7, updated_at = now()`,
      [
        orgName,
        logoPath,
        operatorName,
        supportName,
        codePrefix,
        input.showUnitPublic,
        input.requirePublishApproval,
      ]
    );
  });

  return { success: true, message: "Đã lưu cài đặt." };
}

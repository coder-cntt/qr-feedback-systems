export type ErrorCode =
  | "INVALID_INPUT"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "BUSY"
  | "SETUP_REQUIRED"
  | "SYSTEM_ERROR";

/** Lỗi được phép hiển thị nguyên văn cho người dùng. */
export class AppError extends Error {
  constructor(
    readonly errorCode: ErrorCode,
    message: string
  ) {
    super(message);
  }
}

/** Mã lỗi của PostgreSQL, ví dụ 23505 là trùng khóa duy nhất. */
export function getPgCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : "";
}

/** Lỗi khác AppError chỉ ghi vào log, không trả chi tiết ra ngoài. */
export function toErrorResult(error: unknown) {
  if (error instanceof AppError) {
    return {
      success: false,
      errorCode: error.errorCode,
      message: error.message,
    };
  }

  console.error("Backend error:", error);

  const code = getPgCode(error);

  // Chờ khóa quá lâu hoặc hai yêu cầu chặn lẫn nhau.
  if (code === "55P03" || code === "40P01") {
    return {
      success: false,
      errorCode: "BUSY",
      message:
        "Hệ thống đang bận xử lý yêu cầu khác. Vui lòng thử lại sau ít phút.",
    };
  }

  // Chưa có bảng hoặc cột.
  if (code === "42P01" || code === "42703") {
    return {
      success: false,
      errorCode: "SETUP_REQUIRED",
      message:
        "Cơ sở dữ liệu chưa được cài đặt đầy đủ. Quản trị viên hãy chạy npm run db:migrate.",
    };
  }

  return {
    success: false,
    errorCode: "SYSTEM_ERROR",
    message:
      "Hệ thống gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại sau hoặc liên hệ quản trị viên.",
  };
}

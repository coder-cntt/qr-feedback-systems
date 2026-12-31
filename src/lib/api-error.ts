/**
 * Chuyển errorCode của lớp xử lý dữ liệu thành HTTP status.
 * fallback dùng khi kết quả không trả errorCode.
 */
const STATUS_BY_ERROR_CODE: Record<string, number> = {
  INVALID_INPUT: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  SYSTEM_ERROR: 502,
  BUSY: 503,
  SETUP_REQUIRED: 503,
};

export function getErrorStatus(
  errorCode: string | undefined,
  fallback: number
): number {
  return (errorCode && STATUS_BY_ERROR_CODE[errorCode]) || fallback;
}

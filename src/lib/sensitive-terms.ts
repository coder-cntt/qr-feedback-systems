/**
 * Các cụm từ giống phiên hiệu, vị trí hoặc số liên lạc. Chỉ để nhắc người
 * duyệt đọc kỹ, không thay cho việc duyệt.
 */
const PATTERNS = [
  /(?<![\p{L}\p{N}])(?:quân khu|quân đoàn|sư đoàn|lữ đoàn|trung đoàn|tiểu đoàn|đại đội|trung đội|tiểu đội)\s*\p{N}+/giu,
  // Ký hiệu viết tắt như c3, d14, e2, f330, c3d1.
  /(?<![\p{L}\p{N}])(?:[abcdef]\d{1,3}){1,4}(?![\p{L}\p{N}])/giu,
  // Số điện thoại Việt Nam.
  /(?<!\d)(?:\+?84|0)(?:[ .-]?\d){9}(?!\d)/gu,
  // Tọa độ dạng 10.0451, 105.7469.
  /(?<!\d)\d{1,3}\.\d{3,}\s*,\s*\d{1,3}\.\d{3,}/gu,
];

export function findSensitiveTerms(texts: string[]): string[] {
  const found = texts
    .map((value) => value.normalize("NFC"))
    .flatMap((value) => PATTERNS.flatMap((pattern) => value.match(pattern) ?? []));

  return [...new Set(found.map((value) => value.trim()))];
}

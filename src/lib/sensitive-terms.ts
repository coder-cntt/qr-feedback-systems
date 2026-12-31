/**
 * Tìm và che các cụm từ giống phiên hiệu, vị trí hoặc số liên lạc trước khi
 * công khai. Không thể bắt hết, nên người duyệt vẫn phải đọc lại.
 */
export const HIDDEN_TEXT = "[ẩn]";

/** Chạy trên bản không dấu, chữ hoa và chữ thường giữ nguyên. */
const PATTERNS = [
  // Tiểu đoàn 14, dai doi 3, sư đoàn số 5.
  /(?<![\p{L}\p{N}])(?:quan khu|quan doan|su doan|lu doan|trung doan|tieu doan|dai doi|trung doi|tieu doi)[\s.:-]*(?:so\s*)?\p{N}+/giu,
  // TĐ 14, ĐĐ3, QK9. Chỉ nhận chữ hoa để tránh nhầm "sd 3 cái".
  /(?<![\p{L}\p{N}])(?:TRD|TD|DD|SD|LD|QK)\s?\d{1,3}(?![\p{L}\p{N}])/gu,
  // Ký hiệu ghép như c3d1, a2b1c3.
  /(?<![\p{L}\p{N}])(?:[abcdef]\d{1,3}){2,4}(?![\p{L}\p{N}])/giu,
  // Ký hiệu đơn như c3, d14, e2, f5.
  /(?<![\p{L}\p{N}])[cdef]\d{1,3}(?![\p{L}\p{N}])/giu,
  // a1, b2 dễ trùng tên phòng, nhà, vitamin nên bỏ qua các trường hợp đó.
  /(?<![\p{L}\p{N}])(?<!(?:phong|nha|day|toa|khu|lau|giay|vitamin|sua)\s)[ab]\d{1,3}(?![\p{L}\p{N}])/giu,
  // Số di động và số máy bàn Việt Nam.
  /(?<!\d)(?:\+?84|0)(?:[ .()-]{0,2}\d){9,10}(?!\d)/gu,
  // Email.
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu,
  // Mã tra cứu: ai có mã đầy đủ đều đọc được phản hồi riêng tư.
  /(?<![A-Z0-9-])[A-Z0-9]{2,10}-[A-Z0-9-]+-\d{6}(?:-[A-Z0-9]{8})?(?![A-Z0-9-])/giu,
  // Tọa độ dạng 10.0451, 105.7469.
  /(?<!\d)\d{1,3}\.\d{3,}\s*,\s*\d{1,3}\.\d{3,}/gu,
];

/** Bỏ dấu tiếng Việt nhưng giữ nguyên độ dài để vị trí không bị lệch. */
export function removeMarks(value: string): string {
  let result = "";

  for (let index = 0; index < value.length; index++) {
    result += value[index].normalize("NFD")[0];
  }

  return result.replaceAll("đ", "d").replaceAll("Đ", "D");
}

/** Các đoạn cần che, đã gộp những đoạn chồng lên nhau. */
function findRanges(value: string): [start: number, end: number][] {
  const plain = removeMarks(value);
  const ranges = PATTERNS.flatMap((pattern) =>
    [...plain.matchAll(pattern)].map((match): [number, number] => [
      match.index,
      match.index + match[0].length,
    ])
  ).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];

  for (const [start, end] of ranges) {
    const last = merged.at(-1);

    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }

  return merged;
}

export function findSensitiveTerms(texts: string[]): string[] {
  const found = texts.flatMap((text) => {
    const value = text.normalize("NFC");

    return findRanges(value).map(([start, end]) => value.slice(start, end));
  });

  return [...new Set(found)];
}

export function hideSensitiveTerms(text: string): string {
  const value = text.normalize("NFC");
  let result = "";
  let position = 0;

  for (const [start, end] of findRanges(value)) {
    result += value.slice(position, start) + HIDDEN_TEXT;
    position = end;
  }

  return result + value.slice(position);
}

import { describe, expect, it } from "vitest";

import { findSensitiveTerms, hideSensitiveTerms } from "@/lib/sensitive-terms";

describe("nhận diện và che cụm từ", () => {
  it.each([
    ["Tiểu đoàn 14 cần quạt", "[ẩn] cần quạt"],
    ["dai doi 3, tieu doan so 9 thieu nuoc", "[ẩn], [ẩn] thieu nuoc"],
    ["TĐ 14 và ĐĐ3 thiếu nước", "[ẩn] và [ẩn] thiếu nước"],
    ["Nhà ăn c3d1 hỏng đèn", "Nhà ăn [ẩn] hỏng đèn"],
    ["Gọi 0912 345 678 nhé", "Gọi [ẩn] nhé"],
    ["Gọi +84 912.345.678", "Gọi [ẩn]"],
    ["Máy bàn 028 3822 1234.", "Máy bàn [ẩn]."],
    ["Thư về nam.a@example.com", "Thư về [ẩn]"],
    ["Mã SD330-BOX0001-000001-K7QM4XTP của tôi", "Mã [ẩn] của tôi"],
    ["Ở 10.0451, 105.7469", "Ở [ẩn]"],
  ])("%s", (content, expected) => {
    expect(hideSensitiveTerms(content)).toBe(expected);
    // Gõ dấu tách rời cũng phải nhận ra.
    expect(hideSensitiveTerms(content.normalize("NFD"))).toBe(expected);
    expect(findSensitiveTerms([expected])).toEqual([]);
  });

  it.each([
    "Vòi nước tầng 2 hỏng 3 cái, cần 50 ghế, giá 500.000 đ",
    "Đại đội rất nhiệt tình",
    "Phòng A1 và nhà B2 cần vitamin B12",
    "Nên sd 3 quạt, theo QĐ 14 ngày 01/12/2026 lúc 09:30",
  ])("không che nhầm: %s", (content) => {
    expect(hideSensitiveTerms(content)).toBe(content);
  });
});

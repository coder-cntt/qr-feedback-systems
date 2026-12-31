import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { getPeriods } from "@/lib/period";
import { buildReport, type ReportData } from "@/lib/report";
import { createReportZip } from "@/lib/report-files";
import { writeReport, type UnitNaming } from "@/lib/report-text";
import { DEFAULT_TOPICS, suggestTopic } from "@/lib/topics";

type Row = ReportData["items"][number];

const at = (day: string, time = "09:00") => `2026-${day}T${time}:00+07:00`;

let next = 0;
const item = (fields: Partial<Row>): Row => ({
  feedbackId: `F${++next}`,
  mailboxId: "BOX1",
  unitId: "A",
  status: "NEW",
  isPublic: false,
  createdAt: at("12-05"),
  closedAt: null,
  dueAt: null,
  topicId: null,
  responseCount: 0,
  content: "Quạt hỏng",
  response: "",
  canProcess: true,
  ...fields,
});

const data = (items: Row[]): ReportData => ({
  generatedAt: "2027-01-05T09:00:00+07:00",
  viewer: { role: "ADMIN", unitName: "" },
  unitName: "",
  topics: null,
  units: [
    { unitId: "A", name: "Đơn vị A" },
    { unitId: "B", name: "Đơn vị B" },
  ],
  mailboxes: [{ mailboxId: "BOX1", name: "Nhà ăn" }],
  escalations: [],
  items,
});

const december = getPeriods({ kind: "month", year: 2026, index: 12 })!;
const build = (items: Row[]) => buildReport(data(items), december, DEFAULT_TOPICS);

const SAMPLE = () => [
  // Tồn từ tháng 11, xong trong tháng 12 nhưng trễ hạn.
  item({
    createdAt: at("11-20"),
    closedAt: at("12-02"),
    dueAt: at("11-27"),
    status: "RESOLVED",
    responseCount: 1,
    unitId: "B",
  }),
  item({ closedAt: at("12-07"), dueAt: at("12-12"), status: "RESOLVED", isPublic: true, responseCount: 1 }),
  item({ closedAt: at("12-08"), dueAt: at("12-12"), status: "REJECTED" }),
  // Xong sau khi hết kỳ: cuối tháng 12 vẫn còn tồn và đã quá hạn.
  item({
    createdAt: at("12-20"),
    dueAt: at("12-27"),
    closedAt: "2027-01-03T09:00:00+07:00",
    status: "RESOLVED",
    content: "Đèn hành lang c3 hỏng, gọi 0900 000 000",
    unitId: "B",
  }),
  item({ createdAt: at("12-31", "23:30"), content: "Thực đơn bữa sáng ít món" }),
  // Gửi đầu tháng 1 theo giờ Việt Nam, dù theo giờ UTC vẫn là 31/12.
  item({ createdAt: "2027-01-01T00:30:00+07:00" }),
];

describe("kỳ báo cáo", () => {
  const range = (input: Parameters<typeof getPeriods>[0]) => {
    const periods = getPeriods(input)!;

    return [
      periods.current.label,
      periods.current.start.toISOString(),
      periods.current.end.toISOString(),
      periods.previous.label,
    ];
  };

  it("tính theo giờ Việt Nam và lùi đúng qua năm", () => {
    expect(range({ kind: "quarter", year: 2026, index: 1 })).toEqual([
      "quý I năm 2026",
      "2025-12-31T17:00:00.000Z",
      "2026-03-31T17:00:00.000Z",
      "quý IV năm 2025",
    ]);
    expect(range({ kind: "half", year: 2026, index: 1 })[3]).toBe(
      "6 tháng cuối năm 2025"
    );
    expect(december.trend.map((period) => period.short)).toEqual([
      "T7/2026", "T8/2026", "T9/2026", "T10/2026", "T11/2026", "T12/2026",
    ]);
  });

  it("tự chọn ngày: tính trọn ngày cuối, từ chối ngày sai", () => {
    const custom = { kind: "custom", year: 0, index: 0 } as const;

    expect(range({ ...custom, from: "2026-12-10", to: "2026-12-12" })).toEqual([
      "từ 10/12/2026 đến 12/12/2026",
      "2026-12-09T17:00:00.000Z",
      "2026-12-12T17:00:00.000Z",
      "từ 07/12/2026 đến 09/12/2026",
    ]);
    expect(getPeriods({ ...custom, from: "2026-02-31", to: "2026-03-02" })).toBeNull();
    expect(getPeriods({ ...custom, from: "2026-03-02", to: "2026-03-01" })).toBeNull();
    expect(getPeriods({ kind: "month", year: 2026, index: 13 })).toBeNull();
  });
});

describe("số liệu", () => {
  it("tồn cũ + nhận mới - đã xong = còn tồn, chung và từng đơn vị", () => {
    const report = build(SAMPLE());

    expect(report.totals).toEqual({
      opening: 1,
      received: 4,
      closed: 3,
      remaining: 2,
      overdue: 1,
      onTime: 2,
      withDeadline: 3,
    });
    expect(report).toMatchObject({
      resolved: 2,
      rejected: 1,
      answered: 2,
      published: 1,
      isComplete: true,
      previous: { received: 1 },
    });

    for (const row of [report.totals, ...report.units]) {
      expect(row.opening + row.received - row.closed).toBe(row.remaining);
    }

    for (const key of ["opening", "received", "closed", "remaining", "overdue"] as const) {
      expect(report.units.reduce((sum, unit) => sum + unit[key], 0)).toBe(
        report.totals[key]
      );
    }

    expect(report.topics.reduce((sum, topic) => sum + topic.count, 0)).toBe(4);
    // Kỳ cuối của xu hướng trùng với số trong báo cáo, kỳ chưa có dữ liệu bị bỏ.
    expect(report.trend).toEqual([
      { label: "T11/2026", name: "tháng 11 năm 2026", received: 1, closed: 0, remaining: 1 },
      { label: "T12/2026", name: "tháng 12 năm 2026", received: 4, closed: 3, remaining: 2 },
    ]);
  });

  it("tính lại kỳ cũ theo tình trạng lúc hết kỳ và che thông tin nhạy cảm", () => {
    const report = build(SAMPLE());

    expect(report.overdueItems).toMatchObject([{ unit: "Đơn vị B", days: 4 }]);
    expect(report.items.map((row) => row.result)).toEqual([
      "Đã giải quyết", "Từ chối", "Quá hạn 4 ngày", "Đang xử lý",
    ]);
    expect(JSON.stringify([report.items, report.overdueItems])).not.toMatch(/0900|c3/);
  });

  it("nêu vấn đề lặp lại từ 3 ý kiến và ưu tiên lĩnh vực đã xác nhận", () => {
    expect(build([item({}), item({})]).repeats).toEqual([]);
    expect(build([item({}), item({}), item({})]).repeats).toEqual([
      { mailbox: "Nhà ăn", topic: "Doanh trại, điện nước", count: 3 },
    ]);

    const report = build([item({ topicId: "an-toan" }), item({})]);

    expect(report.topics.map((row) => row.name).sort()).toEqual([
      "An toàn", "Doanh trại, điện nước",
    ]);
    expect(report.unconfirmed).toHaveLength(1);
  });
});

describe("gợi ý lĩnh vực", () => {
  it.each([
    ["Quạt trần nhà ăn hỏng 3 chiếc", "doanh-trai"],
    ["Thực đơn bữa sáng ít thay đổi", "an-uong"],
    ["thuc don bua sang it thay doi", "an-uong"],
    ["Đề nghị cắt tỉa cây xanh gần đường dây điện", "canh-quan"],
    ["Cán bộ quát mắng, xúc phạm chiến sĩ", "tac-phong"],
    ["Xin ý kiến khác", "khac"],
  ])("%s", (content, expected) => {
    expect(suggestTopic(content, DEFAULT_TOPICS)).toBe(expected);
  });
});

describe("câu văn và file", () => {
  const text = (naming: UnitNaming, items = SAMPLE()) =>
    writeReport(build(items), naming)
      .flatMap((section) => section.paragraphs)
      .join("\n");

  it("nêu tên đơn vị theo lựa chọn", () => {
    expect(text("all")).toContain("Đơn vị B xử lý xong 1 ý kiến, đúng hạn 0%");
    expect(text("best")).toContain("Đơn vị A có tỷ lệ xử lý đúng hạn cao nhất");
    expect(text("best")).not.toContain("Đơn vị B");
    expect(text("none")).not.toContain("Đơn vị A");
    expect(text("none")).toContain("quá hạn 4 ngày");
  });

  it("kỳ trống vẫn viết được, không có số vô nghĩa", () => {
    expect(text("all", [])).not.toMatch(/NaN|undefined|Infinity|null/);
  });

  it("mỗi mục một file riêng trong cùng thư mục", async () => {
    const report = build(SAMPLE());
    const { name, data: bytes } = await createReportZip(report, {
      files: ["report", "tables", "contents", "excel"],
      naming: "none",
      orgName: "Đơn vị thử",
    });
    const zip = await JSZip.loadAsync(bytes);
    const folder = "Bao cao gop y thang 12 nam 2026";
    const files = Object.values(zip.files).filter((file) => !file.dir);

    expect(name).toBe(`${folder}.zip`);
    expect(files.map((file) => file.name)).toEqual([
      `${folder}/1 Bao cao.docx`,
      `${folder}/2 Phu luc I - Bang so lieu.docx`,
      `${folder}/3 Phu luc II - Noi dung gop y.docx`,
      `${folder}/4 Danh sach gop y.xlsx`,
    ]);

    for (const file of files) {
      const inner = await JSZip.loadAsync(await file.async("uint8array"));
      const xml = await Promise.all(
        Object.values(inner.files)
          .filter((part) => part.name.endsWith(".xml"))
          .map((part) => part.async("string"))
      );

      // Chọn "chỉ ghi số chung" thì không file nào có tên đơn vị xử lý.
      expect(/Đơn vị [AB]|0900 000/.test(xml.join(""))).toBe(false);
    }
  });
});

import {
  AlignmentType,
  BorderStyle,
  Document,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type FileChild,
  type IParagraphOptions,
  type IRunOptions,
} from "docx";
import JSZip from "jszip";
import writeExcelFile from "write-excel-file/universal-single-thread";

import { percent, type Report } from "@/lib/report";
import { writeReport, type UnitNaming } from "@/lib/report-text";

export type ReportFile = "report" | "tables" | "contents" | "excel";

export type ExportOptions = {
  files: ReportFile[];
  naming: UnitNaming;
  orgName: string;
};

const FONT = "Times New Roman";
// Cỡ chữ tính theo nửa điểm: 28 là 14pt.
const BODY = 28;
const mm = (value: number) => Math.round(value * 56.7);
const PAGE_WIDTH = mm(160);

type RunStyle = Partial<IRunOptions>;
type ParagraphStyle = Partial<IParagraphOptions>;

/** Phần trong [[ ]] là chỗ đơn vị tự viết: giữ ngoặc vuông và tô vàng. */
function runs(text: string, style: RunStyle = {}): TextRun[] {
  return text
    .split(/(\[\[.*?\]\])/)
    .filter(Boolean)
    .map((part) =>
      part.startsWith("[[")
        ? new TextRun({
            font: FONT,
            size: BODY,
            ...style,
            text: `[${part.slice(2, -2)}]`,
            highlight: "yellow",
          })
        : new TextRun({ font: FONT, size: BODY, ...style, text: part })
    );
}

const center = (text: string, run: RunStyle = {}, style: ParagraphStyle = {}) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 0 },
    ...style,
    children: runs(text, run),
  });

const body = (text: string) =>
  new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    indent: { firstLine: mm(10) },
    spacing: { after: 120, line: 300 },
    children: runs(text),
  });

const small = (text: string, run: RunStyle = {}) =>
  new Paragraph({
    spacing: { after: 0 },
    children: runs(text, { size: 22, ...run }),
  });

const rule = (indent: number) =>
  new Paragraph({
    indent: { left: indent, right: indent },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 1 },
    },
    spacing: { after: 0, line: 120, lineRule: "exact" },
    children: [],
  });

const NO_LINE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const NO_BORDERS = { top: NO_LINE, bottom: NO_LINE, left: NO_LINE, right: NO_LINE };

/** Hai cột không viền: phần đầu văn bản và phần ký. */
function columns(left: Paragraph[], right: Paragraph[], leftWidth: number) {
  const widths = [leftWidth, PAGE_WIDTH - leftWidth];

  return new Table({
    width: { size: PAGE_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    borders: { ...NO_BORDERS, insideHorizontal: NO_LINE, insideVertical: NO_LINE },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [left, right].map(
          (children, index) =>
            new TableCell({
              width: { size: widths[index], type: WidthType.DXA },
              borders: NO_BORDERS,
              margins: { left: 0, right: 0 },
              verticalAlign: VerticalAlign.TOP,
              children,
            })
        ),
      }),
    ],
  });
}

type TableSpec = {
  /** Độ rộng cột theo mm, tổng là 160. */
  widths: number[];
  head: string[];
  rows: (string | number)[][];
  leftAligned?: number[];
  hasTotal?: boolean;
};

function table({ widths, head, rows, leftAligned = [], hasTotal }: TableSpec) {
  const line = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  const cell = (value: string | number, index: number, bold: boolean, isHead: boolean) =>
    new TableCell({
      width: { size: mm(widths[index]), type: WidthType.DXA },
      borders: { top: line, bottom: line, left: line, right: line },
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 50, bottom: 50, left: 80, right: 80 },
      children: [
        new Paragraph({
          alignment:
            !isHead && leftAligned.includes(index)
              ? AlignmentType.LEFT
              : AlignmentType.CENTER,
          spacing: { after: 0 },
          children: [
            new TextRun({ text: String(value), font: FONT, size: 24, bold }),
          ],
        }),
      ],
    });

  return new Table({
    width: {
      size: widths.reduce((sum, width) => sum + mm(width), 0),
      type: WidthType.DXA,
    },
    columnWidths: widths.map(mm),
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: head.map((value, index) => cell(value, index, true, true)),
      }),
      ...rows.map(
        (row, rowIndex) =>
          new TableRow({
            cantSplit: true,
            children: row.map((value, index) =>
              cell(value, index, Boolean(hasTotal) && rowIndex === rows.length - 1, false)
            ),
          })
      ),
    ],
  });
}

const tableTitle = (text: string) =>
  new Paragraph({
    keepNext: true,
    spacing: { before: 240, after: 100 },
    children: runs(text, { bold: true, size: 26 }),
  });

function createDocument(title: string, children: FileChild[]) {
  return new Document({
    title,
    creator: "",
    styles: {
      default: {
        document: { run: { font: FONT, size: BODY, language: { value: "vi-VN" } } },
        heading1: {
          run: { font: FONT, size: BODY, bold: true, color: "000000" },
          paragraph: {
            spacing: { before: 160, after: 120 },
            indent: { firstLine: mm(10) },
            keepNext: true,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: { width: mm(210), height: mm(297) },
            margin: {
              top: mm(20),
              bottom: mm(20),
              left: mm(30),
              right: mm(20),
              header: mm(10),
            },
          },
        },
        headers: {
          first: new Header({ children: [new Paragraph({ children: [] })] }),
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 26 }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
}

/** "ngày 05 tháng 01 năm 2027" theo giờ Việt Nam. */
function todayText(): string {
  const [day, month, year] = new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  })
    .format(new Date())
    .split("/");

  return `ngày ${day} tháng ${month} năm ${year}`;
}

function mainDocument(report: Report, { files, naming, orgName }: ExportOptions) {
  const { period } = report;
  const unit = (report.scopeName || orgName).toUpperCase();
  const parent = report.scopeName ? orgName.toUpperCase() : "[[TÊN CƠ QUAN CẤP TRÊN]]";
  const appendices = [
    files.includes("tables") && "Phụ lục I về số liệu",
    files.includes("contents") && "Phụ lục II về nội dung ý kiến",
  ].filter(Boolean);

  return createDocument("Báo cáo tiếp nhận, giải quyết ý kiến đóng góp", [
    columns(
      [
        center(parent, { size: 24 }),
        center(unit, { size: 24, bold: true }),
        rule(mm(18)),
        center("Số: [[...]]/BC-[[...]]", { size: 26 }, { spacing: { before: 120 } }),
      ],
      [
        center("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", { size: 24, bold: true }),
        center("Độc lập - Tự do - Hạnh phúc", { size: 26, bold: true }),
        rule(mm(17)),
        center(
          `[[Địa danh]], ${todayText()}`,
          { size: 26, italics: true },
          { spacing: { before: 120 } }
        ),
      ],
      mm(64)
    ),
    center("BÁO CÁO", { bold: true }, { spacing: { before: 360 } }),
    center("Kết quả tiếp nhận, giải quyết ý kiến đóng góp của cán bộ, chiến sĩ", {
      bold: true,
    }),
    center(period.label, { bold: true }),
    rule(mm(60)),
    new Paragraph({ spacing: { after: 60 }, children: [] }),
    body(
      `Thực hiện chủ trương phát huy dân chủ ở cơ sở, đơn vị tiếp nhận ý kiến đóng góp của cán bộ, chiến sĩ qua hệ thống hòm thư mã QR. Đơn vị báo cáo kết quả trong thời gian từ ngày ${period.from} đến ngày ${period.to}${
        report.isComplete ? "" : ` (số liệu tính đến ngày ${report.asOf})`
      } như sau:`
    ),
    ...writeReport(report, naming).flatMap((section, index, all) => [
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun(section.heading)],
      }),
      ...section.paragraphs.map((text, position) =>
        body(
          index === all.length - 1 &&
            position === section.paragraphs.length - 1 &&
            appendices.length > 0
            ? `${text} Kèm theo ${appendices.join(" và ")}.`
            : text
        )
      ),
    ]),
    new Paragraph({ spacing: { after: 0 }, keepNext: true, children: [] }),
    columns(
      [
        small("Nơi nhận:", { bold: true, italics: true, size: 24 }),
        small("- [[Cơ quan cấp trên]];"),
        small("- [[Các đơn vị trực thuộc]];"),
        small("- Lưu: VT, [[...]]."),
      ],
      [
        center("[[CHỨC VỤ NGƯỜI KÝ]]", { bold: true }),
        center("", {}, { spacing: { before: 1100 } }),
        center("[[Cấp bậc, họ và tên]]", { bold: true }),
      ],
      mm(80)
    ),
  ]);
}

const appendixTitle = (number: string, title: string) => [
  center(`Phụ lục ${number}`, { bold: true }),
  center(title.toUpperCase(), { bold: true }),
  center(
    "(Kèm theo Báo cáo số [[...]]/BC-[[...]])",
    { italics: true, size: 26 },
    { spacing: { after: 160 } }
  ),
];

/** Đơn vị được nêu tên trong bảng; dòng cuối luôn là số chung. */
function unitRows(report: Report, naming: UnitNaming) {
  const rows = naming === "all" && report.units.length > 1 ? report.units : [];

  return [...rows, { name: "Tổng", ...report.totals }].map((unit) => [
    unit.name,
    unit.opening,
    unit.received,
    unit.closed,
    unit.remaining,
    unit.overdue,
    percent(unit.onTime, unit.withDeadline),
  ]);
}

const UNIT_HEAD = ["Đơn vị", "Tồn cũ", "Nhận", "Xong", "Còn tồn", "Quá hạn", "Đúng hạn"];

const topicRows = (report: Report) => [
  ...report.topics.map((item) => [
    item.group,
    item.name,
    item.count,
    percent(item.count, report.totals.received),
  ]),
  ["Tổng", "", report.totals.received, report.totals.received ? "100%" : "-"],
];

function tablesDocument(report: Report, { naming }: ExportOptions) {
  const { trend, repeats } = report;
  const trendWidth = Math.floor(120 / Math.max(trend.length, 1));

  return createDocument("Phụ lục I - Bảng số liệu", [
    ...appendixTitle("I", `Bảng số liệu ${report.period.label}`),
    tableTitle("1. Kết quả tiếp nhận, giải quyết"),
    table({
      widths: [46, 19, 19, 19, 19, 19, 19],
      head: UNIT_HEAD,
      rows: unitRows(report, naming),
      leftAligned: [0],
      hasTotal: true,
    }),
    tableTitle("2. Ý kiến tiếp nhận theo lĩnh vực"),
    table({
      widths: [50, 64, 23, 23],
      head: ["Nhóm", "Lĩnh vực", "Số ý kiến", "Tỷ lệ"],
      rows: topicRows(report),
      leftAligned: [0, 1],
      hasTotal: true,
    }),
    tableTitle("3. Vấn đề lặp lại (từ 3 ý kiến cùng hòm thư và lĩnh vực)"),
    repeats.length > 0
      ? table({
          widths: [68, 64, 28],
          head: ["Hòm thư", "Lĩnh vực", "Số ý kiến"],
          rows: repeats.map((item) => [item.mailbox, item.topic, item.count]),
          leftAligned: [0, 1],
        })
      : body("Trong kỳ không có vấn đề lặp lại."),
    ...(trend.length > 0
      ? [
          tableTitle("4. Xu hướng"),
          table({
            widths: [160 - trendWidth * trend.length, ...trend.map(() => trendWidth)],
            head: ["", ...trend.map((item) => item.label)],
            rows: [
              ["Nhận mới", ...trend.map((item) => item.received)],
              ["Xử lý xong", ...trend.map((item) => item.closed)],
              ["Còn tồn cuối kỳ", ...trend.map((item) => item.remaining)],
            ],
            leftAligned: [0],
          }),
        ]
      : []),
  ]);
}

function contentsDocument(report: Report, { naming }: ExportOptions) {
  const showUnit = naming === "all";

  return createDocument("Phụ lục II - Nội dung ý kiến", [
    ...appendixTitle("II", `Nội dung ý kiến tiếp nhận ${report.period.label}`),
    report.items.length > 0
      ? table({
          widths: showUnit ? [10, 24, 24, 46, 34, 22] : [10, 24, 56, 46, 24],
          head: [
            "TT",
            "Ngày gửi",
            ...(showUnit ? ["Đơn vị"] : []),
            "Nội dung",
            "Trả lời",
            "Kết quả",
          ],
          rows: report.items.map((item, index) => [
            index + 1,
            item.date,
            ...(showUnit ? [item.unit] : []),
            item.content,
            item.response,
            item.result,
          ]),
          leftAligned: showUnit ? [3, 4] : [2, 3],
        })
      : body("Trong kỳ không tiếp nhận ý kiến mới."),
  ]);
}

function excelFile(report: Report, { naming }: ExportOptions) {
  const showUnit = naming === "all";
  const head = (values: string[]) =>
    values.map((value) => ({ value, fontWeight: "bold" as const }));
  const wrap = (value: string) => ({ value: value || undefined, wrap: true });

  return writeExcelFile([
    {
      sheet: "Danh sách",
      stickyRowsCount: 1,
      columns: [12, 20, 24, 24, 60, 50, 18]
        .filter((_, index) => showUnit || index !== 1)
        .map((width) => ({ width })),
      data: [
        head([
          "Ngày gửi",
          ...(showUnit ? ["Đơn vị"] : []),
          "Hòm thư",
          "Lĩnh vực",
          "Nội dung",
          "Trả lời",
          "Kết quả",
        ]),
        ...report.items.map((item) => [
          item.date,
          ...(showUnit ? [item.unit] : []),
          item.mailbox,
          item.topic,
          wrap(item.content),
          wrap(item.response),
          item.result,
        ]),
      ],
    },
    {
      sheet: "Kết quả",
      columns: [{ width: 28 }, ...UNIT_HEAD.slice(1).map(() => ({ width: 11 }))],
      data: [head(UNIT_HEAD), ...unitRows(report, naming)],
    },
    {
      sheet: "Lĩnh vực",
      columns: [{ width: 24 }, { width: 32 }, { width: 11 }, { width: 11 }],
      data: [head(["Nhóm", "Lĩnh vực", "Số ý kiến", "Tỷ lệ"]), ...topicRows(report)],
    },
  ]).toArrayBuffer();
}

/** Bỏ dấu và ký tự lạ để tên file mở được trên mọi máy. */
function safeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .replaceAll("Đ", "D")
    .replaceAll("/", "-")
    .replace(/[^\w .-]/g, "");
}

/** Tạo các file đã chọn, xếp trong một thư mục bên trong file nén. */
export async function createReportZip(report: Report, options: ExportOptions) {
  const { files } = options;
  const folderName = `Bao cao gop y ${safeName(report.period.label)}`;
  const zip = new JSZip();
  const folder = zip.folder(folderName)!;

  if (files.includes("report")) {
    folder.file(
      "1 Bao cao.docx",
      Packer.toArrayBuffer(mainDocument(report, options))
    );
  }

  if (files.includes("tables")) {
    folder.file(
      "2 Phu luc I - Bang so lieu.docx",
      Packer.toArrayBuffer(tablesDocument(report, options))
    );
  }

  if (files.includes("contents")) {
    folder.file(
      "3 Phu luc II - Noi dung gop y.docx",
      Packer.toArrayBuffer(contentsDocument(report, options))
    );
  }

  if (files.includes("excel")) {
    folder.file("4 Danh sach gop y.xlsx", excelFile(report, options));
  }

  return {
    name: `${folderName}.zip`,
    data: await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" }),
  };
}

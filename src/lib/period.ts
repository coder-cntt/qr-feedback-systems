export type PeriodKind = "month" | "quarter" | "half" | "year" | "custom";

export type PeriodInput = {
  kind: PeriodKind;
  year: number;
  /** Tháng 1-12, quý 1-4 hoặc nửa năm 1-2. */
  index: number;
  /** Ngày dạng 2026-12-31, chỉ dùng khi tự chọn. */
  from?: string;
  to?: string;
};

export type Period = {
  /** "tháng 12 năm 2026", ghép được vào giữa câu. */
  label: string;
  short: string;
  start: Date;
  /** Thời điểm ngay sau ngày cuối cùng. */
  end: Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const ROMAN = ["I", "II", "III", "IV"];
const MONTHS: Record<Exclude<PeriodKind, "custom">, number> = {
  month: 1,
  quarter: 3,
  half: 6,
  year: 12,
};

/** Giờ Việt Nam quanh năm là UTC+7. */
const vnDate = (year: number, month: number, day = 1) =>
  new Date(Date.UTC(year, month, day) - 7 * 60 * 60 * 1000);

export function formatDay(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

export const lastDay = (period: Period) => new Date(period.end.getTime() - 1);

function calendarPeriod(
  kind: Exclude<PeriodKind, "custom">,
  year: number,
  index: number
): Period {
  const perYear = 12 / MONTHS[kind];
  // index có thể nhỏ hơn 1 khi lùi về các kỳ trước.
  const total = year * perYear + index - 1;
  const y = Math.floor(total / perYear);
  const i = total - y * perYear;
  const month = i * MONTHS[kind];
  const names = {
    month: [`tháng ${i + 1} năm ${y}`, `T${i + 1}/${y}`],
    quarter: [`quý ${ROMAN[i]} năm ${y}`, `Quý ${ROMAN[i]}/${y}`],
    half: [
      `6 tháng ${i === 0 ? "đầu" : "cuối"} năm ${y}`,
      `${i === 0 ? "Đầu" : "Cuối"} năm ${y}`,
    ],
    year: [`năm ${y}`, `${y}`],
  }[kind];

  return {
    label: names[0],
    short: names[1],
    start: vnDate(y, month),
    end: vnDate(y, month + MONTHS[kind]),
  };
}

function parseDay(value: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");

  if (!match) return null;

  const [year, month, day] = match.slice(1).map(Number);
  const date = vnDate(year, month - 1, day);

  // Loại ngày không có thật như 31/02.
  return formatDay(date) === `${match[3]}/${match[2]}/${match[1]}` ? date : null;
}

/** Kỳ báo cáo, kỳ liền trước và 6 kỳ để xem xu hướng. null nếu không hợp lệ. */
export function getPeriods(input: PeriodInput): {
  current: Period;
  previous: Period;
  trend: Period[];
} | null {
  const { kind, year, index } = input;

  if (kind !== "custom") {
    if (
      !Number.isInteger(year) ||
      year < 2020 ||
      year > 2100 ||
      !Number.isInteger(index) ||
      index < 1 ||
      index > 12 / MONTHS[kind]
    ) {
      return null;
    }

    return {
      current: calendarPeriod(kind, year, index),
      previous: calendarPeriod(kind, year, index - 1),
      trend: [5, 4, 3, 2, 1, 0].map((back) =>
        calendarPeriod(kind, year, index - back)
      ),
    };
  }

  const start = parseDay(input.from);
  const last = parseDay(input.to);

  if (!start || !last || start > last) return null;

  const end = new Date(last.getTime() + DAY_MS);
  const length = end.getTime() - start.getTime();
  const range = (from: Date, to: Date): Period => {
    const text = `${formatDay(from)} đến ${formatDay(new Date(to.getTime() - 1))}`;

    return { label: `từ ${text}`, short: text, start: from, end: to };
  };
  const [, month, y] = formatDay(last).split("/").map(Number);

  return {
    current: range(start, end),
    previous: range(new Date(start.getTime() - length), start),
    // Khoảng tự chọn dài ngắn tùy ý nên xu hướng xem theo tháng.
    trend: [5, 4, 3, 2, 1, 0].map((back) =>
      calendarPeriod("month", y, month - back)
    ),
  };
}

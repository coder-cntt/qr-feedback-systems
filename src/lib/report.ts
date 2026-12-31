import { lastDay, formatDay, type Period } from "@/lib/period";
import { hideSensitiveTerms } from "@/lib/sensitive-terms";
import { OTHER_TOPIC_ID, suggestTopic, type Topic } from "@/lib/topics";

/** Dữ liệu thô từ getReportData trong Code.gs. */
export type ReportData = {
  generatedAt: string;
  viewer: { role: string; unitName: string };
  /** Rỗng khi báo cáo cho toàn đơn vị. */
  unitName: string;
  topics: Topic[] | null;
  units: { unitId: string; name: string }[];
  mailboxes: { mailboxId: string; name: string }[];
  escalations: string[];
  items: {
    feedbackId: string;
    mailboxId: string;
    unitId: string;
    status: string;
    isPublic: boolean;
    createdAt: string;
    closedAt: string | null;
    dueAt: string | null;
    topicId: string | null;
    responseCount: number;
    content: string;
    response: string;
    canProcess: boolean;
  }[];
};

export type Totals = {
  opening: number;
  received: number;
  closed: number;
  remaining: number;
  overdue: number;
  onTime: number;
  /** Số đã xong có thời hạn, là mẫu số của tỷ lệ đúng hạn. */
  withDeadline: number;
};

export type Report = {
  period: { label: string; short: string; from: string; to: string };
  /** Kỳ chưa kết thúc thì số liệu tính đến ngày này. */
  asOf: string;
  isComplete: boolean;
  previous: { label: string; received: number };
  scopeName: string;
  isAdmin: boolean;
  totals: Totals;
  resolved: number;
  rejected: number;
  answered: number;
  published: number;
  averageDays: number | null;
  units: (Totals & { name: string })[];
  topics: { group: string; name: string; count: number }[];
  mailboxes: { name: string; count: number }[];
  repeats: { mailbox: string; topic: string; count: number }[];
  trend: { label: string; name: string; received: number; closed: number; remaining: number }[];
  escalations: { sent: number; accepted: number; returned: number };
  overdueItems: {
    feedbackId: string;
    unit: string;
    content: string;
    days: number;
  }[];
  items: {
    date: string;
    unit: string;
    mailbox: string;
    topic: string;
    content: string;
    response: string;
    result: string;
  }[];
  unconfirmed: {
    feedbackId: string;
    content: string;
    topicId: string;
    canProcess: boolean;
  }[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const REPEAT_FROM = 3;
const NO_UNIT = "Chưa phân công";

type Item = Omit<ReportData["items"][number], "createdAt" | "closedAt" | "dueAt"> & {
  created: number;
  closed: number;
  due: number | null;
};

function countBy<T>(items: T[], key: (item: T) => string): [string, number][] {
  const counts = new Map<string, number>();

  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);

  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"));
}

/** Tồn cũ + nhận mới - đã xong = còn tồn, đúng với mọi khoảng thời gian. */
function getTotals(items: Item[], start: number, end: number): Totals {
  const closed = items.filter((item) => item.closed >= start && item.closed < end);
  const remaining = items.filter((item) => item.created < end && item.closed >= end);
  const dated = closed.filter((item) => item.due !== null);

  return {
    opening: items.filter((item) => item.created < start && item.closed >= start)
      .length,
    received: items.filter((item) => item.created >= start && item.created < end)
      .length,
    closed: closed.length,
    remaining: remaining.length,
    overdue: remaining.filter((item) => item.due !== null && item.due < end).length,
    onTime: dated.filter((item) => item.closed <= item.due!).length,
    withDeadline: dated.length,
  };
}

export function buildReport(
  data: ReportData,
  periods: { current: Period; previous: Period; trend: Period[] },
  defaultTopics: Topic[]
): Report {
  const { current, previous } = periods;
  const now = new Date(data.generatedAt).getTime();
  const start = current.start.getTime();
  const end = Math.min(current.end.getTime(), now);
  const topics = data.topics ?? defaultTopics;
  const topicById = new Map(topics.map((item) => [item.id, item]));
  const unitNames = new Map(data.units.map((item) => [item.unitId, item.name]));
  const mailboxNames = new Map(
    data.mailboxes.map((item) => [item.mailboxId, item.name])
  );
  const unitName = (id: string) => unitNames.get(id) ?? (id || NO_UNIT);
  const mailboxName = (id: string) => mailboxNames.get(id) ?? id;

  const items: Item[] = data.items.map((item) => ({
    ...item,
    created: new Date(item.createdAt).getTime(),
    // Đồng hồ hoặc dữ liệu nhập tay có thể lệch: không xong trước khi gửi.
    closed: item.closedAt
      ? Math.max(
          new Date(item.closedAt).getTime(),
          new Date(item.createdAt).getTime()
        )
      : Infinity,
    due: item.dueAt ? new Date(item.dueAt).getTime() : null,
  }));
  const received = items
    .filter((item) => item.created >= start && item.created < end)
    .sort((a, b) => a.created - b.created);
  const closed = items.filter((item) => item.closed >= start && item.closed < end);

  // Chưa ai xác nhận thì tạm dùng lĩnh vực hệ thống gợi ý.
  const topicOf = (item: Item) =>
    item.topicId && topicById.has(item.topicId)
      ? item.topicId
      : suggestTopic(item.content, topics);
  const topicName = (id: string) => topicById.get(id)?.name ?? "Khác";
  const overdueDays = (item: Item) =>
    Math.max(1, Math.floor((end - item.due!) / DAY_MS));

  return {
    period: {
      label: current.label,
      short: current.short,
      from: formatDay(current.start),
      to: formatDay(lastDay(current)),
    },
    asOf: formatDay(new Date(end - 1)),
    isComplete: now >= current.end.getTime(),
    previous: {
      label: previous.label,
      received: getTotals(items, previous.start.getTime(), previous.end.getTime())
        .received,
    },
    scopeName: data.unitName,
    isAdmin: data.viewer.role === "ADMIN",
    totals: getTotals(items, start, end),
    resolved: closed.filter((item) => item.status === "RESOLVED").length,
    rejected: closed.filter((item) => item.status === "REJECTED").length,
    answered: closed.filter((item) => item.responseCount > 0).length,
    published: closed.filter((item) => item.isPublic).length,
    averageDays: closed.length
      ? closed.reduce((sum, item) => sum + item.closed - item.created, 0) /
        closed.length /
        DAY_MS
      : null,
    units: countBy(items, (item) => item.unitId)
      .map(([id]) => ({
        name: unitName(id),
        ...getTotals(
          items.filter((item) => item.unitId === id),
          start,
          end
        ),
      }))
      .filter((unit) => unit.opening + unit.received > 0)
      .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
    topics: countBy(received, topicOf).map(([id, count]) => ({
      group:
        id === OTHER_TOPIC_ID ? "Khác" : (topicById.get(id)?.group ?? "Khác"),
      name: topicName(id),
      count,
    })),
    mailboxes: countBy(received, (item) => item.mailboxId).map(([id, count]) => ({
      name: mailboxName(id),
      count,
    })),
    repeats: countBy(
      received.filter((item) => topicOf(item) !== OTHER_TOPIC_ID),
      (item) => JSON.stringify([item.mailboxId, topicOf(item)])
    )
      .filter(([, count]) => count >= REPEAT_FROM)
      .map(([key, count]) => {
        const [mailboxId, topicId] = JSON.parse(key) as [string, string];

        return { mailbox: mailboxName(mailboxId), topic: topicName(topicId), count };
      }),
    // Bỏ các kỳ trước khi hệ thống có góp ý đầu tiên.
    trend: periods.trend
      .filter(
        (period) =>
          period.start.getTime() < now &&
          items.some((item) => item.created < period.end.getTime())
      )
      .map((period) => {
        const totals = getTotals(
          items,
          period.start.getTime(),
          Math.min(period.end.getTime(), now)
        );

        return {
          label: period.short,
          name: period.label,
          received: totals.received,
          closed: totals.closed,
          remaining: totals.remaining,
        };
      }),
    escalations: {
      sent: data.escalations.filter((action) =>
        ["ESCALATE", "ADMIN_REVIEW"].includes(action)
      ).length,
      accepted: data.escalations.filter((action) => action === "ACCEPT").length,
      returned: data.escalations.filter((action) => action === "RETURN").length,
    },
    overdueItems: items
      .filter(
        (item) =>
          item.created < end &&
          item.closed >= end &&
          item.due !== null &&
          item.due < end
      )
      .sort((a, b) => a.due! - b.due!)
      .map((item) => ({
        feedbackId: item.feedbackId,
        unit: unitName(item.unitId),
        content: hideSensitiveTerms(item.content),
        days: overdueDays(item),
      })),
    items: received.map((item) => {
      const isClosed = item.closed < end;
      const isOverdue = !isClosed && item.due !== null && item.due < end;

      return {
        date: formatDay(new Date(item.created)),
        unit: unitName(item.unitId),
        mailbox: mailboxName(item.mailboxId),
        topic: topicName(topicOf(item)),
        content: hideSensitiveTerms(item.content),
        response: hideSensitiveTerms(item.response),
        result: isClosed
          ? item.status === "REJECTED"
            ? "Từ chối"
            : "Đã giải quyết"
          : isOverdue
            ? `Quá hạn ${overdueDays(item)} ngày`
            : "Đang xử lý",
      };
    }),
    unconfirmed: received
      .filter((item) => !item.topicId || !topicById.has(item.topicId))
      .map((item) => ({
        feedbackId: item.feedbackId,
        content: item.content,
        topicId: topicOf(item),
        canProcess: item.canProcess,
      })),
  };
}

export const percent = (part: number, whole: number) =>
  whole ? `${Math.round((part / whole) * 100)}%` : "-";

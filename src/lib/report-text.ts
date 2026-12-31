import { percent, type Report } from "@/lib/report";

/** Người làm báo cáo chọn có nêu tên đơn vị hay không. */
export type UnitNaming = "all" | "best" | "none";

/** Phần trong [[ ]] do đơn vị tự viết, được tô vàng trong file Word. */
export type Section = { heading: string; paragraphs: string[] };

const LISTED = 5;

const decimal = (value: number) => value.toFixed(1).replace(".", ",");

function join(parts: string[]): string {
  return parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} và ${parts.at(-1)}`;
}

const lowerFirst = (value: string) => value.charAt(0).toLowerCase() + value.slice(1);

/** Rút gọn nội dung góp ý để đặt trong câu văn. */
function brief(content: string): string {
  const text = content.replace(/\s+/g, " ").trim().replace(/[.!?;,]+$/, "");

  return text.length > 80 ? `${text.slice(0, 80).replace(/\s\S*$/, "")}...` : text;
}

function comparison({ totals, previous }: Report): string {
  const change = totals.received - previous.received;

  if (previous.received === 0) return "";
  if (change === 0) return `, bằng ${previous.label}`;

  return `, ${change > 0 ? "tăng" : "giảm"} ${Math.abs(change)} ý kiến (${percent(
    Math.abs(change),
    previous.received
  )}) so với ${previous.label}`;
}

function topicParagraph({ topics, totals }: Report): string {
  const groups = new Map<string, Report["topics"]>();

  for (const item of topics) {
    groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  }

  const sentences = [...groups]
    .map(([name, items]) => ({
      name,
      items,
      count: items.reduce((sum, item) => sum + item.count, 0),
    }))
    .sort((a, b) => b.count - a.count)
    .map(({ name, items, count }, index) => {
      if (name === "Khác") return `Có ${count} ý kiến thuộc nội dung khác.`;

      const detail = join(
        items.map((item) => `${item.count} ý kiến về ${lowerFirst(item.name)}`)
      );

      return index === 0
        ? `Nhóm ${lowerFirst(name)} có nhiều ý kiến nhất với ${count} ý kiến, chiếm ${percent(count, totals.received)}, gồm ${detail}.`
        : `Nhóm ${lowerFirst(name)} có ${count} ý kiến, gồm ${detail}.`;
    });

  return `Về nội dung: ${sentences.join(" ").replace(/^./, (c) => c.toLowerCase())}`;
}

function trendParagraph({ trend }: Report): string | null {
  if (trend.length < 2) return null;

  const first = trend[0];
  const last = trend[trend.length - 1];
  const move = (from: number, to: number) =>
    from === to
      ? `giữ ở mức ${to}`
      : `${to > from ? "tăng" : "giảm"} từ ${from} ${to > from ? "lên" : "xuống"} ${to}`;

  return `Từ ${first.name} đến ${last.name}, số ý kiến tiếp nhận mỗi kỳ ${move(first.received, last.received)}, số ý kiến xử lý xong ${move(first.closed, last.closed)}, số còn tồn cuối kỳ ${move(first.remaining, last.remaining)}.`;
}

const rate = (unit: { onTime: number; withDeadline: number }) =>
  unit.withDeadline ? unit.onTime / unit.withDeadline : -1;

function unitParagraph({ units }: Report, naming: UnitNaming): string | null {
  const active = units.filter((unit) => unit.closed > 0);

  if (naming === "none" || active.length === 0 || units.length < 2) return null;

  if (naming === "best") {
    const top = Math.max(...active.map(rate));
    const best = active.filter((unit) => rate(unit) === top);

    return top <= 0
      ? null
      : `${join(best.map((unit) => unit.name))} có tỷ lệ xử lý đúng hạn cao nhất, đạt ${Math.round(top * 100)}%.`;
  }

  return `${[...active]
    .sort((a, b) => rate(b) - rate(a))
    .map(
      (unit) =>
        `${unit.name} xử lý xong ${unit.closed} ý kiến${
          unit.withDeadline
            ? `, đúng hạn ${percent(unit.onTime, unit.withDeadline)}`
            : ""
        }`
    )
    .join(". ")}.`;
}

function overdueParagraph(report: Report, naming: UnitNaming): string | null {
  const { overdueItems } = report;

  if (overdueItems.length === 0) return null;

  const listed = overdueItems.slice(0, LISTED).map((item) => {
    const unit = naming === "all" ? `${item.unit}, ` : "";

    return `"${brief(item.content)}" (${unit}quá hạn ${item.days} ngày)`;
  });
  const rest = overdueItems.length - listed.length;

  return `Có ${overdueItems.length} ý kiến đã quá hạn: ${listed.join("; ")}${
    rest > 0 ? `; và ${rest} ý kiến khác` : ""
  }.`;
}

export function writeReport(report: Report, naming: UnitNaming): Section[] {
  const { totals, units, repeats, escalations } = report;
  const total = totals.opening + totals.received;
  const inTime = totals.remaining - totals.overdue;
  const keep = (items: (string | null | false)[]) =>
    items.filter((item): item is string => Boolean(item));

  return [
    {
      heading: "1. Tình hình tiếp nhận",
      paragraphs: keep([
        totals.received === 0
          ? `Trong kỳ, hệ thống không tiếp nhận ý kiến mới. Có ${totals.opening} ý kiến từ kỳ trước chuyển sang.`
          : `Trong kỳ, hệ thống tiếp nhận ${totals.received} ý kiến mới${comparison(report)}. ${
              totals.opening > 0
                ? `Cùng với ${totals.opening} ý kiến từ kỳ trước chuyển sang, tổng số ý kiến phải giải quyết là ${total}.`
                : "Không có ý kiến tồn từ kỳ trước."
            }`,
        totals.received > 0 && topicParagraph(report),
        naming === "all" &&
          units.length > 1 &&
          totals.received > 0 &&
          `Theo đơn vị: ${join(
            [...units]
              .filter((unit) => unit.received > 0)
              .sort((a, b) => b.received - a.received)
              .map((unit) => `${unit.name} có ${unit.received} ý kiến`)
          )}.`,
        repeats.length > 0 &&
          `Một số vấn đề được phản ánh nhiều lần: ${join(
            repeats
              .slice(0, LISTED)
              .map(
                (item) =>
                  `${item.mailbox} có ${item.count} ý kiến về ${lowerFirst(item.topic)}`
              )
          )}. Đây là những nơi cần kiểm tra tổng thể thay vì xử lý từng việc.`,
        trendParagraph(report),
      ]),
    },
    {
      heading: "2. Kết quả giải quyết",
      paragraphs: keep([
        total === 0
          ? "Trong kỳ không có ý kiến phải giải quyết."
          : `Đến hết ngày ${report.asOf}, đã xử lý xong ${totals.closed} trên ${total} ý kiến, đạt ${percent(totals.closed, total)}.${
              totals.closed > 0
                ? ` Trong đó ${report.resolved} ý kiến được giải quyết và ${report.rejected} ý kiến không được chấp nhận; ${report.answered} ý kiến đã có phản hồi cho người gửi.`
                : ""
            }${
              totals.withDeadline > 0
                ? ` Có ${totals.onTime} trên ${totals.withDeadline} ý kiến được xử lý đúng hạn, đạt ${percent(totals.onTime, totals.withDeadline)}.`
                : ""
            }${
              report.averageDays !== null
                ? ` Thời gian xử lý trung bình là ${decimal(report.averageDays)} ngày.`
                : ""
            }`,
        unitParagraph(report, naming),
        escalations.sent + escalations.accepted + escalations.returned > 0 &&
          `Trong kỳ có ${escalations.sent} lượt kiến nghị lên cấp trên; các phòng ban tiếp nhận ${escalations.accepted} lượt và trả lại ${escalations.returned} lượt.`,
        report.published > 0 &&
          `Đơn vị đã công khai kết quả của ${report.published} ý kiến để cán bộ, chiến sĩ theo dõi.`,
      ]),
    },
    {
      heading: "3. Tồn tại và nguyên nhân",
      paragraphs: keep([
        totals.remaining === 0
          ? "Không còn ý kiến tồn đọng khi kết thúc kỳ."
          : `Đến cuối kỳ còn ${totals.remaining} ý kiến chưa xử lý xong${
              naming === "all" && units.length > 1
                ? `, gồm ${join(
                    units
                      .filter((unit) => unit.remaining > 0)
                      .map((unit) => `${unit.name} ${unit.remaining} ý kiến`)
                  )}`
                : ""
            }.`,
        overdueParagraph(report, naming),
        "[[Nguyên nhân chậm và những khó khăn, vướng mắc trong kỳ.]]",
      ]),
    },
    {
      heading: "4. Nhận xét, đánh giá",
      paragraphs: [
        "[[Đánh giá chung về tinh thần trách nhiệm, chất lượng giải quyết, vấn đề cán bộ, chiến sĩ quan tâm và dư luận trong đơn vị.]]",
      ],
    },
    {
      heading: "5. Phương hướng và kiến nghị",
      paragraphs: keep([
        totals.remaining > 0 &&
          `Trong thời gian tới, đơn vị tập trung giải quyết ${join(
            keep([
              totals.overdue > 0 && `${totals.overdue} ý kiến quá hạn`,
              inTime > 0 && `${inTime} ý kiến còn lại`,
            ])
          )}.`,
        "[[Biện pháp, phân công thực hiện, thời hạn hoàn thành và nội dung đề nghị cấp trên xem xét.]]",
        `Trên đây là báo cáo kết quả tiếp nhận, giải quyết ý kiến đóng góp ${report.period.label}.`,
      ]),
    },
  ];
}

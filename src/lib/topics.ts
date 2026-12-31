import { removeMarks } from "@/lib/sensitive-terms";

export type Topic = {
  id: string;
  group: string;
  name: string;
  /** Các từ khóa cách nhau bằng dấu phẩy, dùng để gợi ý. */
  keywords: string;
  active: boolean;
};

export const OTHER_TOPIC_ID = "khac";

const LIVING = "Kinh tế, đời sống";
const MILITARY = "Quân sự, chuyên môn";
const POLITICAL = "Chính trị";

const topic = (
  id: string,
  group: string,
  name: string,
  keywords: string
): Topic => ({ id, group, name, keywords, active: true });

/** Dùng khi ADMIN chưa sửa danh sách lần nào. */
export const DEFAULT_TOPICS: Topic[] = [
  topic("an-uong", LIVING, "Ăn uống", "ăn uống, bữa ăn, bữa sáng, bữa trưa, bữa tối, món ăn, thức ăn, thực đơn, suất ăn, cơm, canh, rau, thịt, bếp ăn, nhà bếp"),
  topic("doanh-trai", LIVING, "Doanh trại, điện nước", "doanh trại, quạt, đèn, chiếu sáng, bóng điện, ổ cắm, mất điện, điện, nước, vòi nước, mất nước, nhà tắm, nhà vệ sinh, giường, tủ, mái, dột, thấm, cửa, khóa, wifi, điều hòa, sửa chữa"),
  topic("quan-y", LIVING, "Quân y, vệ sinh", "quân y, bệnh xá, khám bệnh, khám sức khỏe, thuốc, ốm, đau, sức khỏe, muỗi, dịch bệnh, phòng dịch"),
  topic("quan-trang", LIVING, "Quân trang, vật dụng", "quân trang, quân phục, quần áo, giày, dép, mũ, chăn, màn, chiếu, vật dụng"),
  topic("cang-tin", LIVING, "Căng tin, dịch vụ", "căng tin, căn tin, giá bán, hàng hóa, dịch vụ, cắt tóc, giặt"),
  topic("canh-quan", LIVING, "Cảnh quan, môi trường", "cảnh quan, môi trường, cây xanh, cắt tỉa, rác, thùng rác, đọng nước, cống, mùi hôi, sân bãi"),
  topic("huan-luyen", MILITARY, "Huấn luyện, trang bị", "huấn luyện, thao trường, bãi tập, giáo án, học tập, trang bị, dụng cụ tập, thể lực"),
  topic("nen-nep", MILITARY, "Nền nếp, kỷ luật", "nền nếp, kỷ luật, điều lệnh, giờ giấc, trực, gác, nghỉ phép, tranh thủ, ra ngoài, điện thoại"),
  topic("an-toan", MILITARY, "An toàn", "an toàn, tai nạn, cháy, nổ, chập điện, rò điện, dây điện, trơn trượt, nguy hiểm"),
  topic("chinh-sach", POLITICAL, "Chế độ, chính sách", "chế độ, chính sách, phụ cấp, lương, bảo hiểm, trợ cấp, tiêu chuẩn"),
  topic("tinh-than", POLITICAL, "Đời sống tinh thần", "thư viện, sách, báo, tivi, văn nghệ, thể thao, bóng đá, bóng chuyền, giải trí, giao lưu, ngày nghỉ"),
  topic("tac-phong", POLITICAL, "Tác phong, ứng xử", "thái độ, tác phong, ứng xử, quát, mắng, xúc phạm, đánh, công bằng, dân chủ"),
  topic("thi-dua", POLITICAL, "Thi đua, khen thưởng, cán bộ", "thi đua, khen thưởng, biểu dương, xếp loại, đề bạt, bổ nhiệm, công tác cán bộ"),
  topic(OTHER_TOPIC_ID, "Khác", "Khác", ""),
];

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Gợi ý lĩnh vực theo từ khóa; cụm từ dài được tính nhiều điểm hơn.
 * Người viết không bỏ dấu thì so sánh theo bản không dấu.
 */
export function suggestTopic(content: string, topics: Topic[]): string {
  const text = content.normalize("NFC").toLowerCase();
  const plain = removeMarks(text) === text;
  let best = OTHER_TOPIC_ID;
  let bestScore = 0;

  for (const item of topics) {
    if (!item.active) continue;

    let score = 0;

    for (const raw of item.keywords.split(",")) {
      const keyword = raw.trim().normalize("NFC").toLowerCase();

      if (!keyword) continue;

      const pattern = escapeRegExp(plain ? removeMarks(keyword) : keyword);

      if (
        new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "u").test(
          text
        )
      ) {
        score += keyword.split(/\s+/).length;
      }
    }

    if (score > bestScore) {
      best = item.id;
      bestScore = score;
    }
  }

  return best;
}

/** Nhóm các lĩnh vực đang dùng để hiện trong ô chọn. */
export function groupTopics(topics: Topic[]): [group: string, items: Topic[]][] {
  const groups = new Map<string, Topic[]>();

  for (const item of topics) {
    if (item.active) {
      groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
    }
  }

  return [...groups];
}

import { beforeEach, describe, expect, it } from "vitest";

import { createAppsScript, type Result, type Sheets } from "./fake-google";

const HASH = `scrypt$16384$8$1$${"a".repeat(22)}$${"b".repeat(86)}`;
const KEY = (value: string) => value.repeat(64);

let sheets: Sheets;
let app: ReturnType<typeof createAppsScript>;

const call = (action: string, data?: object) => app.call(action, data);

/** Đọc một sheet thành danh sách đối tượng theo tên cột. */
const rows = (name: string) =>
  sheets[name]
    .slice(1)
    .map((row) =>
      Object.fromEntries(sheets[name][0].map((key, i) => [key, row[i]]))
    );

beforeEach(() => {
  const now = new Date();

  sheets = {
    Mailboxes: [
      ["MailboxID", "Name", "Description", "Location", "Status", "UnitID"],
      ["BOX0001", "Nhà ăn", "", "Tầng 1", "ACTIVE", "DV001"],
      ["BOX0002", "Cũ", "", "Tầng 2", "INACTIVE", ""],
    ],
    Feedbacks: [
      ["FeedbackID", "MailboxID", "Content", "Status", "IsPublic", "CreatedAt",
        "UpdatedAt", "RespondedAt", "AssignedUnitID", "OwnerUnitID",
        "EscalationState", "EscalationCount", "DueAt"],
    ],
    Responses: [["ResponseID", "FeedbackID", "AdminID", "Content", "CreatedAt"]],
    Users: [
      ["UserID", "Username", "PasswordHash", "FullName", "Role", "Status",
        "CreatedAt", "UnitID"],
      ["admin", "admin", HASH, "Quản trị", "ADMIN", "ACTIVE", now, ""],
      ["a", "a", HASH, "Cán bộ A", "STAFF", "ACTIVE", now, "DV001"],
      ["b", "b", HASH, "Cán bộ B", "STAFF", "ACTIVE", now, "DV002"],
    ],
    StatusHistory: [
      ["HistoryID", "FeedbackID", "OldStatus", "NewStatus", "ChangedBy",
        "Note", "CreatedAt"],
    ],
    Units: [
      ["UnitID", "Name", "Description", "Status", "CreatedAt", "Type"],
      ["DV001", "Đơn vị A", "", "ACTIVE", now, "UNIT"],
      ["DV002", "Đơn vị B", "", "ACTIVE", now, "UNIT"],
    ],
    AssignmentHistory: [
      ["HistoryID", "FeedbackID", "FromUnitID", "ToUnitID", "ChangedBy",
        "Note", "CreatedAt", "Action"],
    ],
  };
  app = createAppsScript(sheets);
});

/** Gửi góp ý, có thể kèm phản hồi, rồi chuyển sang đã giải quyết. */
function resolved(content = "Quạt hỏng", response = "") {
  const feedbackId = String(
    call("createFeedback", { mailboxId: "BOX0001", content }).feedbackId
  );

  if (response) reply(feedbackId, response);

  expect(
    call("updateFeedbackStatus", {
      feedbackId,
      newStatus: "RESOLVED",
      actorUserId: "a",
    }).success
  ).toBe(true);

  return feedbackId;
}

const reply = (feedbackId: string, content: string, actorUserId = "a", more = {}) =>
  call("addResponse", { feedbackId, content, actorUserId, ...more });

const detail = (feedbackId: string, actorUserId = "admin") =>
  call("getAdminFeedbackDetail", { feedbackId, actorUserId }) as Result & {
    feedback: Result;
    responses: { responseId: string; content: string; publicContent: string }[];
  };

const setPublic = (
  feedbackId: string,
  actorUserId: string,
  isPublic = true,
  more = {}
) =>
  call("reviewFeedbackVisibility", {
    feedbackId,
    actorUserId,
    isPublic,
    ...more,
  });

/** ADMIN duyệt; replace đổi nguyên văn thành bản công khai. */
function approve(
  feedbackId: string,
  actorUserId = "admin",
  replace = (text: string) => text
) {
  const { feedback, responses } = detail(feedbackId);

  return setPublic(feedbackId, actorUserId, true, {
    publicContent: replace(String(feedback.content)),
    publicResponses: responses.map((item) => ({
      responseId: item.responseId,
      content: replace(item.content),
    })),
  });
}

const publicItems = (keyword = "") =>
  call("listPublicResolvedFeedbacks", { keyword }).items as {
    content: string;
    responses: { content: string }[];
  }[];

const lookup = (feedbackId: string) =>
  call("getFeedbackById", { feedbackId }).feedback as Result & {
    responses: { content: string }[];
  };

const SETTINGS = {
  actorUserId: "admin",
  orgName: "Đơn vị thử",
  logoPath: "",
  operatorName: "",
  supportName: "",
  codePrefix: "GY",
  showUnitPublic: true,
  requirePublishApproval: true,
};

describe("chưa chạy setupPublicReview", () => {
  beforeEach(() => {
    call("updateSettings", { ...SETTINGS, codePrefix: "SD330" });
  });

  it("bảy sheet cũ giữ nguyên cấu trúc, không tự tạo sheet", () => {
    const headers = Object.values(sheets).map((sheet) => sheet[0].length);
    const id = resolved("Quạt hỏng", "Đã thay");

    expect(approve(id)).toMatchObject({ success: true, visibility: "PUBLIC" });
    expect(publicItems()).toHaveLength(1);
    expect(reply(id, "Thêm", "a")).toMatchObject({ needsReview: true });
    expect(publicItems()).toHaveLength(0);
    expect(Object.keys(sheets)).toHaveLength(7);
    // Chỉ bốn cột người gửi được thêm, như trước đây.
    expect(sheets.Feedbacks[0].length).toBe(headers[1] + 4);
    expect(Object.values(sheets).filter((s, i) => s[0].length !== headers[i]))
      .toHaveLength(1);
  });

  it("đề nghị hoặc sửa bản công khai thì báo cần cài đặt", () => {
    const id = resolved("Gọi 0900 000 000");

    expect(setPublic(id, "a")).toMatchObject({ errorCode: "SETUP_REQUIRED" });
    expect(approve(id, "admin", () => "Đã che")).toMatchObject({
      errorCode: "SETUP_REQUIRED",
    });
    expect(publicItems()).toHaveLength(0);
  });
});

describe("mặc định: đơn vị tự công khai", () => {
  beforeEach(() => app.run("setupPublicReview"));

  it("STAFF tự che rồi công khai góp ý của đơn vị mình", () => {
    const id = resolved("Gọi 0900 000 000");
    const hide = (text: string) => text.replace("0900 000 000", "[ẩn]");

    expect(detail(id, "a").feedback.canPublish).toBe(true);
    expect(approve(id, "b", hide)).toMatchObject({ errorCode: "FORBIDDEN" });
    expect(approve(id, "a", hide)).toMatchObject({ visibility: "PUBLIC" });
    expect(publicItems()[0].content).toBe("Gọi [ẩn]");
    expect(reply(id, "Đã xong")).toMatchObject({ needsReview: false });
    expect(publicItems()[0].responses).toHaveLength(1);

    // Phản hồi có cụm từ cần che thì tạm ẩn, chính đơn vị xem lại được.
    expect(
      reply(id, "Gọi 0900 000 000", "a", { hasSensitiveTerms: true })
    ).toMatchObject({ needsReview: true });
    expect(publicItems()).toHaveLength(0);
    expect(approve(id, "a", hide)).toMatchObject({ visibility: "PUBLIC" });
    expect(JSON.stringify(publicItems())).not.toContain("0900");
  });
});

describe("khi bật bước duyệt", () => {
  beforeEach(() => {
    app.run("setupPublicReview");
    call("updateSettings", { ...SETTINGS, codePrefix: "SD330" });
  });

  it("chạy lại setupPublicReview không mất dữ liệu", () => {
    setPublic(resolved(), "a");
    app.run("setupPublicReview");
    expect(sheets.PublicReview).toHaveLength(2);
  });

  it("STAFF chỉ đề nghị, ADMIN duyệt mới hiện", () => {
    const id = resolved();

    expect(setPublic(id, "b")).toMatchObject({ errorCode: "FORBIDDEN" });
    expect(setPublic(id, "a")).toMatchObject({ visibility: "PENDING" });
    expect(publicItems()).toHaveLength(0);
    expect(rows("Feedbacks")[0].IsPublic).toBe(false);

    const list = call("listAdminFeedbacks", {
      actorUserId: "admin",
      view: "APPROVAL",
    });

    expect(list).toMatchObject({
      stats: { APPROVAL: 1 },
      items: [{ visibility: "PENDING", publicTexts: ["Quạt hỏng"] }],
    });
    // Đơn vị khác không thấy đề nghị này trong mục chờ duyệt của mình.
    expect(
      call("listAdminFeedbacks", { actorUserId: "b", view: "APPROVAL" }).items
    ).toEqual([]);

    expect(detail(id, "a").feedback.canPublish).toBe(false);
    expect(approve(id)).toMatchObject({ visibility: "PUBLIC", changed: true });
    expect(publicItems()).toHaveLength(1);

    expect(setPublic(id, "a", false)).toMatchObject({ visibility: "PRIVATE" });
    expect(publicItems()).toHaveLength(0);
    expect(detail(id).feedback.visibility).toBe("PRIVATE");
  });

  it("chỉ hiện và chỉ tìm được trên bản đã che, nguyên văn không đổi", () => {
    const original = "=Quạt hỏng, gọi 0900 000 000";
    const id = resolved(original, "Gọi 0900 000 000 nhé");
    const hide = (text: string) => text.replace("0900 000 000", "[ẩn]");

    expect(approve(id, "admin", hide)).toMatchObject({ visibility: "PUBLIC" });
    expect(publicItems()).toMatchObject([
      {
        content: "=Quạt hỏng, gọi [ẩn]",
        responses: [{ content: "Gọi [ẩn] nhé" }],
      },
    ]);
    expect(JSON.stringify(publicItems())).not.toContain("0900");
    expect(publicItems("0900")).toHaveLength(0);
    expect(publicItems("quạt")).toHaveLength(1);

    // Cán bộ và người giữ mã đầy đủ đọc được nguyên văn.
    expect(detail(id).feedback).toMatchObject({
      content: original,
      publicContent: "=Quạt hỏng, gọi [ẩn]",
    });
    expect(lookup(id).content).toBe(original);
    expect(rows("Feedbacks")[0].Content).toBe(original);

    // Duyệt lại bằng nguyên văn thì bỏ bản đã che.
    expect(approve(id)).toMatchObject({ visibility: "PUBLIC", changed: false });
    expect(publicItems("0900")).toHaveLength(1);
    expect(detail(id).feedback.publicContent).toBeNull();
    // Cập nhật đúng dòng cũ, không thêm dòng trùng.
    expect(sheets.PublicReview).toHaveLength(1 + 3);
  });

  it("mã cũ không có đuôi bí mật chỉ đọc được bản đã che", () => {
    const id = resolved("Gọi 0900 000 000", "Đã gọi 0900 000 000");

    approve(id, "admin", (text) => text.replace("0900 000 000", "[ẩn]"));

    const old = id.slice(0, -9);

    for (const name of ["Feedbacks", "Responses", "PublicReview"]) {
      sheets[name].forEach((row) => {
        const index = row.indexOf(id);
        if (index !== -1) row[index] = old;
      });
    }

    const result = lookup(old);

    expect(result.content).toBe("Gọi [ẩn]");
    expect(JSON.stringify(result)).not.toContain("0900");
  });

  it("phản hồi mới của STAFF phải duyệt lại, của ADMIN thì không", () => {
    const id = resolved();

    approve(id);
    expect(reply(id, "ADMIN trả lời", "admin")).toMatchObject({
      needsReview: false,
    });
    expect(publicItems()[0].responses).toHaveLength(1);
    expect(reply(id, "STAFF trả lời")).toMatchObject({ needsReview: true });
    expect(publicItems()).toHaveLength(0);
    expect(detail(id).feedback.visibility).toBe("PENDING");

    approve(id);
    expect(publicItems()[0].responses).toHaveLength(2);
    // Next.js báo phản hồi có cụm từ cần che thì cả ADMIN cũng phải xem lại.
    expect(
      reply(id, "Gọi 0900 000 000", "admin", { hasSensitiveTerms: true })
    ).toMatchObject({ needsReview: true });
    expect(publicItems()).toHaveLength(0);
  });

  it("có phản hồi mới trong lúc duyệt thì phải duyệt lại", () => {
    const id = resolved();

    reply(id, "Vừa thêm");
    expect(
      setPublic(id, "admin", true, { publicContent: "Quạt", publicResponses: [] })
    ).toMatchObject({ errorCode: "CONFLICT" });
    // Web bản cũ không gửi bản đã duyệt nên không công khai được.
    expect(
      call("updateFeedbackVisibility", {
        feedbackId: id,
        actorUserId: "admin",
        isPublic: true,
      }).success
    ).toBe(false);
    expect(publicItems()).toHaveLength(0);
  });

  it("góp ý đã công khai từ trước vẫn hiện như cũ", () => {
    resolved();
    sheets.Feedbacks[1][4] = true;
    expect(publicItems()).toHaveLength(1);
  });
});

describe("cài đặt", () => {
  it("chỉ ADMIN sửa được và từ chối giá trị sai", () => {
    expect(call("updateSettings", { ...SETTINGS, actorUserId: "a" }))
      .toMatchObject({ errorCode: "FORBIDDEN" });

    for (const wrong of [
      { logoPath: "https://example.com/a.png" },
      { logoPath: "/branding/../a.png" },
      { codePrefix: "G-Y" },
      { orgName: "" },
      { showUnitPublic: "false" },
    ]) {
      expect(call("updateSettings", { ...SETTINGS, ...wrong })).toMatchObject({
        errorCode: "INVALID_INPUT",
      });
    }

    expect(call("getPublicSettings").settings).toMatchObject({
      orgName: "SƯ ĐOÀN 330",
      codePrefix: "SD330",
    });
  });

  it("đổi tiền tố thì mã cũ vẫn tra cứu được và số thứ tự nối tiếp", () => {
    const first = resolved("Góp ý một");

    expect(first).toMatch(/^SD330-BOX0001-000001-[2-9A-HJKMNP-Z]{8}$/);
    expect(call("updateSettings", SETTINGS).success).toBe(true);

    const second = resolved("Góp ý hai");

    expect(second).toMatch(/^GY-BOX0001-000002-/);
    expect(lookup(first).content).toBe("Góp ý một");
    expect(lookup(second).content).toBe("Góp ý hai");
  });

  it("ẩn đơn vị với người ngoài nhưng góp ý vẫn về đúng đơn vị", () => {
    const names = () => [
      (call("listActiveMailboxes") as unknown as Result[])[0].unitName,
      (call("getMailboxById", { mailboxId: "BOX0001" }).mailbox as Result)
        .unitName,
    ];

    expect(names()).toEqual(["Đơn vị A", "Đơn vị A"]);
    call("updateSettings", { ...SETTINGS, showUnitPublic: false });
    expect(names()).toEqual(["", ""]);
    resolved();
    expect(rows("Feedbacks")[0].AssignedUnitID).toBe("DV001");
  });
});

describe("giới hạn lượt gửi", () => {
  const send = (device: string, network: string) =>
    call("consumeFeedbackRateLimit", {
      deviceKey: KEY(device),
      networkKey: KEY(network),
    }).allowed;

  it("chặn theo thiết bị, không chặn người khác cùng mạng", () => {
    for (let i = 0; i < 5; i++) expect(send("a", "f")).toBe(true);
    expect(send("a", "f")).toBe(false);
    expect(send("b", "f")).toBe(true);
  });

  it("đổi thiết bị liên tục vẫn bị chặn theo mạng", () => {
    const allowed = Array.from({ length: 65 }, (_, i) =>
      call("consumeFeedbackRateLimit", {
        deviceKey: i.toString(16).padStart(64, "0"),
        networkKey: KEY("f"),
      }).allowed
    );

    expect(allowed.filter(Boolean)).toHaveLength(60);
  });
});

describe("báo cáo và lĩnh vực", () => {
  const RANGE = { from: "2020-01-01T00:00:00Z", to: "2100-01-01T00:00:00Z" };
  const report = (actorUserId: string, more = {}) =>
    call("getReportData", { ...RANGE, actorUserId, ...more }) as Result & {
      items: Result[];
    };
  const setTopic = (feedbackId: string, actorUserId: string, topicId = "an-uong") =>
    call("setFeedbackTopics", { actorUserId, items: [{ feedbackId, topicId }] });

  it("xem được báo cáo khi chưa có sheet lĩnh vực, nhưng chưa lưu được", () => {
    const id = resolved("Quạt hỏng", "Đã thay");

    expect(report("admin").items).toMatchObject([
      {
        feedbackId: id,
        status: "RESOLVED",
        topicId: null,
        responseCount: 1,
        content: "Quạt hỏng",
        response: "Đã thay",
      },
    ]);
    expect(setTopic(id, "a")).toMatchObject({ errorCode: "SETUP_REQUIRED" });
    expect(Object.keys(sheets)).toHaveLength(7);
  });

  it("STAFF chỉ nhận góp ý của đơn vị mình và không ai nhận tên người gửi", () => {
    call("createFeedback", {
      mailboxId: "BOX0001",
      content: "Quạt hỏng",
      senderName: "Nguyễn Văn Kín",
    });

    expect(report("a").items).toHaveLength(1);
    // Không xem được đơn vị khác dù tự đổi bộ lọc.
    expect(report("b", { unitId: "DV001" }).items).toHaveLength(0);
    expect(report("admin", { unitId: "DV002" }).items).toHaveLength(0);
    expect(JSON.stringify(report("admin"))).not.toContain("Kín");
  });

  it("đơn vị phụ trách mới sửa được lĩnh vực, sửa lại không thêm dòng", () => {
    app.run("setupFeedbackTopics");

    const id = resolved();

    expect(setTopic(id, "b")).toMatchObject({ errorCode: "FORBIDDEN" });
    expect(setTopic(id, "a").success).toBe(true);
    expect(setTopic(id, "a", "an-toan").success).toBe(true);
    expect(sheets.FeedbackTopics).toHaveLength(2);
    expect(detail(id).feedback.topicId).toBe("an-toan");
    expect(report("admin").items[0].topicId).toBe("an-toan");

    app.run("setupFeedbackTopics");
    expect(sheets.FeedbackTopics).toHaveLength(2);
  });

  it("chỉ ADMIN sửa được danh sách lĩnh vực", () => {
    const topics = [
      { id: "moi", group: "Khác", name: "Mới", keywords: "", active: true },
    ];

    expect(call("getTopics", { actorUserId: "a" }).topics).toBeNull();
    expect(call("updateTopics", { actorUserId: "a", topics })).toMatchObject({
      errorCode: "FORBIDDEN",
    });
    expect(
      call("updateTopics", { actorUserId: "admin", topics: [...topics, ...topics] })
    ).toMatchObject({ errorCode: "INVALID_INPUT" });
    expect(call("updateTopics", { actorUserId: "admin", topics }).success).toBe(true);
    expect(call("getTopics", { actorUserId: "a" }).topics).toEqual(topics);
  });
});

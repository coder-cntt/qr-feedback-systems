import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { closePool, query } from "@/lib/db";
import { findSensitiveTerms } from "@/lib/sensitive-terms";
import { getSessionActor } from "@/lib/backend/users";
import { listActiveMailboxes } from "@/lib/backend/mailboxes";
import {
  call,
  getRevalidated,
  HASH,
  resetDatabase,
  resetRevalidated,
  send,
  type Result,
} from "./helpers";

beforeEach(resetDatabase);
afterAll(closePool);

const resolve = (feedbackId: string, actorUserId = "a") =>
  call("updateFeedbackStatus", {
    feedbackId,
    newStatus: "RESOLVED",
    actorUserId,
  });
const lookup = async (feedbackId: string) =>
  (await call("getFeedbackById", { feedbackId })).feedback as Result;
const publicTotal = async () =>
  (
    (await call("listPublicResolvedFeedbacks")).pagination as { total: number }
  ).total;
const detail = async (feedbackId: string, actorUserId = "admin") =>
  (await call("getAdminFeedbackDetail", { feedbackId, actorUserId }))
    .feedback as Result;

describe("gửi góp ý", () => {
  it("cấp mã có đuôi ngẫu nhiên và tự về đơn vị phụ trách", async () => {
    const id = await send();

    expect(id).toMatch(/^SD330-BOX0001-000001-[2-9A-HJKMNP-Z]{8}$/);
    expect(await detail(id)).toMatchObject({
      assignedUnitId: "DV001",
      ownerUnitName: "Đơn vị A",
      status: "NEW",
      visibility: "PRIVATE",
    });
  });

  it("20 người gửi cùng lúc không trùng số thứ tự", async () => {
    const ids = await Promise.all(Array.from({ length: 20 }, () => send()));
    const numbers = ids.map((id) => Number(id.split("-")[2]));

    expect(numbers.sort((x, y) => x - y)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1)
    );
  });

  it("từ chối hòm thư ngừng hoạt động và không mất số thứ tự", async () => {
    await query("UPDATE mailboxes SET status = 'INACTIVE' WHERE id = 'BOX0001'");
    expect(
      await call("createFeedback", { mailboxId: "BOX0001", content: "x" })
    ).toMatchObject({ success: false, errorCode: "CONFLICT" });
    await query("UPDATE mailboxes SET status = 'ACTIVE' WHERE id = 'BOX0001'");
    expect(await send()).toContain("-000001-");
  });

  it("đổi tiền tố không làm hỏng mã đã cấp", async () => {
    const old = await send();
    await query("UPDATE settings SET code_prefix = 'GY'");

    expect(await send()).toMatch(/^GY-BOX0001-000002-/);
    expect((await lookup(old)).feedbackId).toBe(old);
  });
});

describe("tra cứu", () => {
  it("chỉ hiện nội dung khi đã xử lý xong, gõ chữ thường vẫn được", async () => {
    const id = await send();
    await call("addResponse", {
      feedbackId: id,
      content: "Đã sửa",
      actorUserId: "a",
    });

    expect(await lookup(id)).toMatchObject({
      canViewContent: false,
      content: "",
      responses: [],
    });

    await resolve(id);

    const found = await lookup(` ${id.toLowerCase()} `);
    expect(found).toMatchObject({ canViewContent: true, isPublic: false });
    expect(found.responses).toHaveLength(1);
  });

  it("mã cũ không có đuôi thì không xem được khi chưa công khai", async () => {
    await query(
      `INSERT INTO feedbacks (id, mailbox_id, content, status, has_secret)
       VALUES ('SD330-BOX0001-000009', 'BOX0001', 'Bí mật', 'RESOLVED', false)`
    );

    expect(await lookup("SD330-BOX0001-000009")).toMatchObject({
      canViewContent: false,
      content: "",
    });
  });

  it("không trả thông tin người gửi hay lịch sử nội bộ", async () => {
    const id = await send();
    await resolve(id);

    expect(Object.keys(await lookup(id)).sort()).toEqual([
      "canViewContent",
      "content",
      "createdAt",
      "feedbackId",
      "hasSecret",
      "isPublic",
      "mailboxId",
      "respondedAt",
      "responses",
      "status",
      "updatedAt",
    ]);
  });
});

describe("quyền xử lý", () => {
  it("đơn vị khác chỉ được xem", async () => {
    const id = await send();

    for (const actorUserId of ["b", "p", "none"]) {
      expect(await resolve(id, actorUserId)).toMatchObject({
        success: false,
        errorCode: "FORBIDDEN",
      });
      expect((await detail(id, actorUserId)).canProcess).toBe(false);
    }
  });

  it("thông tin người gửi chỉ ADMIN xem được", async () => {
    const { feedbackId } = await call("createFeedback", {
      mailboxId: "BOX0001",
      content: "x",
      senderName: "Người gửi",
    });
    const read = (actorUserId: string) =>
      call("getAdminFeedbackDetail", { feedbackId, actorUserId });

    expect((await read("admin")).sender).toMatchObject({ name: "Người gửi" });
    expect((await read("a")).sender).toBeNull();
    expect(JSON.stringify(await read("a"))).not.toContain("Người gửi");
  });

  it("tài khoản bị khóa mất quyền ngay và phiên cũ hết hiệu lực", async () => {
    const id = await send();
    expect(await getSessionActor("a", 1)).toMatchObject({ unitId: "DV001" });

    await call("updateUserStatus", {
      userId: "a",
      status: "INACTIVE",
      actorUserId: "admin",
    });

    expect(await getSessionActor("a", 1)).toBeNull();
    expect(await resolve(id)).toMatchObject({ errorCode: "FORBIDDEN" });

    await call("updateUserStatus", {
      userId: "a",
      status: "ACTIVE",
      actorUserId: "admin",
    });
    expect(await getSessionActor("a", 1)).toBeNull();
    expect(await getSessionActor("a", 3)).not.toBeNull();
  });

  it("STAFF không gọi được chức năng của ADMIN", async () => {
    const id = await send();
    const attempts = [
      call("listUsers", { actorUserId: "a" }),
      call("createUnit", { name: "X", actorUserId: "a" }),
      call("assignFeedbackUnit", {
        feedbackId: id,
        unitId: "DV002",
        actorUserId: "a",
      }),
      call("getAdminSettings", { actorUserId: "a" }),
      call("resetUserPassword", {
        userId: "admin",
        passwordHash: HASH,
        actorUserId: "a",
      }),
    ];

    for (const result of await Promise.all(attempts)) {
      expect(result).toMatchObject({ success: false, errorCode: "FORBIDDEN" });
    }
  });

  it("không khóa được ADMIN cuối cùng, kể cả khi hai người khóa nhau", async () => {
    const lock = (userId: string, actorUserId: string) =>
      call("updateUserStatus", { userId, status: "INACTIVE", actorUserId });

    expect(await lock("admin", "admin")).toMatchObject({
      errorCode: "CONFLICT",
    });

    await query(
      `INSERT INTO users (id, username, password_hash, full_name, role)
       VALUES ('admin2', 'admin2', $1, 'Hai', 'ADMIN')`,
      [HASH]
    );
    await Promise.all([lock("admin", "admin2"), lock("admin2", "admin")]);

    const rows = await query(
      "SELECT 1 FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'"
    );
    expect(rows).toHaveLength(1);
  });
});

describe("kiến nghị cấp trên", () => {
  const escalate = (feedbackId: string, note = "Vượt khả năng") =>
    call("escalateFeedback", {
      feedbackId,
      unitId: "DV003",
      note,
      actorUserId: "a",
    });
  const respond = (feedbackId: string, decision: string, note = "") =>
    call("respondEscalation", { feedbackId, decision, note, actorUserId: "p" });

  it("trả lại rồi kiến nghị lần hai thì ADMIN quyết định", async () => {
    const id = await send();

    expect(await escalate(id, "")).toMatchObject({ errorCode: "INVALID_INPUT" });
    expect(await escalate(id)).toMatchObject({ success: true });
    expect(await detail(id)).toMatchObject({
      status: "IN_PROGRESS",
      assignedUnitId: "DV003",
      ownerUnitName: "Đơn vị A",
      escalationState: "PENDING",
    });
    // Chờ trả lời thì cả hai bên chưa được xử lý.
    expect(await resolve(id, "a")).toMatchObject({ success: false });
    expect(await resolve(id, "p")).toMatchObject({ errorCode: "CONFLICT" });

    expect(await respond(id, "RETURN")).toMatchObject({
      errorCode: "INVALID_INPUT",
    });
    expect(await respond(id, "RETURN", "Đơn vị tự làm")).toMatchObject({
      success: true,
    });
    expect(await detail(id)).toMatchObject({
      assignedUnitId: "DV001",
      escalationState: "RETURNED",
    });

    await escalate(id);
    expect(await detail(id)).toMatchObject({
      assignedUnitId: "DV001",
      escalationState: "ADMIN_REVIEW",
    });
    expect(await resolve(id, "a")).toMatchObject({ errorCode: "CONFLICT" });

    await call("assignFeedbackUnit", {
      feedbackId: id,
      unitId: "DV003",
      actorUserId: "admin",
    });
    expect(await detail(id)).toMatchObject({
      escalationState: "ACCEPTED",
      ownerUnitName: "Đơn vị A",
    });
    expect(await resolve(id, "p")).toMatchObject({ success: true });
  });

  it("bấm liên tiếp chỉ tạo một kiến nghị", async () => {
    const id = await send();
    const results = await Promise.all([
      escalate(id),
      escalate(id),
      escalate(id),
    ]);

    expect(results.filter((item) => item.success)).toHaveLength(1);
    expect(
      await query("SELECT 1 FROM assignment_history WHERE feedback_id = $1", [
        id,
      ])
    ).toHaveLength(1);
  });

  it("hạn xử lý: đơn vị 7 ngày, phòng ban 3 ngày", async () => {
    const id = await send();
    const days = async () =>
      Math.round(
        (new Date((await detail(id)).dueAt as string).getTime() - Date.now()) /
          86_400_000
      );

    expect(await days()).toBe(7);
    await escalate(id);
    expect(await days()).toBe(3);
    await respond(id, "ACCEPT");
    expect(await days()).toBe(7);
  });
});

describe("duyệt trước khi công khai", () => {
  const publish = (
    feedbackId: string,
    actorUserId: string,
    isPublic = true
  ) =>
    call("updateFeedbackVisibility", { feedbackId, isPublic, actorUserId });

  it("STAFF chỉ đề nghị, ADMIN duyệt mới hiện", async () => {
    const id = await send();
    await resolve(id);

    expect(await publish(id, "a")).toMatchObject({
      visibility: "PENDING",
      isPublic: false,
    });
    expect(await publicTotal()).toBe(0);

    const list = await call("listAdminFeedbacks", {
      view: "APPROVAL",
      actorUserId: "admin",
    });
    expect(list.items).toHaveLength(1);
    expect(list.stats).toMatchObject({ APPROVAL: 1 });

    resetRevalidated();
    expect(await publish(id, "admin")).toMatchObject({ visibility: "PUBLIC" });
    expect(getRevalidated()).toContain("public-feedback");
    expect(await publicTotal()).toBe(1);
  });

  it("phản hồi mới của STAFF phải duyệt lại, của ADMIN thì không", async () => {
    const id = await send();
    await resolve(id);
    await publish(id, "admin");

    const reply = (actorUserId: string) =>
      call("addResponse", { feedbackId: id, content: "Thêm", actorUserId });

    expect(await reply("admin")).toMatchObject({ needsReview: false });
    expect(await publicTotal()).toBe(1);
    expect(await reply("a")).toMatchObject({ needsReview: true });
    expect(await publicTotal()).toBe(0);
  });

  it("tắt bước duyệt thì đơn vị tự công khai được", async () => {
    await query("UPDATE settings SET require_publish_approval = false");
    const id = await send();
    await resolve(id);

    expect(await publish(id, "a")).toMatchObject({ visibility: "PUBLIC" });
  });

  it("góp ý chưa giải quyết không hiện dù đã bật công khai", async () => {
    const id = await send();
    await publish(id, "admin");

    expect(await publicTotal()).toBe(0);
    expect((await lookup(id)).content).toBe("");
  });
});

describe("cài đặt", () => {
  const settings = {
    orgName: "Tên chung",
    logoPath: "",
    operatorName: "",
    supportName: "",
    codePrefix: "gy",
    showUnitPublic: true,
    requirePublishApproval: true,
  };
  const save = (changes: object = {}) =>
    call("updateSettings", { ...settings, ...changes, actorUserId: "admin" });

  it("mặc định ẩn đơn vị, bật thì mới hiện", async () => {
    const unitNames = async () =>
      (await listActiveMailboxes()).map((item) => item.unitName);

    expect(await unitNames()).toEqual(["", "", ""]);
    expect(await save()).toMatchObject({ success: true });
    expect(getRevalidated()).toEqual(["settings", "mailboxes"]);
    expect(await unitNames()).toEqual(["Đơn vị A", "Đơn vị B", ""]);
    expect(await send()).toMatch(/^GY-/);
  });

  it("từ chối logo ngoài và tiền tố sai", async () => {
    for (const changes of [
      { logoPath: "https://example.com/a.png" },
      { logoPath: "/branding/../secret" },
      { codePrefix: "a b" },
      { orgName: " " },
      { showUnitPublic: "true" },
    ]) {
      expect(await save(changes)).toMatchObject({ errorCode: "INVALID_INPUT" });
    }
  });
});

describe("đơn vị và hòm thư", () => {
  it("gán đơn vị thì góp ý chưa phân công tự chuyển theo", async () => {
    const id = await send("BOX0003");
    const result = await call("updateMailbox", {
      mailboxId: "BOX0003",
      name: "Đã gán",
      location: "Khu C",
      status: "ACTIVE",
      unitId: "DV002",
      actorUserId: "admin",
    });

    expect(result.routedCount).toBe(1);
    expect((await detail(id)).assignedUnitId).toBe("DV002");
  });

  it("không cho ngừng đơn vị còn hòm thư hoặc góp ý đang mở", async () => {
    const stop = () =>
      call("updateUnit", {
        unitId: "DV001",
        name: "Đơn vị A",
        type: "UNIT",
        status: "INACTIVE",
        actorUserId: "admin",
      });

    await send();
    expect((await stop()).message).toContain("1 hòm thư");
    await query("UPDATE mailboxes SET unit_id = NULL WHERE unit_id = 'DV001'");
    expect((await stop()).message).toContain("1 góp ý");
  });

  it("tạo cùng lúc không trùng mã, tên đơn vị không trùng", async () => {
    const boxes = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        call("createMailbox", {
          name: `Mới ${index}`,
          location: "Khu D",
          actorUserId: "admin",
        })
      )
    );
    const ids = boxes.map(
      (item) => (item.mailbox as { mailboxId: string }).mailboxId
    );

    expect(ids.sort()).toEqual([
      "BOX0004",
      "BOX0005",
      "BOX0006",
      "BOX0007",
      "BOX0008",
    ]);
    expect(
      await call("createUnit", { name: "đơn vị a", actorUserId: "admin" })
    ).toMatchObject({ errorCode: "CONFLICT" });
  });
});

describe("danh sách", () => {
  it("số đếm và bộ lọc theo từng người xem", async () => {
    await send("BOX0001", "Vòi nước hỏng");
    await send("BOX0002", "Đèn hỏng");
    await send("BOX0003");
    await query(
      "UPDATE feedbacks SET due_at = now() - interval '1 day' WHERE mailbox_id <> 'BOX0003'"
    );
    const list = (actorUserId: string, filter: object = {}) =>
      call("listAdminFeedbacks", { actorUserId, ...filter });

    expect((await list("admin")).stats).toMatchObject({
      total: 3,
      NEW: 3,
      UNASSIGNED: 1,
      OVERDUE: 2,
    });
    expect((await list("a")).stats).toMatchObject({
      total: 3,
      MY_UNIT_OPEN: 1,
      OVERDUE: 1,
    });
    expect((await list("a", { unitId: "MINE" })).items).toHaveLength(1);
    expect((await list("none", { unitId: "MINE" })).items).toHaveLength(0);
    expect((await list("admin", { unitId: "NONE" })).items).toHaveLength(1);
    // Tìm tiếng Việt: chữ hoa và kiểu gõ dấu tách rời vẫn khớp.
    expect(
      (await list("admin", { keyword: "ĐÈN".normalize("NFD") })).items
    ).toHaveLength(1);
    expect((await list("admin", { keyword: "100%_'" })).items).toHaveLength(0);
  });
});

describe("giới hạn lượt gửi", () => {
  const key = (character: string) => character.repeat(64);

  it("chặn theo thiết bị, không chặn người khác cùng mạng", async () => {
    const consume = (device: string) =>
      call("consumeFeedbackRateLimit", {
        deviceKey: key(device),
        networkKey: key("f"),
      });

    for (let count = 0; count < 5; count++) {
      expect(await consume("a")).toMatchObject({ allowed: true });
    }
    expect(await consume("a")).toMatchObject({ allowed: false });
    expect(await consume("b")).toMatchObject({ allowed: true });
  });

  it("khóa đăng nhập sau 5 lần sai và mở lại khi hết hạn", async () => {
    const input = { username: "Admin", networkKey: key("c") };

    for (let count = 0; count < 5; count++) {
      await call("recordLoginFailure", input);
    }
    expect(await call("checkLoginRateLimit", input)).toMatchObject({
      allowed: false,
    });
    await query("UPDATE rate_limits SET expires_at = now() - interval '1 s'");
    expect(await call("checkLoginRateLimit", input)).toMatchObject({
      allowed: true,
    });
  });
});

describe("nhắc cụm từ cần đọc kỹ", () => {
  it.each([
    ["Tiểu đoàn 14 cần quạt", ["Tiểu đoàn 14"]],
    ["Nhà ăn c3d1 hỏng đèn", ["c3d1"]],
    ["Gọi 0912 345 678 nhé", ["0912 345 678"]],
    ["Vòi nước tầng 2 hỏng 3 cái, cần 50 ghế", []],
    ["Đại đội rất nhiệt tình", []],
  ])("%s", (content, expected) => {
    expect(findSensitiveTerms([content])).toEqual(expected);
  });
});

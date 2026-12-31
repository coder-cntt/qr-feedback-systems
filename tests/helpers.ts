import { readdir, readFile } from "node:fs/promises";
import { revalidateTag } from "next/cache";
import { vi } from "vitest";

import { query } from "@/lib/db";
import { callBackend, type Action } from "@/lib/backend";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

/** Các nhóm cache đã bị xóa kể từ lần gọi resetRevalidated() gần nhất. */
export function getRevalidated(): string[] {
  return vi.mocked(revalidateTag).mock.calls.map(([tag]) => tag);
}

export function resetRevalidated(): void {
  vi.mocked(revalidateTag).mockClear();
}

export type Result = Record<string, unknown> & {
  success: boolean;
  errorCode?: string;
  message: string;
};

export function call(action: Action, data: Record<string, unknown> = {}) {
  return callBackend<Result>(action, data);
}

export const HASH = `scrypt$16384$8$1$${"a".repeat(22)}$${"b".repeat(86)}`;

/** Xóa trắng rồi tạo: ADMIN, hai đơn vị, một phòng ban, mỗi nơi một STAFF. */
export async function resetDatabase() {
  const url = process.env.TEST_DATABASE_URL;

  // Toàn bộ bảng bị xóa nên bắt buộc là cơ sở dữ liệu riêng cho kiểm thử.
  if (!url || !/test/i.test(new URL(url).pathname)) {
    throw new Error(
      'Cần TEST_DATABASE_URL trỏ tới cơ sở dữ liệu có chữ "test" trong tên.'
    );
  }

  process.env.DATABASE_URL = url;
  await query("DROP SCHEMA public CASCADE");
  await query("CREATE SCHEMA public");

  const folder = new URL("../db/migrations/", import.meta.url);

  for (const name of (await readdir(folder)).sort()) {
    await query(await readFile(new URL(name, folder), "utf8"));
  }

  await query(
    `INSERT INTO units (id, name, type) VALUES
       ('DV001', 'Đơn vị A', 'UNIT'), ('DV002', 'Đơn vị B', 'UNIT'),
       ('DV003', 'Phòng Một', 'DEPARTMENT')`
  );
  await query(
    `INSERT INTO users (id, username, password_hash, full_name, role, unit_id) VALUES
       ('admin', 'admin', $1, 'Quản trị', 'ADMIN', NULL),
       ('a', 'a.a', $1, 'Cán bộ A', 'STAFF', 'DV001'),
       ('b', 'b.b', $1, 'Cán bộ B', 'STAFF', 'DV002'),
       ('p', 'p.p', $1, 'Cán bộ phòng', 'STAFF', 'DV003'),
       ('none', 'n.n', $1, 'Chưa có đơn vị', 'STAFF', NULL)`,
    [HASH]
  );
  await query(
    `INSERT INTO mailboxes (id, name, location, unit_id) VALUES
       ('BOX0001', 'Hòm thư A', 'Khu A', 'DV001'),
       ('BOX0002', 'Hòm thư B', 'Khu B', 'DV002'),
       ('BOX0003', 'Chưa gán', 'Khu C', NULL)`
  );
  resetRevalidated();
}

export async function send(mailboxId = "BOX0001", content = "Nội dung thử") {
  const result = await call("createFeedback", { mailboxId, content });

  return result.feedbackId as string;
}

// Tạo và nâng cấp bảng: npm run db:migrate
// Mỗi file trong db/migrations chỉ chạy một lần; chạy lại vẫn an toàn.
import { readdir, readFile } from "node:fs/promises";

import { connect } from "./lib/connect.mjs";

const folder = new URL("../db/migrations/", import.meta.url);
const db = await connect();

try {
  // Chỉ một tiến trình được nâng cấp tại một thời điểm.
  await db.query("SELECT pg_advisory_lock(hashtext('qr-feedback-migrate'))");
  await db.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`
  );

  const { rows } = await db.query("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((row) => row.name));
  const files = (await readdir(folder))
    .filter((name) => name.endsWith(".sql") && !applied.has(name))
    .sort();

  for (const name of files) {
    await db.query("BEGIN");
    await db.query(await readFile(new URL(name, folder), "utf8"));
    await db.query(
      "INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING",
      [name]
    );
    await db.query("COMMIT");
    console.log(`Đã chạy ${name}`);
  }

  console.log(files.length ? "Hoàn tất." : "Cơ sở dữ liệu đã mới nhất.");
} finally {
  await db.end();
}

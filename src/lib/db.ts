import { Pool, type PoolClient, type QueryResultRow } from "pg";

/** Pool hoặc một kết nối đang mở transaction. */
export type Db = Pick<PoolClient, "query">;

// Giữ pool qua các lần nạp lại module khi chạy `next dev`.
const globalForDb = globalThis as unknown as { dbPool?: Pool };

function getPool(): Pool {
  if (globalForDb.dbPool) return globalForDb.dbPool;

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("Missing DATABASE_URL.");
  }

  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 10_000,
    // Trả kết nối sớm để Neon có thể tạm nghỉ khi không ai dùng.
    idleTimeoutMillis: 10_000,
  });

  // Kết nối nhàn rỗi bị máy chủ đóng không được làm sập tiến trình.
  pool.on("error", (error) => {
    console.error("Database idle connection error:", error.message);
  });

  globalForDb.dbPool = pool;

  return pool;
}

export async function query<T extends QueryResultRow>(
  text: string,
  values: unknown[] = []
): Promise<T[]> {
  return (await getPool().query<T>(text, values)).rows;
}

/** Chạy trọn vẹn trong một transaction; có lỗi thì hoàn tác tất cả. */
export async function withTransaction<T>(
  run: (db: Db) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  let failure: Error | undefined;

  try {
    await client.query("BEGIN");
    // Không để một yêu cầu bị kẹt giữ khóa quá lâu.
    await client.query("SET LOCAL lock_timeout = '10s'");
    const result = await run(client);
    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((rollbackError: Error) => {
      failure = rollbackError;
    });
    throw error;
  } finally {
    // Kết nối hoàn tác lỗi thì bỏ hẳn, không trả lại pool.
    client.release(failure);
  }
}

export async function closePool(): Promise<void> {
  const pool = globalForDb.dbPool;
  globalForDb.dbPool = undefined;
  await pool?.end();
}

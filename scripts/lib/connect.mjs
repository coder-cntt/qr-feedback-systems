import pg from "pg";

export async function connect() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error("Thiếu DATABASE_URL. Hãy thêm vào file .env.local.");
    process.exit(1);
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  return client;
}

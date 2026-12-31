import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    // Các file dùng chung một cơ sở dữ liệu thử nên chạy lần lượt.
    fileParallelism: false,
  },
});

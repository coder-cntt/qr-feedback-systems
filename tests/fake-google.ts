/**
 * Chạy app-script/Code.gs trên các sheet giả trong bộ nhớ, không kết nối tới
 * Google. Chỉ giả lập những lệnh mà Code.gs dùng.
 */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

export type Sheets = Record<string, unknown[][]>;
export type Result = Record<string, unknown> & { success: boolean };

export const SECRET = "khoa-thu";

const read = (name: string) =>
  readFileSync(new URL(`../app-script/${name}`, import.meta.url), "utf8");

// Google Sheets hiểu dấu nháy đầu ô là "giữ nguyên dạng chữ" và không lưu nó.
const toCell = (value: unknown) =>
  typeof value === "string" && value.startsWith("'") ? value.slice(1) : value;

function createSheet(rows: unknown[][]) {
  const width = () => Math.max(1, ...rows.map((row) => row.length));
  const sheet = {
    getLastRow: () =>
      rows.findLastIndex((row) => row.some((cell) => cell !== "")) + 1,
    getLastColumn: () => (rows[0] ?? []).length,
    getMaxColumns: () => 26,
    getDataRange: () => sheet.getRange(1, 1, Math.max(1, rows.length), width()),
    getRange(row: number, column: number, height = 1, columns = 1) {
      const range = {
        getValues: () =>
          Array.from({ length: height }, (_, y) =>
            Array.from(
              { length: columns },
              (_, x) => rows[row - 1 + y]?.[column - 1 + x] ?? ""
            )
          ),
        setValues(values: unknown[][]) {
          values.forEach((line, y) =>
            line.forEach((value, x) => {
              const target = (rows[row - 1 + y] ??= []);

              while (target.length < column - 1 + x) target.push("");
              target[column - 1 + x] = toCell(value);
            })
          );

          return range;
        },
        setValue: (value: unknown) => range.setValues([[value]]),
        setNumberFormat: () => range,
      };

      return range;
    },
  };

  return sheet;
}

export function createAppsScript(sheets: Sheets, code = read("Code.gs")) {
  const properties: Record<string, string> = { API_SHARED_SECRET: SECRET };
  const cache = new Map<string, string>();
  const spreadsheet = {
    getSheetByName: (name: string) =>
      sheets[name] ? createSheet(sheets[name]) : null,
    insertSheet: (name: string) => createSheet((sheets[name] = [])),
  };
  const lock = {
    waitLock() {},
    tryLock: () => true,
    hasLock: () => true,
    releaseLock() {},
  };
  const context = createContext({
    console: { log() {}, warn: console.warn, error: console.error },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => spreadsheet },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) => properties[key] ?? null,
        setProperty: (key: string, value: string) => {
          properties[key] = value;
        },
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (key: string) => cache.get(key) ?? null,
        put: (key: string, value: string) => cache.set(key, value),
        remove: (key: string) => cache.delete(key),
      }),
    },
    LockService: { getScriptLock: () => lock },
    Utilities: {
      Charset: {},
      DigestAlgorithm: {},
      getUuid: () => randomUUID(),
      newBlob: (value: string) => ({ getBytes: () => [...Buffer.from(value)] }),
      // Apps Script trả byte có dấu.
      computeDigest: (_: unknown, value: string) => [
        ...new Int8Array(createHash("sha256").update(value).digest()),
      ],
      computeHmacSha256Signature: (value: string, key: string) => [
        ...new Int8Array(createHmac("sha256", key).update(value).digest()),
      ],
    },
    ContentService: {
      MimeType: {},
      createTextOutput: (text: string) => ({ setMimeType: () => text }),
    },
  });

  runInContext(`${read("Config.gs")}\n${code}`, context);

  const doPost = (contents: string) =>
    context.doPost({ postData: { contents } }) as string;

  return {
    doPost,
    run: (name: string) => context[name](),
    /** Gọi qua doPost, có ký HMAC như Next.js. */
    call(action: string, data: object = {}): Result {
      const payload = JSON.stringify({ action, data });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const nonce = randomBytes(16).toString("hex");
      const signature = createHmac("sha256", SECRET)
        .update([timestamp, nonce, payload].join("\n"))
        .digest("hex");

      return JSON.parse(
        doPost(JSON.stringify({ timestamp, nonce, signature, payload }))
      );
    },
  };
}

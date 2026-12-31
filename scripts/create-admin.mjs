// Tạo tài khoản ADMIN, hoặc đặt lại mật khẩu nếu tài khoản đã có:
//   npm run db:admin -- <username> "<Họ tên>"
import {
  randomBytes,
  scryptSync,
} from "node:crypto";
import {
  emitKeypressEvents,
} from "node:readline";

import { connect } from "./lib/connect.mjs";

const N = 16384;
const r = 8;
const p = 1;
const KEY_LENGTH = 64;

function readHiddenPassword() {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("Vui lòng chạy trực tiếp trong terminal."));
      return;
    }

    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();

    let password = "";

    process.stdout.write("Nhập mật khẩu ADMIN: ");

    const onKeypress = (char, key) => {
      if (key.ctrl && key.name === "c") {
        cleanup();
        reject(new Error("Đã hủy."));
        return;
      }

      if (key.name === "return") {
        cleanup();
        resolve(password);
        return;
      }

      if (key.name === "backspace") {
        password = password.slice(0, -1);
        return;
      }

      if (char && !key.ctrl && !key.meta) {
        password += char;
      }
    };

    function cleanup() {
      process.stdin.removeListener("keypress", onKeypress);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
    }

    process.stdin.on("keypress", onKeypress);
  });
}

const username = (process.argv[2] ?? "").trim().toLowerCase();
const fullName = (process.argv[3] ?? "").trim();

if (!/^[a-z0-9._-]{3,50}$/.test(username) || !fullName) {
  console.error('Cách dùng: npm run db:admin -- <username> "<Họ tên>"');
  process.exit(1);
}

const password = await readHiddenPassword();

if (password.length < 12) {
  console.error("Mật khẩu phải có ít nhất 12 ký tự.");
  process.exit(1);
}

const salt = randomBytes(16);

const derivedKey = scryptSync(
  password,
  salt,
  KEY_LENGTH,
  {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  }
);

const passwordHash = [
  "scrypt",
  N,
  r,
  p,
  salt.toString("base64url"),
  derivedKey.toString("base64url"),
].join("$");

const db = await connect();

try {
  await db.query(
    `INSERT INTO users (id, username, password_hash, full_name, role)
     VALUES (gen_random_uuid()::text, $1, $2, $3, 'ADMIN')
     ON CONFLICT (username) DO UPDATE
       SET password_hash = EXCLUDED.password_hash, full_name = EXCLUDED.full_name,
           role = 'ADMIN', unit_id = NULL, status = 'ACTIVE',
           session_version = users.session_version + 1`,
    [username, passwordHash, fullName]
  );
  console.log(`Đã lưu tài khoản ADMIN ${username}.`);
} finally {
  await db.end();
}

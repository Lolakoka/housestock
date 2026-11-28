const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const target = path.join(__dirname, "..", ".env");
if (fs.existsSync(target)) {
  console.log(".env уже существует; файл сохранён без изменений.");
  process.exit(0);
}
const text = [
  "NODE_ENV=development",
  "PORT=3000",
  'MONGODB_URI=""',
  'JWT_SECRET="' + crypto.randomBytes(48).toString("hex") + '"',
  'ADMIN_LOGIN="admin"',
  'ADMIN_PASSWORD="' + crypto.randomBytes(18).toString("base64url") + '"',
  'NOVA_POSHTA_API_KEY=""',
  "",
].join("\n");
fs.writeFileSync(target, text, { mode: 0o600, flag: "wx" });
console.log(
  ".env создан. Добавьте MONGODB_URI. Логін и случайный пароль администратора находятся у .env.",
);


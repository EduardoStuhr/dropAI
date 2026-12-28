import { randomBytes, createHash } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("private", { recursive: true });
const pass = randomBytes(24).toString("base64url");
writeFileSync("private/access.txt", pass + "\n", { mode: 0o600, flag: "wx" });
writeFileSync(
  ".dev.vars",
  "ADMIN_HASH=" + createHash("sha256").update(pass).digest("hex") + "\n",
  { mode: 0o600, flag: "wx" },
);

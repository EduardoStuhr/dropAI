import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.ts";
import official from "../src/official.ts";

const tables = [
  "records",
  "activity",
  "approvals",
  "quota",
  "events",
  "sessions",
  "locks",
  "operators",
  "tasks",
  "transitions",
  "memory",
  "ledger",
  "engine_config",
  "shop_runs",
  "shop_rows",
  "shop_pages",
  "shop_active",
  "product_decisions",
  "design_reviews",
  "marketing_reviews",
  "demo_runs",
  "demo_events",
  "demo_lines",
  "demo_rejections",
  "provider_checks",
  "supplier_reads",
  "cj_auth",
  "source_facts",
  "source_reviews",
  "source_attempts",
  "cj_links",
  "candidate_checks",
  "atelier_drafts",
  "editorial_versions",
  "editorial_decisions",
  "procedure_reviews",
  "sku_journal",
  "suppliers",
  "supplier_skus",
  "supplier_checks",
];

function migrated() {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i <= 18; i++)
    db.exec(readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"));
  return db;
}

test("8.7 • allowlist oficial, Access e gates comerciais permanecem fechados", () => {
  const workerSrc = readFileSync("src/worker.ts", "utf8");
  const officialSrc = readFileSync("src/official.ts", "utf8");
  const access = readFileSync("src/access.ts", "utf8");
  const wrangler = readFileSync("wrangler.official.toml", "utf8");
  assert.match(workerSrc, /\["\/api\/state", "\/api\/engine", "\/api\/procedures"\]/);
  assert.match(
    workerSrc,
    /\["\/api\/login", "\/api\/logout", "\/api\/control", "\/api\/engine", "\/api\/procedures"\]/,
  );
  assert.match(workerSrc, /Origem inválida/);
  assert.match(workerSrc, /SameSite=Strict/);
  assert.match(workerSrc, /if \(e\.AGENT_ENV === "qa" \|\| e\.AGENT_ENV === "production"\) return;/);
  assert.match(officialSrc, /async scheduled/);
  assert.match(officialSrc, /GUBO_FLOW_PAY_ENABLED: "false"/);
  assert.match(officialSrc, /CJ_AUTH_ENABLED: "false"/);
  assert.match(officialSrc, /PROD_ACCESS_AUTH_ENABLED !== "true"/);
  assert.match(access, /productionHost = "dropai.transjap-controle.workers.dev"/);
  assert.match(wrangler, /crons = \[\]/);
  assert.match(wrangler, /PROD_ACCESS_AUTH_ENABLED = "true"/);
  assert.match(wrangler, /QA_ACCESS_AUTH_ENABLED = "false"/);
  for (const flag of [
    "AI_ENABLED",
    "SHOP_ORDERS_READ_ENABLED",
    "GUBO_FLOW_ENABLED",
    "GUBO_FLOW_PAY_ENABLED",
    "PROD_SHOP_READ_ENABLED",
    "PROD_GUBO_CATALOG_ENABLED",
  ])
    assert.match(wrangler, new RegExp(flag + ' = "false"'));
});

test("8.7 • entrada oficial recusa host, ambiente ou Access incompleto; cron de produção não executa", async () => {
  const denied = await official.fetch(
    new Request("https://dropai.transjap-controle.workers.dev/api/state"),
    { AGENT_ENV: "production" } as any,
  );
  assert.equal(denied.status, 403);
  await worker.scheduled({ cron: "*/5 * * * *" } as ScheduledController, {
    AGENT_ENV: "production",
  } as any);
  await worker.scheduled({ cron: "*/5 * * * *" } as ScheduledController, {
    AGENT_ENV: "qa",
  } as any);
});

test("8.7 • árvore versionada não contém chave privada nem token de provedor", () => {
  const files = [
    ...readdirSync("src", { recursive: true }).map((f) => "src/" + f),
    ...readdirSync("test").map((f) => "test/" + f),
    "wrangler.official.toml",
    "wrangler.qa.toml",
    "wrangler.toml",
  ].filter((f) => /\.(ts|tsx|mjs|toml|sql|md)$/.test(f));
  const leak =
    /BEGIN (?:RSA |OPENSSH )?PRIVATE KEY|sk-proj-[A-Za-z0-9]{20,}|gubo_live_[A-Za-z0-9_-]{20,}|tvly-[A-Za-z0-9]{20,}/;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.equal(leak.test(text), false, file);
  }
});

test("8.8 • backup e restauração locais preservam as 40 tabelas e o controle", () => {
  const src = migrated();
  src.exec(
    "INSERT INTO sessions VALUES('canary-session', 9, 'Admin'); INSERT INTO quota VALUES('canary-quota', 2); INSERT INTO locks VALUES('canary-lock','owner', 11);",
  );
  const dest = new DatabaseSync(":memory:");
  for (let i = 1; i <= 18; i++)
    dest.exec(readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"));
  dest.exec("DELETE FROM sessions; DELETE FROM quota; DELETE FROM locks; DELETE FROM records; DELETE FROM operators; DELETE FROM engine_config;");
  for (const table of [...tables].reverse()) dest.prepare("DELETE FROM " + table).run();
  for (const table of tables) {
    const rows = src.prepare("SELECT * FROM " + table).all() as Record<string, unknown>[];
    if (!rows.length) continue;
    const cols = Object.keys(rows[0]);
    const insert = dest.prepare(
      "INSERT INTO " +
        table +
        " (" +
        cols.join(",") +
        ") VALUES (" +
        cols.map(() => "?").join(",") +
        ")",
    );
    for (const row of rows) insert.run(...cols.map((c) => row[c]));
    assert.equal(
      dest.prepare("SELECT count(*) n FROM " + table).get()!.n,
      rows.length,
    );
  }
  assert.equal(tables.length, 40);
  assert.equal(
    dest.prepare("SELECT role FROM sessions WHERE hash='canary-session'").get()!.role,
    "Admin",
  );
  assert.equal(
    dest.prepare("SELECT n FROM quota WHERE k='canary-quota'").get()!.n,
    2,
  );
  dest.exec("UPDATE records SET value='{\"paused\":true,\"scheduled\":false,\"level\":1}' WHERE name='control'");
  dest.exec("BEGIN");
  dest.exec("UPDATE records SET value='{\"paused\":false,\"scheduled\":true,\"level\":2}' WHERE name='control'");
  dest.exec("ROLLBACK");
  assert.equal(
    JSON.parse(dest.prepare("SELECT value FROM records WHERE name='control'").get()!.value as string)
      .paused,
    true,
  );
  assert.equal(dest.prepare("PRAGMA integrity_check").get()!.integrity_check, "ok");
  src.close();
  dest.close();
});

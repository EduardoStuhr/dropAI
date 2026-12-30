import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
export function sandbox() {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i <= 16; i++)
    db.exec(
      readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"),
    );
  db.exec(
    "UPDATE operators SET cap=500000;UPDATE engine_config SET daily=500000,monthly=500000,calls=100;UPDATE records SET value=json_set(value,'$.level',2) WHERE name='control'",
  );
  const prepare = (sql: string) => {
    let args: any[] = [];
    const run = (method: string) => {
      const params = sql.includes("?1")
        ? [Object.fromEntries(args.map((v, i) => [i + 1, v]))]
        : args;
      return (db.prepare(sql) as any)[method](...params);
    };
    return {
      bind(...x: any[]) {
        args = x;
        return this;
      },
      first(k?: string) {
        let v = run("get");
        return k ? v?.[k] : v;
      },
      run() {
        return { meta: run("run") };
      },
      all() {
        return { results: run("all") };
      },
    };
  };
  const DB: any = {
    prepare,
    batch: (items: any[]) =>
      items.map((x) => ({
        ...x.all(),
        meta: db.prepare("SELECT changes() AS changes").get(),
      })),
  };
  const env = {
    DB,
    AGENT_ENV: "fixture",
    testTransport: () => true,
    fixtureSearch: (url: string | URL | Request, init?: RequestInit) =>
      globalThis.fetch(url, init),
    AI_ASSISTED_ENABLED: "true",
    AI_ENABLED: "true",
    AI_ROTATED: "true",
    AI_SPEND_CONFIRMED: "true",
    MAX_LEVEL: "2",
    OPENAI_API_KEY: randomUUID(),
    AI_TASK_USD: "0.1",
    AI_RUN_USD: "0.1",
    AI_MODEL_USD: "0.5",
    AI_DAILY_BUDGET: "0.5",
    AI_MONTHLY_BUDGET: "0.5",
    AI_MAX_CALLS_PER_DAY: "90",
    CJ_ACCESS_TOKEN: randomUUID(),
    CJ_TOKEN_EXPIRES_AT: new Date(Date.now() + 3600000).toISOString(),
    CJ_DAILY_POINTS: "100",
    CJ_REQUEST_POINTS: "50",
    CJ_ROTATED: "true",
    CJ_READ_ENABLED: "true",
  };
  return { env, db };
}

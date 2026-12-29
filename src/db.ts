import { controlView, readControl } from "./control.ts";
import { laboratory, type Lab } from "./policy.ts";
import type { Data } from "./core.ts";
export function repo(e: { DB: D1Database } & Lab) {
  const stmt = (sql: string, ...args: any[]) =>
    args.length ? e.DB.prepare(sql).bind(...args) : e.DB.prepare(sql);
  const get = async (name: string) =>
    name === "control"
      ? controlView(await stmt(readControl).first<string>("value"))
      : JSON.parse(
          (await stmt(
            "SELECT value FROM records WHERE name=?",
            name,
          ).first<string>("value")) ?? "null",
        );
  const put = (name: string, v: unknown) =>
    stmt("INSERT OR REPLACE INTO records VALUES(?,?)", name, JSON.stringify(v));
  const log = (
    actor: string,
    task: string,
    status: string,
    data: any = {},
    sources: string[] = [],
    calls = 0,
    tokens = 0,
  ) =>
    stmt(
      "INSERT INTO activity(actor,task,status,result,sources,calls,tokens) VALUES(?,?,?,?,?,?,?)",
      actor,
      task,
      status,
      JSON.stringify(data),
      JSON.stringify(sources),
      calls,
      tokens,
    );
  async function load(keys: string[]) {
    if (!laboratory(e))
      return Object.fromEntries(keys.map((k) => [k, []])) as Data;
    const results = await e.DB.batch<{ name: string; value: string }>(
      keys.map((k) =>
        stmt(
          "SELECT name,value FROM records WHERE name>=? AND name<? ORDER BY name",
          "study/" + k + "/",
          "study/" + k + "0",
        ),
      ),
    );
    return Object.fromEntries(
      results.map((r, i) => [
        keys[i],
        r.results.flatMap((b) => JSON.parse(b.value)),
      ]),
    ) as Data;
  }
  async function limit(k: string, max: number) {
    if (max < 1) return false;
    return !!(await stmt(
      "INSERT INTO quota VALUES (?,1) ON CONFLICT(k) DO UPDATE SET n=n+1 WHERE n<? RETURNING n",
      k,
      max,
    ).first());
  }
  return { get, put, log, load, limit, stmt };
}

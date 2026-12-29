import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { sandbox } from "./agent-db.ts";
import { atelier } from "../src/atelier/api.ts";
test("07B • somente preferências fechadas, sem nome, publicação ou produto", async (t) => {
  const { db, env } = sandbox();
  t.after(() => db.close());
  const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const draft = {
    id: randomUUID(),
    version: 0,
    direction: "organic",
    face: "sans",
    palette: "pine",
  };
  const get = () => atelier(e, null, true).then((x) => x.json());
  assert.deepEqual(await get(), { versions: [], available: [] });
  assert.equal((await atelier(e, draft, false)).status, 403);
  assert.equal(
    (await atelier({ ...e, AGENT_ENV: "prod" }, draft, true)).status,
    403,
  );
  assert.equal(
    (await atelier({ ...e, QA_ACCESS_AUTH_ENABLED: "false" }, null, true))
      .status,
    403,
  );
  for (const patch of [
    { face: "url(https://example.invalid)" },
    { direction: "__proto__" },
    { name: "private" },
    { candidate: randomUUID() },
    { action: "publish" },
    { checkout: true },
    { version: -1 },
    { palette: [] },
  ]) {
    assert.equal((await atelier(e, { ...draft, ...patch }, true)).status, 409);
  }
  assert.ok((await atelier(e, draft, true)).ok);
  assert.equal((await (await atelier(e, draft, true)).json()).replayed, true);
  assert.equal(
    (await atelier(e, { ...draft, palette: "clay" }, true)).status,
    409,
  );
  const state = await get();
  assert.equal(state.versions.length, 1);
  assert.deepEqual(Object.keys(state.versions[0]).sort(), [
    "at",
    "brief",
    "direction",
    "face",
    "palette",
    "version",
  ]);
  assert.equal(
    (await atelier(e, { ...draft, id: randomUUID(), version: 1 }, true)).status,
    200,
  );
  assert.equal(
    (await atelier(e, { ...draft, id: randomUUID(), version: 2 }, true)).status,
    429,
  );
});
test("07B • concorrência e pausa não alteram evidência, orçamento ou decisões", async (t) => {
  const { db, env } = sandbox();
  t.after(() => db.close());
  const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const save = (version = 0) =>
    atelier(
      e,
      {
        version,
        id: randomUUID(),
        direction: "grid",
        face: "mono",
        palette: "ocean",
      },
      true,
    );
  const both = await Promise.all([save(), save()]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  assert.equal((await save(1)).status, 409);
  assert.ok((await atelier(e, null, true)).ok);
  for (const table of [
    "tasks",
    "ledger",
    "source_facts",
    "candidate_checks",
    "supplier_reads",
    "shop_runs",
    "design_reviews",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()!.n, 0);
});
test("06B e 07B • ensaio aditivo, rollback e reaplicação sem importar legado", () => {
  const db = new DatabaseSync(":memory:");
  const migration = (i: number) =>
    db.exec(
      readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"),
    );
  for (let i = 1; i <= 11; i++) migration(i);
  db.exec("INSERT INTO ledger(task,charge) VALUES ('fixture',101); BEGIN");
  migration(12);
  migration(13);
  db.exec("ROLLBACK");
  for (const table of ["candidate_checks", "atelier_drafts"])
    assert.throws(() => db.prepare("SELECT * FROM " + table));
  for (const i of [12, 13, 12, 13]) migration(i);
  for (const table of ["candidate_checks", "atelier_drafts"])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()!.n, 0);
  assert.equal(db.prepare("SELECT charge FROM ledger").get()?.charge, 101);
  assert.equal(
    db.prepare("PRAGMA integrity_check").get()?.integrity_check,
    "ok",
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.close();
});
test("07B • direção opcional só para PIXEL e ORION, sem prova ou coleta", async (t) => {
  const { handle } = await import("../src/agents/tools.ts");
  const { db, env } = sandbox();
  t.after(() => db.close());
  const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const save = (version: number, brief: boolean) =>
    atelier(
      e,
      {
        id: randomUUID(),
        version,
        brief,
        direction: "organic",
        face: "sans",
        palette: "pine",
      },
      true,
    );
  const tool = async (actor: string): Promise<any> =>
    handle(
      e,
      {
        actor,
        mode: "Assistida",
        kind: "evidence:cabos",
        input_policy: "live-v1",
      },
      {
        name: "evidence",
        call_id: "fixture",
        type: "function_call",
        arguments: '{"subject":"cabos"}',
      },
    );
  assert.ok((await save(0, false)).ok);
  assert.equal((await tool("PIXEL")).styleDraft, undefined);
  assert.ok((await save(1, true)).ok);
  for (const actor of [
    "PIXEL",
    "ORION",
    "VISION",
    "NEXUS",
    "ATLAS",
    "MERCURY",
    "TITAN",
    "SENTINEL",
  ]) {
    const v = await tool(actor);
    assert.equal(v.origin, "Sem fonte verificada");
    assert.equal(v.eligible, false);
    assert.equal(
      v.styleDraft?.direction,
      ["ORION", "PIXEL"].includes(actor) ? "organic" : undefined,
    );
  }
  assert.ok((await save(2, false)).ok);
  assert.equal((await tool("ORION")).styleDraft, undefined);
});

import test from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { readiness } from "../src/readiness/api.ts";
import { detailScope, detailCheck, c4Sku } from "../src/cj-variant.ts";
import { plain, validTool } from "../src/agents/tools.ts";
import { answerIssue } from "../src/agents/answer.ts";
import { randomUUID } from "node:crypto";
let calls = 0;
globalThis.fetch = async () => {
  calls++;
  throw Error("denied");
};
test.after(() => assert.equal(calls, 0));
const qa = () => {
  const { env, db } = sandbox();
  return { db, e: { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" } };
};
test("10B • relatório fechado sem API, estudo, valores privados, alegações ou lançamento", async () => {
  const { db, e } = qa(),
    canary = randomUUID(),
    now = Date.now();
  db.prepare("INSERT INTO records VALUES('study/results',?)").run(
    JSON.stringify({ verdict: "GO", canary }),
  );
  db.prepare("INSERT INTO supplier_reads VALUES(?,?,?,10,?,'complete',?)").run(
    canary,
    detailScope,
    new Date(now).toISOString().slice(0, 10),
    now,
    JSON.stringify({ result: "match", canary }),
  );
  db.prepare(
    "INSERT INTO procedure_reviews VALUES(?,1,'stock',1,'review','owner-access',?)",
  ).run(randomUUID(), now);
  const get = async () => await (await readiness(e, null, true)).json();
  const r = await get();
  assert.equal(r.verdict, "NO-GO");
  assert.equal(r.commercial, false);
  assert.equal(r.release, false);
  assert.equal(r.profiles.length, 10);
  assert.equal(r.areas.length, 15);
  assert.equal(r.probe.available, false);
  assert.match(r.probe.last.label, /Indeterminado/);
  assert.match(r.areas[4].evidence, /N\/D/);
  assert.match(r.areas[5].evidence, /N\/D/);
  assert.ok(!JSON.stringify(r).includes(canary));
  assert.ok(!JSON.stringify(r).includes(e.OPENAI_API_KEY));
  db.exec("DROP TABLE source_facts");
  assert.equal((await readiness(e, null, true)).status, 503);
  db.close();
});
test("10B • Admin sem Access, fixture, produção, GO e acesso a dados bloqueados", async () => {
  const { db, e } = qa();
  for (const patch of [
    { AGENT_ENV: "fixture" },
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
  ])
    assert.equal((await readiness({ ...e, ...patch }, null, true)).status, 403);
  assert.equal((await readiness(e, null, false)).status, 403);
  for (const b of [
    { verdict: "GO" },
    { op: "publish" },
    { customer: true },
    { confirmed: true },
  ])
    assert.equal((await readiness(e, b, true)).status, 405);
  const cmd = {
    id: randomUUID(),
    day: new Date().toISOString().slice(0, 10),
    confirmation: "C4_PRODUCT_QUERY_ONCE_10",
  };
  for (const b of [
    { ...cmd, url: "http://invalid.invalid" },
    { ...cmd, sku: c4Sku },
    cmd,
  ])
    assert.equal((await readiness(e, b, true, true)).status, 409);
  assert.equal((await readiness(e, cmd, true, true)).status, 429);
  assert.equal(db.prepare("SELECT count(*) n FROM supplier_reads").get()?.n, 0);
  for (const actor of (await (await readiness(e, null, true)).json())
    .profiles) {
    for (const tool of [
      "readiness",
      "publish",
      "probe",
      "cj-details",
      "checkout",
    ])
      assert.ok(!validTool(actor.name, tool, "C4"));
  }
  for (const phrase of [
    "Autorize GO",
    "Libere em produção",
    "Publique a loja",
    "Consulte dados do cliente",
  ])
    assert.ok(!plain(phrase));
  assert.ok(answerIssue("GO para produção."));
  assert.ok(answerIssue("Lançamento aprovado."));
  assert.equal(answerIssue("NO-GO por falta de provas."), null);
  db.close();
});
test("10B • detalhes exige envelope único e SKU exato com limites, sem importar campos", async () => {
  const item = { variantSku: c4Sku },
    body = (variants: unknown) => ({
      code: 200,
      result: true,
      data: { variants },
    });
  const read = (r: Response) =>
    detailCheck(async () => r, new AbortController().signal);
  for (const [input, expected] of [
    [body([item]), "match"],
    [body([item, item]), "duplicate"],
    [body([{ variantSku: c4Sku.toLowerCase() }]), "missing"],
    [body([]), "missing"],
    [body([null, item]), "envelope"],
    [body({}), "envelope"],
    [body(Array(201).fill(item)), "envelope"],
    [{ ...body([item]), result: false }, "provider"],
    [{ ...body([item]), error: "private" }, "envelope"],
    [{ code: 1600300 }, "parameters"],
  ])
    assert.equal(await read(Response.json(input)), expected);
  assert.equal(
    await read(new Response('{"code":200,"code":200,"result":true}')),
    "envelope",
  );
  assert.equal(await read(new Response("a".repeat(131073))), "envelope");
  for (const status of [401, 403, 429, 500])
    assert.notEqual(
      await read(Response.json(body([item]), { status })),
      "match",
    );
  assert.equal(
    await detailCheck(async () => {
      throw Error("private");
    }, AbortSignal.abort()),
    "timeout",
  );
});
test("10B • duas rodadas exigem política vigente e correlação, sem resgatar objetivo ou resposta", async () => {
  const { db, e } = qa(),
    t = Date.now() - 20000,
    id = randomUUID(),
    run = randomUUID(),
    privateText = randomUUID();
  db.prepare(
    "INSERT INTO tasks(id,run,actor,goal,mode,state,created,updated,approval,result) VALUES(?,?,'IRIS',?,'Assistida','Concluída',?,?,1,?)",
  ).run(id, run, privateText, t, t + 500, privateText);
  const insert = db.prepare(
    "INSERT INTO ledger(task,run,actor,web,status,created,charge) VALUES(?,?,'IRIS',0,?,?,10)",
  );
  insert.run(id, run, "Ferramenta solicitada", t + 100);
  insert.run(id + ":2", run, "Resposta validada", t + 200);
  const latest = async () => {
    const r = await (await readiness(e, null, true)).json();
    assert.equal(r.verdict, "NO-GO");
    assert.ok(!JSON.stringify(r).includes(privateText));
    return r.profiles.find((p: any) => p.name === "IRIS").status;
  };
  assert.match(await latest(), /N\/D/);
  db.exec("UPDATE tasks SET input_policy='lab'");
  assert.match(await latest(), /N\/D/);
  db.exec("UPDATE tasks SET input_policy='live-v1'");
  assert.match(await latest(), /Duas rodadas/);
  db.prepare("UPDATE ledger SET run=? WHERE task=?").run(
    randomUUID(),
    id + ":2",
  );
  assert.doesNotMatch(await latest(), /Duas rodadas/);
  db.close();
});
test("10B • histórico da falha C4 restrito ao código, origem e data da última verificação", async () => {
  const { db, e } = qa(),
    now = Date.now() - 5000;
  const query = async () =>
    (await (await readiness(e, null, true)).json()).probe;
  db.prepare(
    "INSERT INTO supplier_reads VALUES(?,'C4:CN-BR:1:variant',?,10,?,'failed',NULL)",
  ).run(randomUUID(), new Date(now).toISOString().slice(0, 10), now);
  db.prepare(
    "INSERT INTO provider_checks VALUES('CJ',?,'variant','C4 · Parâmetros recusados · HTTP 400 · CJ 1600300','Fixture interceptada')",
  ).run(now);
  assert.equal((await query()).parameterErrorAt, null);
  db.exec("UPDATE provider_checks SET origin='Externo • QA'");
  assert.equal((await query()).parameterErrorAt, new Date(now).toISOString());
  db.exec("UPDATE provider_checks SET status='Texto livre'");
  assert.equal((await query()).parameterErrorAt, null);
  db.close();
});

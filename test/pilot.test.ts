import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { pilot, pilotStatus } from "../src/agents/tavily.ts";
import { limits } from "../src/provider.ts";
let forbidden = 0;
globalThis.fetch = async () => {
  forbidden++;
  throw Error("no egress");
};
test.after(() => assert.equal(forbidden, 0));
const stamp = (delta = 0) =>
  new Date(Date.now() + delta).toISOString().slice(0, 19) + "Z";
function setup(t: any) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const key = "tvly-" + randomUUID();
  const e = {
    ...env,
    AGENT_ENV: "qa",
    QA_ACCESS_AUTH_ENABLED: "true",
    TAVILY_QA_ENABLED: "true",
    TAVILY_ACCOUNT_ATTESTATION: "RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT",
    TAVILY_RESEARCHER_CHECKED_AT: stamp(),
    TAVILY_API_KEY: key,
  };
  const command = {
    op: "tavilyBasic",
    id: randomUUID(),
    confirmation: "ONE_BASIC_FREE_ONLY",
  };
  const id = randomUUID();
  const mock =
    (patch: any = {}) =>
    async (url: any, init: any) => {
      assert.equal(url, "https://api.tavily.com/search");
      assert.equal(init.method, "POST");
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      assert.equal(init.headers.Authorization, "Bearer " + key);
      const b = JSON.parse(init.body);
      assert.equal(b.search_depth, "basic");
      assert.equal(b.auto_parameters, false);
      assert.equal(b.include_usage, true);
      assert.equal(b.include_answer, false);
      assert.equal(b.include_raw_content, false);
      assert.equal(b.country, "brazil");
      assert.equal(b.max_results, 10);
      assert.equal(init.signal.aborted, false);
      assert.ok(!init.body.includes(key));
      assert.ok(!init.body.includes(command.id));
      return Response.json({
        request_id: id,
        usage: { credits: 1 },
        query: b.query,
        results: [
          {
            url: "https://www.laboratorio-exemplo.com.br/produto?PRIVATE",
            title: "PRIVATE",
            content:
              "Catálogo de produtos sob demanda · frete e trocas PRIVATE",
          },
          {
            url: "https://laboratorio-exemplo.com.br/outra",
            content: "PRIVATE",
          },
          { url: "https://user@private.com.br/a", content: "PRIVATE" },
          { url: "https://127.0.0.1", content: "PRIVATE" },
          { url: "https://example.org", content: "PRIVATE" },
          { url: "https://tvly-private.com.br/a", content: key },
        ],
        ...patch,
      });
    };
  return { db, e, command, id, mock, key };
}
test("Fase 1 · sem autorização, URL livre, falta de quota, flags, pausa e perfil inativo impedem POST", async (t) => {
  const { e, db, command } = setup(t);
  for (const bad of [
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { TAVILY_QA_ENABLED: "false" },
    { TAVILY_RESEARCHER_CHECKED_AT: stamp(-1800000) },
    { TAVILY_RESEARCHER_CHECKED_AT: stamp(60000) },
    { TAVILY_API_KEY: "" },
    { TAVILY_ACCOUNT_ATTESTATION: "true" },
    { MAX_LEVEL: "1" },
  ]) {
    assert.ok(!(await pilot({ ...e, ...bad }, command, true)).ok);
  }
  assert.equal((await pilot(e, command, false)).status, 403);
  for (const patch of [
    { url: "https://example.org" },
    { query: "abc" },
    { confirmation: "true" },
    { depth: "advanced" },
    { id: 123 },
    { key: "x" },
    { include_usage: false },
  ])
    assert.equal((await pilot(e, { ...command, ...patch }, true)).status, 409);
  for (const [field, val] of [
    ["paused", true],
    ["scheduled", true],
    ["level", 1],
    ["paused", "false"],
  ]) {
    db.prepare("UPDATE records SET value=? WHERE name='control'").run(
      JSON.stringify({
        paused: false,
        scheduled: false,
        level: 2,
        [field]: val,
      }),
    );
    assert.equal((await pilot(e, command, true)).status, 409);
  }
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('false')) WHERE name='control';UPDATE operators SET enabled=0 WHERE name='TITAN'",
  );
  assert.equal((await pilot(e, command, true)).status, 409);
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM records WHERE name LIKE 'qa/research/%'")
      .get()?.n,
    0,
  );
});
test("Fase 1 · corrida, dedup e reuso em seis perfis sem chamadas ou fatos comerciais", async (t) => {
  const { db, e, command, id, mock, key } = setup(t);
  let calls = 0;
  const send: typeof fetch = async (u, o) => {
    calls++;
    assert.equal((await pilotStatus(e)).phase, "RESERVADO");
    return mock()(u, o);
  };
  const pair = await Promise.all(
    [command, { ...command, id: randomUUID() }].map((c) =>
      pilot(e, c, true, send),
    ),
  );
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await pilot(e, command, true, send)).status, 409);
  const s: any = await pilotStatus({
    ...e,
    TAVILY_QA_ENABLED: "false",
    TAVILY_API_KEY: undefined,
  });
  assert.equal(s.request_id, id);
  assert.equal(s.credits, 1);
  assert.equal(s.received, 6);
  assert.equal(s.results.length, 1);
  const x = s.results[0];
  assert.equal(x.host, "laboratorio-exemplo.com.br");
  assert.equal(x.ATLAS.productionMention, true);
  assert.equal(x.MERCURY.catalogMention, true);
  assert.equal(x.TITAN.deliveryMention, true);
  assert.equal(x.TITAN.returnsMention, true);
  assert.equal(x.APOLLO.margin, null);
  assert.equal(x.NEXUS.shortlisted, false);
  assert.equal(x.SENTINEL, "sem_prova");
  assert.equal(s.modelCalls, 0);
  const raw =
    JSON.stringify(
      db.prepare("SELECT * FROM records WHERE name LIKE 'qa/research/%'").all(),
    ) + JSON.stringify(s);
  assert.ok(!raw.includes(key));
  assert.doesNotMatch(raw, /PRIVATE|user@|127\.0|https?:/i);
  for (const table of [
    "ledger",
    "tasks",
    "memory",
    "source_facts",
    "shop_rows",
    "supplier_reads",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()?.n, 0);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.at',1) WHERE name LIKE 'qa/research/%'",
  );
  assert.equal((await pilotStatus(e)).phase, "EXPIRADO");
  assert.equal((await pilot(e, command, true, send)).status, 409);
  assert.equal(calls, 1);
});
test("Fase 1 · quota retida em timeout, redirect, erro, ausência de recibo, conteúdo excessivo e divergência", async (t) => {
  for (const patch of [
    { usage: null },
    { request_id: "PRIVATE" },
    { usage: { credits: 2 } },
    { usage: { credits: "1" } },
    { query: "outra" },
    { auto_parameters: { search_depth: "advanced" } },
    { results: Array(11).fill({}) },
    { results: [{}] },
    "timeout",
    "redirect",
    "oversize",
    "rate",
    "broken",
  ]) {
    const { e, command, mock } = setup(t);
    let calls = 0;
    const send: typeof fetch = async (u, o) => {
      calls++;
      if (patch === "timeout")
        throw new DOMException("PRIVATE", "TimeoutError");
      if (patch === "redirect")
        return Response.redirect("https://example.invalid");
      if (patch === "rate")
        return Response.json({ message: "PRIVATE" }, { status: 429 });
      if (patch === "broken")
        return new Response("{", {
          headers: { "content-type": "application/json" },
        });
      if (patch === "oversize") return Response.json({ x: "a".repeat(65537) });
      return mock(patch)(u, o);
    };
    for (let i = 0; i < 2; i++)
      assert.equal(
        (await pilot(e, { ...command, id: randomUUID() }, true, send)).status,
        409,
      );
    const state = await pilotStatus(e);
    assert.equal(state.enabled, false);
    assert.equal(state.results.length, 0);
    if (!state.request_id) assert.equal(state.credits, null);
    assert.match(state.phase, /INCERTO|DIVERGENTE|INVALIDO/);
    assert.ok(!JSON.stringify(state).includes("PRIVATE"));
    assert.equal(calls, 1);
  }
});
test("Fase 1 · pausa durante transporte retém recibo, descarta resultados e não permite reenvio", async (t) => {
  const { e, command, mock, db, id } = setup(t);
  const r = await pilot(e, command, true, async (u, o) => {
    db.exec(
      "UPDATE records SET value=json_set(value,'$.paused',json('true')) WHERE name='control'",
    );
    return mock()(u, o);
  });
  assert.equal(r.status, 409);
  const s = await pilotStatus(e);
  assert.equal(s.phase, "INTERROMPIDO");
  assert.equal(s.request_id, id);
  assert.equal(s.results.length, 0);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('false')) WHERE name='control'",
  );
  assert.equal((await pilot(e, command, true)).status, 409);
});
test("Fase 1 · falha local após o envio mantém a reserva exclusiva mesmo após reinício", async (t) => {
  const { e, command, mock, db } = setup(t);
  db.exec(
    "CREATE TRIGGER fail_receipt BEFORE UPDATE ON records WHEN OLD.name LIKE 'qa/research/%' BEGIN SELECT RAISE(ABORT,'fixture');END;",
  );
  assert.equal((await pilot(e, command, true, mock())).status, 409);
  db.exec(
    "DROP TRIGGER fail_receipt; UPDATE records SET value=json_set(value,'$.at',1) WHERE name LIKE 'qa/research/%'",
  );
  assert.equal((await pilotStatus(e)).phase, "INCERTO");
  assert.equal(
    (await pilot(e, { ...command, id: randomUUID() }, true)).status,
    409,
  );
});
test("Fase 1 · teto QA após janela extraordinária não eleva limites individuais", () => {
  const c = limits({
    AGENT_ENV: "qa",
    AI_DAILY_BUDGET: "1",
    AI_MONTHLY_BUDGET: "30",
    AI_MAX_CALLS_PER_DAY: "150",
    AI_TASK_USD: "0.002",
    AI_RUN_USD: "0.005",
    AI_MODEL_USD: "0.003",
  });
  assert.deepEqual(
    [c.daily, c.monthly, c.calls, c.task, c.run, c.model],
    [150000, 4500000, 40, 2000, 5000, 3000],
  );
  assert.equal(limits({ AGENT_ENV: "qa" }).daily, 0);
  assert.equal(
    limits({ AGENT_ENV: "qa", AI_DAILY_BUDGET: "0.04" }).daily,
    40000,
  );
});

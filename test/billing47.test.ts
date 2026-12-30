import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { metered } from "./billing-fixture.ts";
import { quote, roundTrip, payload } from "../src/agents/responses.ts";
import {
  billingBlock,
  billingPolicy,
  requestPolicy,
  verifiedUsage,
} from "../src/billing.ts";
import { respond, requestFor, models } from "../src/provider.ts";
import { clock } from "../src/team.ts";
import { engine } from "../src/engine.ts";
import { basicContract, fixtureReader } from "../tools/offline/basic-search.ts";
let egress = 0;
globalThis.fetch = async () => {
  egress++;
  throw Error("transport forbidden");
};
test.after(() => assert.equal(egress, 0));
const task = { mode: "Pesquisa", kind: "web:nacionais-pod", actor: "ATLAS" };
const model = models[0];
test("47 • limites inteiros, cache 30m integral, sem redução de reserva", () => {
  for (const [m, r] of [
    [models[0], 283100],
    [models[1], 2651000],
  ] as const) {
    const q = quote("Pesquisa", m, 800, true);
    assert.equal(q.reserve, r);
    assert.ok(q.reserve > 150000);
    assert.equal(quote("Pesquisa", m, 800, false).reserve, r - 10000);
  }
  assert.equal(quote("Assistida", model, 800).reserve, 3877);
  assert.equal(quote("Sonda", model, 128).reserve, 916);
});
test("47 • rejeição de tier, modelo, preço e gravação ambíguos antes de validar conteúdo", async () => {
  const ok = metered(100, 8);
  assert.ok(verifiedUsage(ok, model));
  for (const patch of [
    (v: any) => delete v.service_tier,
    (v: any) => (v.service_tier = "priority"),
    (v: any) => (v.model = models[1]),
    (v: any) => delete v.usage.input_tokens_details,
    (v: any) => v.usage.total_tokens++,
    (v: any) => (v.usage.input_tokens_details.cache_write_tokens = 1),
    (v: any) => (v.usage.input_tokens_details.cached_tokens = 10),
    (v: any) =>
      (v.usage.input_tokens_details.cache_write_tokens_details.ttl_12h_tokens = 5),
    (v: any) =>
      delete v.usage.input_tokens_details.cache_write_tokens_details
        .ttl_30m_tokens,
  ]) {
    const v = structuredClone(ok);
    patch(v);
    assert.equal(verifiedUsage(v, model), false);
    let usage: any = null;
    const text = { mode: "Sonda", actor: "NEXUS", kind: "probe" };
    await assert.rejects(
      roundTrip(
        payload(text, model, 128, []),
        text,
        1,
        Date.now() + 5000,
        async () => Response.json({ ...v, output: [] }),
        async () => {},
        async (u) => {
          usage = u;
        },
        async () => {},
      ),
      /Fatura N.D/,
    );
    assert.equal(usage.charge, null);
    assert.ok(usage.status.includes(billingBlock));
    const req = requestFor(
      { actor: "IRIS", mode: "IA" },
      model,
      500,
      {},
      [],
      [],
    );
    assert.equal(
      (await respond("", req, async () => Response.json({ ...v, output: [] })))
        .error,
      billingBlock,
    );
  }
});
test("47 • nenhuma chamada com modo implícito, breakpoint, tier alterado ou web nativa", async () => {
  assert.throws(() => quote("Pesquisa", "unknown", 800, true));
  const base = billingPolicy();
  assert.ok(requestPolicy(base));
  for (const patch of [
    { service_tier: "auto" },
    { prompt_cache_options: { mode: "explicit", ttl: "12h" } },
    { background: true },
    {
      input: [{ content: [{ prompt_cache_breakpoint: { mode: "explicit" } }] }],
    },
  ])
    assert.equal(requestPolicy({ ...base, ...patch }), false);
  const body = payload(task, model, 800, []);
  let attempts = 0;
  await assert.rejects(
    roundTrip(
      body,
      task,
      1,
      Date.now() + 5000,
      fetch,
      async () => {
        attempts++;
      },
      async () => {},
      async () => {},
    ),
    /Pesquisa web suspensa/,
  );
  assert.equal(attempts, 0);
  const req = requestFor(
    { actor: "ATLAS", mode: "Web" },
    model,
    800,
    {},
    [],
    [],
  );
  assert.match((await respond("", req)).error, /Pesquisa web suspensa/);
});
test("47 • QA com flags antigas e aprovação não reabre Pesquisa, nem string de laboratório", async (t) => {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const cfg = {
    ...env,
    AGENT_ENV: "qa",
    QA_RESEARCH_DAY: clock(Date.now()).slice(0, 10),
    QA_RESEARCH_USD: "1.00",
    AI_WEB_ENABLED: "true",
    AI_WEB_USD: "1",
    AI_DAILY_BUDGET: "1",
    AI_MONTHLY_BUDGET: "4.5",
  };
  const id = randomUUID();
  const b = {
    op: "stage",
    actor: "ATLAS",
    mode: "Pesquisa",
    tool: "",
    subject: "nacionais-pod",
    goal: "",
    id,
  };
  const run = (transport: any, cmd: any) =>
    engine(
      { ...cfg, testTransport: transport },
      cmd,
      new URLSearchParams(),
      true,
    );
  for (const val of [undefined, "true", true, () => false]) {
    const r = await run(val, b);
    assert.equal(r.status, 409);
    assert.match(await r.text(), /Pesquisa web suspensa/);
  }
  assert.equal((await run(env.testTransport, b)).status, 200);
  const r = await run(undefined, {
    op: "execute",
    id: id + ":0",
    model,
    cap: 283100,
  });
  assert.equal(r.status, 409);
  assert.match(await r.text(), /Pesquisa web suspensa/);
  assert.equal(db.prepare("SELECT count(*) n FROM ledger").get()?.n, 0);
});
test("47 • reserva sem confirmação impede corrida, sobrevive à virada e preserva histórico", async (t) => {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const run = (b: any) => engine(env, b, new URLSearchParams(), true);
  const id = randomUUID();
  assert.equal(
    (
      await run({
        op: "stage",
        actor: "NEXUS",
        mode: "Sonda",
        tool: "",
        subject: "",
        goal: "",
        id,
      })
    ).status,
    200,
  );
  db.exec(
    "INSERT INTO ledger(task,status,day,month,reserved,charge) VALUES('old','Resposta validada','2026-01-01','2026-01',230600,11961),('pending','Reserva v47','2026-01-01','2026-01',283100,NULL)",
  );
  for (const marker of ["Reserva v47", billingBlock]) {
    db.prepare("UPDATE ledger SET status=? WHERE task='pending'").run(marker);
    const r = await run({ op: "execute", id: id + ":0", model, cap: 916 });
    assert.equal(r.status, 409);
    assert.match(await r.text(), /Fatura N.D/);
    const status = (await (await run(null)).json()) as any;
    assert.equal(status.connectivity.billingBlock, billingBlock);
  }
  assert.equal(
    db.prepare("SELECT charge FROM ledger WHERE task='old'").get()?.charge,
    11961,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM ledger").get()?.n, 2);
});
const row = {
  url: "https://example.org/fixture/a",
  content: "PRIVATE_SAMPLE",
  title: "PRIVATE",
  raw_content: null,
};
const response = (patch: any = {}) => ({
  status: 200,
  redirected: false,
  finished: 2000,
  bytes: new TextEncoder().encode(
    JSON.stringify({
      query: basicContract.body.query,
      results: [row, row],
      usage: { credits: 1 },
      ...patch,
    }),
  ),
});
test("47 • contrato Tavily desabilitado, um lote para três perfis, nenhum texto, segredo ou inferência", () => {
  const read = fixtureReader(1000);
  assert.equal(basicContract.enabled, false);
  assert.equal(basicContract.body.auto_parameters, false);
  assert.equal(basicContract.body.search_depth, "basic");
  const batch = read(response(), 2000);
  assert.equal(batch.ATLAS.length, 1);
  assert.equal(batch.ATLAS, batch.MERCURY);
  assert.equal(batch.TITAN, batch.ATLAS);
  assert.equal(batch.approved, false);
  assert.doesNotMatch(JSON.stringify(batch), /PRIVATE|Bearer/);
  assert.throws(() => read(response(), 2001));
});
test("47 • envelope limitado, nenhum retry em tarifa, domínio, tamanho ou tempo incompatível", () => {
  for (const r of [
    response({ usage: null }),
    response({ usage: { credits: 2 } }),
    response({ query: "outro" }),
    response({ answer: "texto" }),
    response({ auto_parameters: { search_depth: "advanced" } }),
    response({ results: Array(6).fill(row) }),
    { ...response(), status: 202 },
    { ...response(), redirected: true },
    { ...response(), finished: 6000 },
    { ...response(), bytes: new Uint8Array(65537) },
    { ...response(), bytes: new Uint8Array([255]) },
    ...[
      "https://example.org@localhost/fixture/a",
      "https://example.org/fixture/a?key=PRIVATE",
      "http://127.0.0.1",
      "https://example.org/fixture/a/../b",
    ].map((url) => response({ results: [{ url }] })),
  ]) {
    const read = fixtureReader(1000);
    assert.throws(() => read(r, 6000), /teste/);
    assert.throws(() => read(response(), 6000));
  }
  assert.throws(() => fixtureReader(1000)(response(), 86401000));
  assert.equal(
    fixtureReader(1000)(response({ results: [] }), 2000).ATLAS.length,
    0,
  );
});

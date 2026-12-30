// No external transport. All input variants, credentials and receipts are synthetic.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { command, key, gates, guboTransport } from "./gubo-fixture.ts";
import { guboRead } from "../src/operations/gubo.ts";
import {
  researchConfirmation,
  screenVariants,
  lifetime,
} from "../src/operations/variant-research.ts";
import { quote } from "../src/agents/responses.ts";
import { models } from "../src/provider.ts";

let egress = 0;
globalThis.fetch = async () => {
  egress++;
  throw Error("egress denied");
};
test.after(() => assert.equal(egress, 0));
function setup(t: TestContext, options = {}) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e = { ...env, ...gates, GUBO_TEST_API_KEY: key() };
  const { send, calls } = guboTransport(e.GUBO_TEST_API_KEY, options);
  const req = { ...command(), confirmation: researchConfirmation };
  const run = (patch = {}, auth = true, cfg = {}) =>
    guboRead({ ...e, ...cfg }, { ...req, ...patch }, auth, send);
  return { db, e, req, run, calls, send };
}
test("Triagem opcional · só os dois GET do catálogo, três leitores, nenhum custo de inferência, repetição bloqueada", async (t) => {
  const { db, run, calls, e } = setup(t, { scopes: ["catalogo:ler"] });
  const result = await Promise.all([run(), run()]);
  assert.deepEqual(result.map((x) => x.status).sort(), [200, 429]);
  const raw = await result.find((r) => r.ok)!.text();
  const { analysis: a, providerCalls, quote: freight } = JSON.parse(raw);
  assert.equal(providerCalls, 2);
  assert.equal(freight, null);
  assert.deepEqual(calls, ["/conexao", "/catalogo/variantes?limite=10"]);
  assert.equal(a.channel, "fixture interceptada");
  assert.equal(a.verdict, "sem_prova");
  assert.equal(a.until - a.observed, 300000);
  assert.equal(a.commercialEvidence, false);
  assert.equal(a.modelCalls + a.additionalProviderRequests, 0);
  const v = a.variants[0];
  assert.equal(v.standardSku, "LAB-PT-M");
  assert.equal(v.referenceCents, 1234);
  assert.equal(v.currency, "BRL");
  assert.equal(v.mentions, 0);
  for (const k of [
    "stock",
    "originCountry",
    "margin",
    "demand",
    "acquisition",
    "freight",
  ])
    assert.equal(v[k], null);
  assert.doesNotMatch(raw, /PRIVATE|example.invalid|https?:|gubo_test_|Bearer/);
  assert.ok(!raw.includes(e.GUBO_TEST_API_KEY));
  db.prepare("UPDATE quota SET n=0 WHERE k='gubo-test/lease'").run();
  assert.equal((await run({ id: command().id })).status, 429);
  assert.equal(calls.length, 2);
  for (const table of [
    "tasks",
    "ledger",
    "memory",
    "supplier_reads",
    "source_facts",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()?.n, 0);
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM records WHERE value LIKE '%LAB-PT-M%'")
      .get()?.n,
    0,
  );
});
test("Triagem · ambiente, titular, pausa, escopo, URL, SKU, agenda, confirmação e operadores", async (t) => {
  const { db, calls, run } = setup(t);
  assert.equal((await run({}, false)).status, 403);
  for (const cfg of [
    { AGENT_ENV: "prod" },
    { GUBO_SCOPE_CONFIRMED: "false" },
    { GUBO_SANDBOX_ENABLED: "false" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { GUBO_TEST_API_KEY: "gubo_live_FORBIDDEN" },
  ])
    assert.ok(!(await run({}, true, cfg)).ok);
  for (const patch of [
    { url: "https://example.invalid" },
    { sku: "LAB-PT-M" },
    { next: "private" },
    { source: "other" },
    { confirmation: true },
    { scenario: "freight_unavailable" },
    { op: "publish" },
    { model: "web" },
    { scenario: "catalogo" },
  ])
    assert.equal((await run(patch)).status, 409);
  for (const actor of ["TITAN", "MERCURY", "ATLAS"]) {
    db.prepare("UPDATE operators SET enabled=0 WHERE name=?").run(actor);
    assert.equal((await run()).status, 409);
    db.prepare("UPDATE operators SET enabled=1 WHERE name=?").run(actor);
  }
  db.exec(
    "UPDATE records SET value=json_set(value,'$.scheduled',1) WHERE name='control'",
  );
  assert.equal((await run()).status, 409);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.scheduled',0,'$.paused',1) WHERE name='control'",
  );
  assert.equal((await run()).status, 409);
  assert.equal(calls.length, 0);
});
test("Triagem · sem vazamento em falha de contrato, limite, timeout, perfil e redirecionamento", async (t) => {
  for (const options of [
    { duplicate: true },
    { badHeader: "catalog" },
    { location: true },
    { mode: "producao" },
    { scopes: ["catalogo:ler", "pedidos:criar"] },
    { variant: (i: any) => (i.sku_padrao = "https://example.invalid") },
  ]) {
    const { run, calls } = setup(t, options);
    const ret = await run();
    assert.equal(ret.status, 409);
    assert.doesNotMatch(await ret.text(), /PRIVATE|invalid|gubo_test_|http:/);
    assert.ok(calls.length <= 2);
  }
  for (const reason of [
    "bytes",
    "status",
    "timeout",
    "header",
    "oversize",
    "paused",
    "disabled",
  ]) {
    const { e, req, send, db } = setup(t);
    let n = 0;
    const r = await guboRead(e, req, true, async (url, init) => {
      n++;
      assert.ok(
        [
          "https://api.gubo.com.br/v1/conexao",
          "https://api.gubo.com.br/v1/catalogo/variantes?limite=10",
        ].includes(String(url)),
      );
      assert.equal(init?.method, "GET");
      assert.equal(init?.redirect, "error");
      assert.ok(init?.signal);
      if (n === 1) return send(url, init);
      if (reason === "timeout")
        throw new DOMException("PRIVATE", "TimeoutError");
      if (reason === "paused")
        db.exec(
          "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
        );
      if (reason === "disabled")
        db.exec("UPDATE operators SET enabled=0 WHERE name='TITAN'");
      if (["paused", "disabled"].includes(reason)) return send(url, init);
      const row = {
        objeto: "lista",
        dados: [],
        tem_mais: false,
        proximo_cursor: null,
        extra: reason === "bytes" ? "x".repeat(131072) : null,
      };
      if (reason === "oversize") row.dados = Array(11).fill({});
      return Response.json(row, {
        status: reason === "status" ? 429 : 200,
        headers: {
          "Gubo-Modo": "teste",
          ...(reason === "header" ? { "Content-Length": "131073" } : {}),
        },
      });
    });
    assert.equal(r.status, 409);
    assert.equal(n, 2);
    assert.doesNotMatch(await r.text(), /PRIVATE|gubo_test_|sku_padrao/);
  }
});
test("Triagem · disponibilidade, página vazia, SKU Unicode preservado, validade e colisão de vínculo", async (t) => {
  for (const opts of [
    { empty: true },
    { unavailable: true },
    { accented: true },
  ]) {
    const { run } = setup(t, opts);
    const res = await run();
    assert.ok(res.ok);
    const { analysis: a } = (await res.json()) as any;
    if (opts.empty) assert.equal(a.variants.length, 0);
    if (opts.unavailable) {
      assert.equal(a.available, 0);
      assert.match(a.variants[0].titan, /Bloquear/);
    }
    if (opts.accented) {
      assert.equal(a.variants[0].mentions, null);
      assert.match(a.variants[0].standardSku, /ÚNICO$/);
    }
  }
  const x = { standardSku: "A-B-C", boundSku: "D-E-F" },
    y = { standardSku: "D-E-F", boundSku: "Q-R-S" };
  assert.throws(() => screenVariants([x, y], false, [], 10, true, 11));
  assert.throws(() => screenVariants([], false, [], 10, true, 10 + lifetime));
  assert.throws(() => screenVariants([], false, [], 12, true, 11));
  assert.throws(() =>
    screenVariants([], false, Array(21).fill({}), 10, true, 11),
  );
});
test("Pesquisa · reserva integral dos modelos e hipótese de custo de cache, nenhuma troca de modelo", () => {
  assert.deepEqual(models, ["gpt-6-luna", "gpt-6.1-terra"]);
  assert.equal(quote("Pesquisa", models[0], 800, true).reserve, 283100);
  assert.equal(quote("Pesquisa", models[1], 800, true).reserve, 2651000);
  assert.equal(quote("Assistida", models[0], 800).total, 7754);
  assert.equal(quote("Assistida", models[1], 800).total, 77536);
});
test("Cenários offline · cache pode ultrapassar o teto, nenhuma alternativa habilitada", async () => {
  const { scenarios } = await import("../tools/research-envelope.mjs");
  const results = scenarios();
  assert.deepEqual(
    results.map((x: any) => x.micros),
    [
      230600, 283100, 220600, 2126000, 2651000, 125300, 151550, 101000, 2039,
      2448, 0,
    ],
  );
  assert.ok(
    results.every(
      (x: any) => x.authorized === false && x.threeSeparate === 3 * x.micros,
    ),
  );
});

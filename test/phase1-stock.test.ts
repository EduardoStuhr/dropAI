// All provider payloads are intercepted. Fixtures only, no accounts or real orders.
import test from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { seedDraft, domain } from "./desk-fixture.ts";
import { gates, key, command, guboTransport } from "./gubo-fixture.ts";
import { labFlow } from "./gubo-flow-fixture.ts";
import { regions, sku, freight } from "../src/operations/gubo-contract.ts";
import { matchDrafts } from "../src/operations/variant-stock.ts";
import { guboRead, guboStatus } from "../src/operations/gubo.ts";
let external = 0;
globalThis.fetch = async () => {
  external++;
  throw Error("denied");
};
test.after(() => assert.equal(external, 0));

function lab(t: any, options: any = {}) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const secret = key();
  const e = {
    ...env,
    ...gates,
    GUBO_TEST_API_KEY: secret,
    SHOP_DOMAIN: domain,
    GUBO_QA_QUOTE_ENABLED: "true",
    GUBO_FLOW_ENABLED: "false",
    GUBO_FLOW_CREATE_ENABLED: "false",
    GUBO_FLOW_PAY_ENABLED: "false",
  };
  const reader = guboTransport(secret, { accented: true, ...options });
  const quote = labFlow(secret);
  const sent: any[] = [];
  const send: typeof fetch = async (url, init) => {
    const req = new Request(url, init);
    assert.equal(init?.redirect, "error");
    if (req.method === "GET") return reader.mock(req);
    assert.equal(req.url, "https://api.gubo.com.br/v1/fretes/cotacoes");
    sent.push(await req.clone().json());
    return quote.mock(req);
  };
  const cmd = (region = "SE") => ({
    ...command(region),
    confirmation: "GUBO_REGIONAL_TEST_ONCE",
  });
  return { db, e, reader, quote, sent, cmd, send };
}

test("Fase 1 • um destino público por aprovação, referência de frete não fecha custo entregue", async (t) => {
  for (const region of Object.keys(regions) as (keyof typeof regions)[]) {
    const { db, e, reader, quote, sent, cmd, send } = lab(t);
    const b = cmd(region);
    const pair = await Promise.all([
      guboRead(e, b, true, send),
      guboRead(e, cmd(region), true, send),
    ]);
    assert.deepEqual(pair.map((r) => r.status).sort(), [200, 429]);
    const raw = await pair.find((r) => r.ok)!.text();
    assert.ok(!raw.includes(e.GUBO_TEST_API_KEY));
    assert.doesNotMatch(raw, /CANARY|CRU-U|PRIVATE|\d{5}-\d{3}/);
    const out = JSON.parse(raw);
    assert.equal(out.quote.region, region);
    assert.equal(out.quote.sku, sku);
    assert.equal(out.quote.days, 10);
    assert.equal(out.quote.cents, 1533);
    assert.equal(out.quote.returns, null);
    assert.equal(out.quote.deliveredCost, null);
    assert.equal(out.quote.commercialEvidence, false);
    assert.equal(out.analysis.variants[0].exchangePolicy, null);
    assert.equal(out.analysis.variants[0].stock, null);
    assert.equal(out.analysis.variants[0].shortlisted, false);
    assert.equal(out.analysis.variants[0].shop.quantity, null);
    assert.ok(out.analysis.until <= out.quote.expires);
    assert.equal((await guboRead(e, b, true, send)).status, 429);
    assert.deepEqual(reader.calls, [
      "/conexao",
      "/catalogo/variantes?limite=10",
    ]);
    assert.deepEqual(quote.calls, ["/fretes/cotacoes"]);
    assert.deepEqual(sent, [freight(region)]);
    assert.equal(db.prepare("SELECT count(*) n FROM shop_rows").get()?.n, 0);
  }
});
test("Fase 1 • sem permissão de destino, chave ampliada, gate ou titular, nenhuma cotação", async (t) => {
  const { e, reader, cmd, send, sent } = lab(t);
  for (const patch of [
    { GUBO_QA_QUOTE_ENABLED: "false" },
    { GUBO_FLOW_ENABLED: "true" },
    { GUBO_FLOW_CREATE_ENABLED: "true" },
    { GUBO_FLOW_PAY_ENABLED: "true" },
    { AGENT_ENV: "prod" },
  ]) {
    assert.equal(guboStatus({ ...e, ...patch }).quotationOnly, false);
    assert.ok(!(await guboRead({ ...e, ...patch }, cmd(), true, send)).ok);
  }
  for (const b of [
    cmd("00000-100"),
    cmd("__proto__"),
    { ...cmd(), cep: "outro" },
    { ...cmd(), sku: "outro" },
    command("N"),
  ])
    assert.equal((await guboRead(e, b, true, send)).status, 409);
  assert.equal((await guboRead(e, cmd(), false, send)).status, 403);
  assert.equal(reader.calls.length + sent.length, 0);
  for (const options of [
    { unavailable: true },
    { accented: false },
    { scopes: ["catalogo:ler"] },
    { scopes: ["catalogo:ler", "fretes:cotar", "pedidos:criar"] },
    { duplicate: true },
  ]) {
    const x = lab(t, options);
    assert.equal((await guboRead(x.e, x.cmd(), true, x.send)).status, 409);
    assert.equal(x.sent.length, 0);
  }
});
test("Fase 1 • não promover CEP, serviço, SKU, validade, SLA, 202 ou simulação divergente", async (t) => {
  for (const mutate of [
    (v: any) => (v.cep = regions.N),
    (v: any) => (v.itens[0].sku = "OUTRO"),
    (v: any) => v.opcoes[0].prazo_total_dias_uteis++,
    (v: any) => (v.valida_ate = new Date().toISOString()),
    (v: any) => (v.simulada = true),
    (v: any) => (v.opcoes[0].servico = v.escolha.servico = "indefinido"),
    (v: any) => (v.situacao = "pendente"),
  ]) {
    const { e, cmd, send, quote } = lab(t);
    quote.lab.mutate = async (_path, r) => {
      const obj: any = await r.json();
      mutate(obj);
      return Response.json(obj, {
        status: obj.situacao === "pendente" ? 202 : 201,
        headers: { "Gubo-Modo": "teste" },
      });
    };
    assert.equal((await guboRead(e, cmd(), true, send)).status, 409);
    assert.equal((await guboRead(e, cmd(), true, send)).status, 429);
    assert.equal(quote.calls.length, 1);
  }
});
test("Fase 1 • SKU vinculado exato e saldo zero exclusivamente do DRAFT, sem escrita ou sincronização remota", async (t) => {
  const { db, e, send } = lab(t);
  seedDraft(db);
  db.exec(
    "UPDATE shop_rows SET body=json_set(body,'$.sku','DROPAI-ECO-ESS01-CRU-U','$.inventoryQuantity',0) WHERE kind='variants'",
  );
  const before = db.prepare("SELECT * FROM shop_rows").all();
  const res = await guboRead(
    e,
    { ...command(), confirmation: "GUBO_CATALOG_TRIAGE_ONCE" },
    true,
    send,
  );
  const x: any = await res.json();
  assert.equal(res.status, 200);
  const v = x.analysis.variants[0];
  assert.equal(v.shop.quantity, 0);
  assert.equal(v.stock, null);
  assert.equal(v.margin, null);
  assert.equal(v.shortlisted, false);
  assert.ok(v.shop.at > 0);
  assert.equal(v.standardSku, sku);
  assert.deepEqual(db.prepare("SELECT * FROM shop_rows").all(), before);
});
test("Fase 1 • colisão, diferença de caixa, alias, publicação, estoque sem controle e eventos pendentes deixam saldo N/D", async (t) => {
  for (const sql of [
    "UPDATE shop_rows SET body=json_set(body,'$.sku','lab-31') WHERE kind='variants'",
    "UPDATE shop_rows SET body=json_set(body,'$.tracked',json('false')) WHERE kind='variants'",
    "UPDATE shop_rows SET body=json_set(body,'$.status','ACTIVE') WHERE kind='products'",
    "UPDATE shop_rows SET body=json_set(body,'$.inventoryPolicy','CONTINUE') WHERE kind='variants'",
    "UPDATE shop_runs SET started=started-900000",
    "INSERT INTO events(id,topic) VALUES('isolated.myshopify.com|1','inventory_levels/update')",
    "INSERT INTO shop_rows SELECT store,run,kind,id||'1',json_set(body,'$.id',id||'1','$.sku','ALT','$.item',json_extract(body,'$.item')||'1') FROM shop_rows WHERE kind='variants'",
  ]) {
    const { db, e } = lab(t);
    seedDraft(db);
    const row = { standardSku: "ALT", boundSku: "LAB-31" };
    assert.equal((await matchDrafts(e, [row]))[0].quantity, 42);
    assert.equal(
      (await matchDrafts(e, [{ standardSku: "LAB-31", boundSku: "ALT" }]))[0]
        .quantity,
      null,
    );
    db.exec(sql);
    assert.equal((await matchDrafts(e, [row]))[0].quantity, null);
  }
});

import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { seedDraft, domain } from "./desk-fixture.ts";
import {
  alias,
  legacy,
  command,
  transport,
  sevenOptions,
} from "./pod-fixture.ts";
import { productionPin } from "../src/agents/tavily.ts";
import { manualGubo, podStatus } from "../src/operations/official-pod.ts";
import { slot } from "../src/operations/official-catalog.ts";
import { item, sku } from "../src/operations/gubo-contract.ts";
globalThis.fetch = async () => {
  throw Error("external egress disabled");
};
function setup(t: any, opts: any = {}) {
  const { db, env } = sandbox();
  t.after(() => db.close());
  const { vars, calls, send } = transport(opts);
  const e = {
    DB: env.DB,
    PROD_SNAPSHOT_DOMAIN: domain,
    AGENT_ENV: "production",
    PROD_DATABASE_PIN: productionPin,
    PROD_ACCESS_AUTH_ENABLED: "true",
    MAX_LEVEL: 2,
    PROD_PRIMARY_READ_ENABLED: "false",
    PROD_TAVILY_ENABLED: "false",
    PROD_TAVILY_BATCH_ENABLED: "false",
    ...vars,
  };
  const v1 = legacy();
  db.prepare("INSERT INTO records VALUES(?,?)").run(slot, v1);
  db.prepare("INSERT INTO records VALUES('release/official/v1',?)").run(
    productionPin,
  );
  const view = async () => (await podStatus(e)) as any;
  const invoke = (op: string, i: number) =>
    manualGubo(e, command(op, i), true, send);
  const count = () => calls.filter((x) => x.startsWith("POST")).length;
  return { e, v1, db, view, invoke, count, calls, send };
}
const cat = "renewCatalog",
  quote = "quoteFreight",
  poll = "pollFreight";
function clock(t: any) {
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  t.after(() => {
    Date.now = real;
  });
  return (ms: number) => (now += ms);
}
test("51 • catálogo renovável, dois códigos, DRAFT local e POST único 201, histórico e TTL", async (t) => {
  const advance = clock(t),
    { db, view, invoke, v1, count } = setup(t);
  seedDraft(db);
  db.prepare(
    "UPDATE shop_rows SET body=json_set(body,'$.sku',?) WHERE kind='variants'",
  ).run(alias);
  assert.equal((await view()).enabled, true);
  assert.equal((await invoke(quote, 0)).status, 409);
  assert.deepEqual(
    (await Promise.all([invoke(cat, 0), invoke(cat, 0)]))
      .map((r) => r.status)
      .sort(),
    [200, 409],
  );
  const current = await view();
  assert.equal(current.variants[0].sku, sku);
  assert.equal(current.variants[0].boundSku, alias);
  assert.equal(current.variants[0].stock, null);
  assert.equal(current.variants[0].mapping.quantity, 42);
  assert.equal(current.variants[0].capacity, null);
  assert.equal(current.freight.quote, true);
  assert.equal((await invoke(cat, 1)).status, 409);
  assert.deepEqual(
    (await Promise.all([invoke(quote, 1), invoke(quote, 1)]))
      .map((r) => r.status)
      .sort(),
    [200, 409],
  );
  const v = await view();
  assert.equal(v.freight.result.cents, 456);
  assert.equal(v.freight.result.productionDays, 7);
  assert.equal(v.freight.result.transitDays, 2);
  assert.equal(v.freight.result.days, 9);
  assert.equal(v.APOLLO.landed, null);
  assert.equal(v.NEXUS.finalist, false);
  assert.equal((await invoke(quote, 2)).status, 409);
  advance(300001);
  assert.equal((await view()).variants.length, 0);
  assert.equal((await invoke(cat, 2)).status, 200);
  assert.equal((await view()).freight.sameCatalog, false);
  assert.equal((await invoke(quote, 3)).status, 409);
  advance(1500000);
  assert.equal((await view()).freight.result, null);
  assert.equal((await invoke(quote, 3)).status, 409);
  assert.equal(count(), 1);
  assert.equal(
    db.prepare("SELECT value FROM records WHERE name=?").get(slot)?.value,
    v1,
  );
  const saved = JSON.stringify(
    db
      .prepare("SELECT * FROM records WHERE name GLOB 'production/gubo/*'")
      .all(),
  );
  assert.doesNotMatch(
    saved + JSON.stringify(v),
    /PRIVATE|gubo_live_|con_LAB|Bearer|@/,
  );
});
test("51 • 202 aguarda Retry-After e exige confirmação nova de GET, sem repetir POST", async (t) => {
  const advance = clock(t),
    { view, invoke, count, calls } = setup(t, { pending: true });
  assert.ok((await invoke(cat, 0)).ok);
  assert.ok((await invoke(quote, 1)).ok);
  assert.equal((await view()).freight.phase, "PENDENTE");
  assert.equal((await invoke(poll, 2)).status, 409);
  assert.equal((await invoke(quote, 2)).status, 409);
  advance(2001);
  assert.deepEqual(
    (await Promise.all([invoke(poll, 2), invoke(poll, 2)]))
      .map((r) => r.status)
      .sort(),
    [200, 409],
  );
  assert.match(calls.at(-1)!, /^GET \/fretes\/cotacoes\/cot_/);
  const v = await view();
  assert.equal(v.freight.result.cents, 456);
  assert.equal((await invoke(poll, 3)).status, 409);
  assert.equal(count(), 1);
  assert.doesNotMatch(JSON.stringify(v), /cot_|gubo_live_/);
});
test("51 • autorização, origem, validade do v1, pausa, agenda, quota e revisão", async (t) => {
  const { e, db, view, send, calls } = setup(t);
  const b = command(cat, 0);
  for (const patch of [
    { AGENT_ENV: "qa" },
    { PROD_DATABASE_PIN: "" },
    { MAX_LEVEL: 1 },
    { PROD_ACCESS_AUTH_ENABLED: "false" },
    { PROD_TAVILY_BATCH_ENABLED: "true" },
    { PROD_GUBO_CATALOG_ENABLED: "false" },
    { PROD_GUBO_READ_CONFIRMED: "" },
    { PROD_GUBO_CATALOG_KEY: "gubo_test_" + crypto.randomUUID() },
  ])
    assert.ok(!(await manualGubo({ ...e, ...patch }, b, true, send)).ok);
  assert.equal((await manualGubo(e, b, false, send)).status, 403);
  for (const p of [
    { op: "officialCatalog" },
    { revision: 1 },
    { confirmation: "force" },
    { id: 1 },
    { sku },
    { cep: "00000-100" },
    { url: "https://example.invalid" },
    { op: "pay" },
  ])
    assert.ok(!(await manualGubo(e, { ...b, ...p }, true, send)).ok);
  for (const patch of [
    { paused: true },
    { scheduled: true },
    { level: 1 },
    { paused: "false" },
  ]) {
    db.prepare("UPDATE records SET value=? WHERE name='control'").run(
      JSON.stringify({ paused: false, scheduled: false, level: 2, ...patch }),
    );
    assert.ok(!(await manualGubo(e, b, true, send)).ok);
  }
  db.exec(
    "UPDATE records SET value=json_object('paused',0,'scheduled',0,'level',2) WHERE name='control'",
  );
  db.prepare("UPDATE records SET value='{}' WHERE name=?").run(slot);
  assert.equal((await view()).enabled, false);
  assert.ok(!(await manualGubo(e, b, true, send)).ok);
  assert.equal(calls.length, 0);
});
test("51 • chave separada, escopo exclusivo e mesma conexão antes de cotar", async (t) => {
  for (const bad of [
    "gate",
    "key",
    "attestation",
    "scope",
    "connection",
    "quota",
    "paused",
    "payment",
    "mode",
  ]) {
    const l = setup(t, {
      connect: (x: any, catalog: boolean) => {
        if (catalog) return;
        if (bad === "scope") x.chave.escopos.push("pedidos:ler");
        if (bad === "quota") x.consumo_hoje.cotacoes = 1000;
        if (bad === "connection") x.id = "con_DIFF0001";
        if (bad === "payment") x.pagamento = "automatico";
        if (bad === "mode") x.modo = "teste";
        if (bad === "paused")
          l.db.exec(
            "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
          );
      },
    });
    assert.ok((await l.invoke(cat, 0)).ok);
    if (bad === "gate") l.e.PROD_GUBO_FREIGHT_ENABLED = "false";
    if (bad === "key") l.e.PROD_GUBO_FREIGHT_KEY = l.e.PROD_GUBO_CATALOG_KEY;
    if (bad === "attestation") l.e.PROD_GUBO_FREIGHT_CONFIRMED = "";
    assert.ok(!(await l.invoke(quote, 1)).ok);
    assert.equal(l.count(), 0);
  }
});
test("51 • indisponibilidade POD, variante diferente, SKU sensível e vencimento", async (t) => {
  const advance = clock(t);
  for (const patch of [
    { disponivel: false, motivo_indisponivel: "variante_pausada" },
    { tamanho: "M", sku_padrao: "DROPAI-ECO-ESS01-ALG-M" },
    { sku: "PRIVATE_TOKEN" },
    {},
  ]) {
    const l = setup(t, { item: (x: any) => Object.assign(x, patch) });
    await l.invoke(cat, 0);
    if (!Object.keys(patch).length) advance(300001);
    assert.ok(!(await l.invoke(quote, 1)).ok);
    assert.equal(l.count(), 0);
  }
});
test("51 • falha fechada em 202 inválido, redirect, preço, SKU, unidade, prazo e timeout", async (t) => {
  for (const [pending, modify, status] of [
    [true, (_: any, h: any) => delete h.Location],
    [true, (_: any, h: any) => (h.Location = "https://example.invalid/")],
    [true, (_: any, h: any) => (h.Location += "/../")],
    [true, (_: any, h: any) => (h["Retry-After"] = "0")],
    [true, (_: any, h: any) => delete h["Retry-After"]],
    [false, (x: any) => (x.simulada = true)],
    [false, (x: any) => (x.cep = "99999999")],
    [false, (x: any) => (x.itens[0].sku = "WRONG")],
    [false, (x: any) => (x.itens[0].quantidade = 2)],
    [false, (x: any) => (x.opcoes[0].prazo_total_dias_uteis = 10)],
    [false, (x: any) => (x.escolha.preco_centavos = 1)],
    [false, (x: any) => (x.valida_ate = "2000-01-01T00:00:00Z")],
    [
      false,
      () => {
        throw Error("timeout PRIVATE");
      },
    ],
    [false, null, 429],
    [false, null, 302],
  ]) {
    const l = setup(t, { pending, modify, status });
    assert.ok((await l.invoke(cat, 0)).ok);
    assert.equal((await l.invoke(quote, 1)).status, 409);
    assert.equal((await l.invoke(quote, 2)).status, 409);
    const v = await l.view();
    assert.equal(v.freight.result, null);
    assert.equal(v.freight.reconcile, true);
    assert.equal(l.count(), 1);
    assert.doesNotMatch(JSON.stringify(v), /PRIVATE|cot_|gubo_live_/);
  }
});

test("51 • teto de três GETs pendentes, prazo e retenção sem novo POST", async (t) => {
  const advance = clock(t);
  const { view, invoke, count } = setup(t, { pending: true, forever: true });
  assert.ok((await invoke(cat, 0)).ok);
  assert.ok((await invoke(quote, 1)).ok);
  for (let i = 0; i < 3; i++) {
    advance(2001);
    assert.ok((await invoke(poll, i + 2)).ok);
  }
  advance(2001);
  assert.equal((await invoke(poll, 5)).status, 409);
  assert.equal((await view()).freight.reconcile, true);
  advance(1800001);
  assert.ok((await invoke(cat, 5)).ok);
  assert.equal((await invoke(quote, 6)).status, 409);
  assert.equal(count(), 1);
});
test("51 • resultado de outro ID, perda de resposta ou pausa após o POST não permitem replay", async (t) => {
  for (const mode of ["other", "pause", "lost"]) {
    const advance = clock(t);
    const l = setup(t, {
      pending: mode === "other",
      modify: (q: any, _: any, post: boolean) => {
        if (!post) q.id = "cot_WRONG123";
        else if (mode === "pause")
          l.db.exec(
            "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
          );
        else if (mode === "lost") throw Error("timeout");
      },
    });
    assert.ok((await l.invoke(cat, 0)).ok);
    const b = await l.invoke(quote, 1);
    if (mode === "other") {
      assert.ok(b.ok);
      advance(3000);
      assert.ok(!(await l.invoke(poll, 2)).ok);
    } else assert.ok(!b.ok);
    l.db.exec(
      "UPDATE records SET value=json_set(value,'$.paused',0) WHERE name='control'",
    );
    advance(1800001);
    assert.ok((await l.invoke(cat, (await l.view()).revision)).ok);
    const v = await l.view();
    assert.equal(v.freight.reconcile, true);
    assert.ok(!(await l.invoke(quote, v.revision)).ok);
    assert.equal(l.count(), 1);
  }
});

// Synthetic connection only. Never use a provider identifier as a fixture.
const v4 = "01234567-89ab-4cde-8fab-0123456789ab";
test("54 • UUID v4 e con_ usam o digest exato, sem exposição ou segundo POST", async (t) => {
  for (const id of [v4, "con_Test0001"]) {
    const { db, view, invoke, count } = setup(t, {
      connect(c: any) {
        c.id = id;
      },
    });
    assert.equal((await invoke(cat, 0)).status, 200);
    const saved = db
      .prepare(
        "SELECT value FROM records WHERE name GLOB 'production/gubo/manual-v2/*'",
      )
      .get();
    const hash = createHash("sha256").update(id).digest("hex");
    assert.equal(JSON.parse(String(saved?.value)).connection, hash);
    assert.equal((await invoke(quote, 1)).status, 200);
    assert.equal((await invoke(quote, 1)).status, 409);
    assert.equal((await invoke(quote, 2)).status, 409);
    assert.equal(count(), 1);
    const panel = JSON.stringify(await view());
    assert.ok(!panel.includes(hash));
    for (const data of [
      panel,
      JSON.stringify(db.prepare("SELECT * FROM records").all()),
      JSON.stringify(db.prepare("SELECT * FROM activity").all()),
    ])
      assert.ok(!data.includes(id));
  }
});
test("54 • formato inválido para em conexão antes do catálogo", async (t) => {
  for (const id of [
    null,
    undefined,
    123,
    [v4],
    "arbitrario",
    "con_1234567",
    "con_" + "a".repeat(49),
    v4.toUpperCase(),
    v4 + " ",
    v4.slice(1),
    v4.replaceAll("-", ""),
    v4.replace("-4c", "-1c"),
    v4.replace("-8f", "-7f"),
    v4.replace("-8f", "-cf"),
  ]) {
    const { invoke, calls, view } = setup(t, {
      connect(c: any) {
        c.id = id;
      },
    });
    assert.equal((await invoke(cat, 0)).status, 409);
    assert.equal((await view()).last.phase, "CONEXAO_ID_FORMATO");
    assert.deepEqual(calls, ["GET /conexao"]);
  }
});
test("54 • conexão de frete inválida ou diferente não permite POST", async (t) => {
  for (const [first, second, phase] of [
    [v4, v4.slice(0, -1) + "c", "CONEXAO_DIVERGENTE"],
    ["con_Test0001", "con_test0001", "CONEXAO_DIVERGENTE"],
    [v4, "invalid", "CONEXAO_ID_FORMATO"],
  ]) {
    const { invoke, view, count } = setup(t, {
      connect(c: any, catalog: boolean) {
        c.id = catalog ? first : second;
      },
    });
    assert.equal((await invoke(cat, 0)).status, 200);
    assert.equal((await invoke(quote, 1)).status, 409);
    assert.equal((await view()).last.phase, phase);
    assert.equal((await invoke(quote, 2)).status, 409);
    assert.equal(count(), 0);
  }
});
test("54 • ESCOPO preservado, sem reabrir a revisão ou encurtar a janela", async (t) => {
  const advance = clock(t);
  let extra = true;
  const { invoke, db, view, calls } = setup(t, {
    connect(c: any) {
      c.id = v4;
      if (extra) c.chave.escopos.push("fretes:cotar");
    },
  });
  assert.equal((await invoke(cat, 0)).status, 409);
  assert.equal((await view()).last.phase, "ESCOPO");
  const receipt = db.prepare(
    "SELECT value FROM records WHERE name GLOB 'production/gubo/manual-v2/*' AND json_extract(value,'$.revision')=1",
  );
  const original = receipt.get();
  assert.ok(original);
  extra = false;
  advance(299999);
  assert.equal((await invoke(cat, 1)).status, 409);
  assert.deepEqual(calls, ["GET /conexao"]);
  advance(2);
  assert.equal((await invoke(cat, 0)).status, 409);
  assert.equal((await invoke(cat, 1)).status, 200);
  assert.equal((await view()).revision, 2);
  assert.deepEqual(receipt.get(), original);
});

test("57 • cotação aceita somente ALG literal ou código ALG, pedido exige objeto", () => {
  const data = (cor: unknown) => ({
    itens: [
      {
        produto: "DROPAI-ECO-ESS01",
        cor,
        tamanho: "ÚNICO",
        sku: alias,
        quantidade: 1,
      },
    ],
  });
  item(data("ALG"), alias, false);
  assert.throws(() => item(data("ALG"), alias, true));
  for (const order of [false, true]) {
    item(data({ codigo: "ALG" }), alias, order);
    item(data({ codigo: "ALG", nome: "Algodão Cru" }), alias, order);
    for (const color of [
      null,
      undefined,
      "alg",
      "ALG ",
      "CRU",
      1,
      ["ALG"],
      {},
      { nome: "ALG" },
      { codigo: "ALG " },
      { codigo: "CRU", nome: "Algodão Cru" },
      { codigo: ["ALG"] },
    ])
      assert.throws(() => item(data(color), alias, order));
  }
  assert.throws(() =>
    item(data(Object.create({ codigo: "ALG" })), alias, false),
  );
});

test("57 • sete opções, sem nome na projeção ou no registro, vigência limitada", async (t) => {
  const advance = clock(t);
  const { db, view, invoke, count } = setup(t, {
    modify(q: any) {
      sevenOptions(q);
      q.itens[0].cor.nome = "PRIVATE_COLOR";
      q.opcoes.reverse();
    },
  });
  assert.ok((await invoke(cat, 0)).ok);
  assert.ok((await invoke(quote, 1)).ok);
  const v = await view();
  assert.equal(v.freight.phase, "PRONTA");
  assert.deepEqual(v.freight.result, {
    service: "pax",
    cents: 1282,
    productionDays: 7,
    transitDays: 2,
    days: 9,
    expires: Date.now() + 1800000,
  });
  assert.equal(v.APOLLO.landed, null);
  assert.doesNotMatch(
    JSON.stringify([
      v,
      db.prepare("SELECT * FROM records").all(),
      db.prepare("SELECT * FROM activity").all(),
    ]),
    /PRIVATE_COLOR/,
  );
  advance(1800001);
  assert.equal((await view()).freight.result, null);
  assert.equal(count(), 1);
});

test("57 • CONTRATO após 201 mantém bloqueio e vínculo original mesmo após novo catálogo", async (t) => {
  const advance = clock(t);
  for (const change of [
    (q: any) => {
      q.itens[0].cor.codigo = "CRU";
    },
    (q: any) => {
      q.opcoes[1].preco_centavos = 1281;
    },
    (q: any) => {
      q.opcoes[4].prazo_total_dias_uteis++;
    },
    (q: any) => {
      q.itens[0].sku = "OTHER";
    },
  ]) {
    const { db, invoke, view, calls, count } = setup(t, {
      modify(q: any) {
        sevenOptions(q);
        change(q);
      },
    });
    assert.ok((await invoke(cat, 0)).ok);
    assert.equal((await invoke(quote, 1)).status, 409);
    const original = () =>
      db
        .prepare(
          "SELECT value FROM records WHERE name GLOB 'production/gubo/manual-v2/*' AND json_extract(value,'$.op')='quoteFreight'",
        )
        .get()?.value;
    const raw = original();
    const row = JSON.parse(String(raw));
    assert.equal(row.phase, "CONTRATO");
    assert.equal(row.postPossible, true);
    assert.equal(row.remote, undefined);
    advance(1800001);
    assert.ok((await invoke(cat, 2)).ok);
    const v = await view();
    assert.equal(v.freight.reconcile, true);
    assert.equal(v.freight.sameCatalog, false);
    assert.equal(v.freight.result, null);
    const before = calls.length;
    for (const op of [poll, quote])
      assert.equal((await invoke(op, 3)).status, 409);
    assert.equal(calls.length, before);
    assert.equal(count(), 1);
    assert.equal(original(), raw);
  }
});

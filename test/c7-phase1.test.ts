import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  c7LaunchMaps,
  nfCents,
  readC7Maps,
  resolveC7Map,
} from "../src/operations/c7-catalog.ts";
import { parseC7Html, parseC7Json } from "../src/operations/c7-parse.ts";
import {
  alertsForOffer,
  c7CheckAllowed,
  costRose,
  observeC7,
  runC7Checks,
} from "../src/operations/c7-check.ts";
import {
  manualPurchaseInstruction,
  recordTitanC7,
  titanC7Board,
  titanC7Log,
} from "../src/operations/c7-order.ts";
import {
  c7Catalog,
  createPipeline,
  gates,
  resolveOrderSupplier,
} from "../src/operations/order-pipeline.ts";
import { apolloFromC7 } from "../src/unit-economics.ts";
import { dailyReport, readSnapshot } from "../src/operations/daily-report.ts";
import worker from "../src/worker.ts";
import official from "../src/official.ts";
const kitHtml = readFileSync(
  "test/fixtures/c7/kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa.html",
  "utf8",
);
const linhaHtml = readFileSync(
  "test/fixtures/c7/linha-multifilamento-dyneema-1-5mm-100-metros.html",
  "utf8",
);
const luminariaHtml = readFileSync(
  "test/fixtures/c7/luminaria-de-mesa-led-grampo-regulavel-360-p-leitura.html",
  "utf8",
);
import kitPayload from "./fixtures/c7/kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa.payload.ts";
import linhaPayload from "./fixtures/c7/linha-multifilamento-dyneema-1-5mm-100-metros.payload.ts";
import luminariaPayload from "./fixtures/c7/luminaria-de-mesa-led-grampo-regulavel-360-p-leitura.payload.ts";

const htmlBySlug: Record<string, string> = {
  "kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa": kitHtml,
  "linha-multifilamento-dyneema-1-5mm-100-metros": linhaHtml,
  "luminaria-de-mesa-led-grampo-regulavel-360-p-leitura": luminariaHtml,
};
const payloadBySlug: Record<string, unknown> = {
  "kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa": kitPayload,
  "linha-multifilamento-dyneema-1-5mm-100-metros": linhaPayload,
  "luminaria-de-mesa-led-grampo-regulavel-360-p-leitura": luminariaPayload,
};

function migrated() {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i <= 18; i++)
    db.exec(readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"));
  return db;
}

function d1(db: DatabaseSync) {
  return {
    prepare(sql: string) {
      const stmt = db.prepare(sql);
      const bound = (args: unknown[]) => ({
        async run() {
          stmt.run(...args);
          return { meta: { changes: 1 } };
        },
        async all() {
          return { results: stmt.all(...args) };
        },
      });
      return {
        bind: (...args: unknown[]) => bound(args),
        all: async () => ({ results: stmt.all() }),
        run: async () => {
          stmt.run();
          return { meta: { changes: 1 } };
        },
      };
    },
  };
}

const shipping = {
  name: "Cliente QA",
  street: "Rua de Teste",
  number: "100",
  complement: null,
  district: "Centro",
  city: "Sao Paulo",
  uf: "SP",
  postalCode: "01310100",
  phone: null,
};

const extras = {
  freightCents: 0,
  shopifyBps: 0,
  gatewayBps: 0,
  gatewayFixedCents: 0,
  taxRegime: "unset" as const,
  taxBps: 0,
  cacCents: 0,
  returnReserveBps: 0,
  targetMarginBps: 2000,
};

test("1.9 • migração 0017 cadastra C7 e o vínculo Shopify ↔ URL/custo/embalagem/NF", () => {
  const db = migrated();
  const maps = readC7Maps(db);
  assert.equal(maps.length, 3);
  assert.deepEqual(
    maps.map((m) => [m.shopProductId, m.costCents, m.packCents, m.nfBps, m.supplierUrl]),
    c7LaunchMaps.map((m) => [m.shopProductId, m.costCents, m.packCents, m.nfBps, m.supplierUrl]),
  );
  assert.equal(
    db.prepare("SELECT kind FROM suppliers WHERE id='c7-drop'").get()!.kind,
    "manual",
  );
  db.prepare(
    "INSERT INTO sku_journal(id,sku,version,at,op,body,reviewer) VALUES(?,?,?,?,?,?,?)",
  ).run(
    "11111111-1111-4111-8111-111111111111",
    "SKU1A",
    1,
    1,
    "save",
    '{"rows":[]}',
    "owner-access",
  );
  db.exec(readFileSync("migrations/0017.sql", "utf8"));
  assert.equal(db.prepare("SELECT count(*) n FROM sku_journal").get()!.n, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM suppliers").get()!.n, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM supplier_skus").get()!.n, 3);
  assert.equal(db.prepare("SELECT count(*) n FROM operators").get()!.n, 10);
  db.close();
});

test("1.9 • pipeline QA resolve os três produtos para compra manual C7, sem Gubo", async () => {
  const pipe = createPipeline(c7Catalog());
  for (const map of c7LaunchMaps) {
    const row = pipe.apply({
      key: "QA-C7-" + map.shopProductId.slice(-4),
      source: "qa-simulation",
      test: false,
      financial: "PAID",
      capturedCents: map.salePriceCents,
      cancelledAtSource: false,
      sku: map.sku,
      quantity: 2,
      country: "BR",
      postalPrefix: "01310",
    }).order!;
    assert.equal(row.stage, "simulation_ready");
    assert.equal(row.dispatchEligible, false);
    assert.equal(row.owner, "TITAN");
    const resolved = resolveOrderSupplier(map.sku);
    assert.equal(resolved.supplier, "C7 Drop");
    assert.equal(resolved.mode, "manual");
    assert.equal(resolved.url, map.supplierUrl);
    assert.equal(resolved.gubo, false);
    assert.equal(resolved.actor, "TITAN");
    assert.equal(resolved.owner, "TITAN");
    const buy = manualPurchaseInstruction(map.shopProductId, 2, shipping);
    assert.equal(buy.ok, true);
    if (buy.ok) {
      const itemNf = nfCents(map.costCents, map.nfBps);
      assert.equal(buy.instruction.url, map.supplierUrl);
      assert.equal(buy.instruction.quantity, 2);
      assert.equal(buy.instruction.shipping.postalCode, "01310100");
      assert.equal(buy.instruction.nfBps, 400);
      assert.equal(buy.instruction.nfCents, itemNf);
      assert.equal(
        buy.instruction.totalCents,
        (map.costCents + itemNf) * 2 + map.packCents,
      );
      assert.match(buy.instruction.nfInstruction, /nota fiscal/i);
      assert.equal(buy.instruction.actor, "TITAN");
      assert.equal(buy.instruction.owner, "TITAN");
      assert.ok(
        buy.instruction.steps.includes(
          "Solicitar nota fiscal de 4% no pedido C7",
        ),
      );
      assert.equal(buy.instruction.gubo, false);
      assert.equal(buy.instruction.production, false);
      assert.equal(buy.instruction.supplierWrite, false);
      const log = titanC7Log(buy.instruction);
      assert.equal(log.actor, "TITAN");
      assert.match(log.task, /Compra C7/);
    }
  }
  assert.equal(resolveC7Map("SKU-QA-1"), null);
  assert.equal(gates.production, false);
  assert.equal(manualPurchaseInstruction("SKU-QA-1", 1, shipping).ok, false);
  const board = titanC7Board(c7LaunchMaps);
  assert.equal(board.length, 3);
  assert.ok(board.every((t) => t.actor === "TITAN" && t.status === "Bloqueado"));
  const db = migrated();
  const buy = manualPurchaseInstruction(c7LaunchMaps[0].sku, 1, shipping);
  assert.equal(buy.ok, true);
  if (buy.ok) await recordTitanC7(d1(db) as unknown as D1Database, buy.instruction);
  assert.equal(
    db.prepare("SELECT actor FROM activity WHERE task LIKE 'Compra C7%'").get()!
      .actor,
    "TITAN",
  );
  db.close();
});

test("1.9 • APOLLO usa custo C7, embalagem R$1,50 e NF de 4% por padrão", () => {
  const expectedNf = [140, 144, 120];
  for (const [i, map] of c7LaunchMaps.entries()) {
    assert.equal(nfCents(map.costCents, map.nfBps), expectedNf[i]);
    assert.equal(nfCents(map.costCents, map.nfBps, false), 0);
    const priced = apolloFromC7(map, extras).result!;
    assert.equal(priced.acquisitionCents, map.costCents + expectedNf[i]);
    assert.equal(priced.packCents, 150);
    assert.equal(priced.salePriceCents, map.salePriceCents);
    assert.equal(priced.landedCents, map.costCents + expectedNf[i] + 150);
    assert.equal(priced.commercial, false);
  }
  const withoutNf = apolloFromC7(c7LaunchMaps[0], {
    ...extras,
    includeNf: false,
  }).result!;
  assert.equal(withoutNf.acquisitionCents, 3500);
});

test("1.10 • parser JSON falha macio com lixo, campos hostis e objeto incompleto", () => {
  for (const raw of [null, undefined, 1, "x", [], { price: "nope" }, { variants: {} }]) {
    const offer = parseC7Json(raw);
    assert.equal(offer.parseOk, false);
    assert.equal(offer.inStock, null);
  }
  const hostile = {
    get price() {
      throw Error("boom");
    },
  };
  assert.equal(parseC7Json(hostile).parseOk, false);
  assert.equal(parseC7Html(null).parseOk, false);
});

test("1.10 • HTML salvo das três páginas C7 é casca e o JSON público informa estoque e preço drop", () => {
  for (const map of c7LaunchMaps) {
    const slug = map.supplierUrl.split("/").pop()!;
    const html = parseC7Html(htmlBySlug[slug], map.supplierUrl);
    assert.equal(html.parseOk, false);
    assert.equal(html.reason, "HTML_SHELL");
    const offer = parseC7Json(payloadBySlug[slug], slug);
    assert.equal(offer.parseOk, true);
    assert.equal(offer.inStock, true);
    assert.equal(offer.dropshipPriceCents, map.costCents);
  }
});

test("1.10 • checker grava leitura, alerta estoque/custo/parse e não roda em produção", async () => {
  const db = migrated();
  const env = {
    DB: d1(db) as unknown as D1Database,
    AGENT_ENV: "qa",
    C7_CHECK_ENABLED: "true",
  };
  const send: typeof fetch = async (url) => {
    const href = String(url);
    const slug = href.split("/").pop()!;
    if (href.includes("/api/products/"))
      return Response.json(payloadBySlug[slug]);
    return new Response(htmlBySlug[slug], {
      headers: { "content-type": "text/html" },
    });
  };
  const ran = await runC7Checks(env, send, 1_700_000_000_000);
  assert.equal(ran.ran, true);
  assert.equal(ran.checks.length, 3);
  // A Linha Dyneema tem manageStock=false: leitura ok, com nota de estoque não controlado.
  assert.deepEqual(
    (ran.alerts ?? []).map((a) => a.code),
    ["C7_ESTOQUE_NAO_CONTROLADO"],
  );
  assert.equal(db.prepare("SELECT count(*) n FROM supplier_checks").get()!.n, 3);
  const dyneema = db
    .prepare(
      "SELECT c.detail, c.alert, c.parse_ok FROM supplier_checks c JOIN supplier_skus s ON s.id=c.map_id WHERE s.sku='LINHA-MULTIFILAMENTO-DYNEEMA'",
    )
    .get()!;
  assert.equal(dyneema.parse_ok, 1);
  assert.equal(dyneema.alert, "C7_ESTOQUE_NAO_CONTROLADO");
  assert.equal(dyneema.detail, "OK;ESTOQUE_NAO_CONTROLADO");

  const risen = alertsForOffer(c7LaunchMaps[0], {
    parseOk: true,
    source: "json",
    slug: "x",
    sku: c7LaunchMaps[0].sku,
    priceCents: 4000,
    dropshipPriceCents: 4000,
    inStock: true,
    stockUnits: 3,
    reason: "OK",
  });
  assert.equal(costRose(3500, 3500), false);
  assert.equal(costRose(3500, 3675), false);
  assert.equal(costRose(3500, 3676), true);
  assert.ok(risen.some((a) => a.code === "C7_CUSTO_SUBIU"));

  const oos = alertsForOffer(c7LaunchMaps[1], {
    parseOk: true,
    source: "json",
    slug: "x",
    sku: c7LaunchMaps[1].sku,
    priceCents: 4000,
    dropshipPriceCents: 4000,
    inStock: false,
    stockUnits: 0,
    reason: "OK",
  });
  assert.ok(oos.some((a) => a.code === "C7_SEM_ESTOQUE"));
  assert.ok(oos.some((a) => a.code === "C7_CUSTO_SUBIU"));

  const broken = await observeC7(c7LaunchMaps[2], async () => {
    throw Error("offline");
  });
  assert.equal(broken.parseOk, false);
  assert.ok(alertsForOffer(c7LaunchMaps[2], broken).some((a) => a.code === "C7_PARSE"));

  assert.equal(c7CheckAllowed({ AGENT_ENV: "production", C7_CHECK_ENABLED: "true" }), false);
  assert.equal(
    c7CheckAllowed({
      AGENT_ENV: "production",
      PROD_ACCESS_AUTH_ENABLED: "true",
      PROD_C7_CHECK_ENABLED: "true",
    }),
    true,
  );
  assert.equal(c7CheckAllowed({ AGENT_ENV: "qa", C7_CHECK_ENABLED: "false" }), false);
  const blocked = await runC7Checks(
    { DB: env.DB, AGENT_ENV: "production", C7_CHECK_ENABLED: "true" },
    send,
  );
  assert.equal(blocked.ran, false);

  db.exec(
    "UPDATE records SET value='{\"paused\":true,\"scheduled\":false,\"level\":1}' WHERE name='control'",
  );
  const snap = readSnapshot(db, Date.now());
  const report = dailyReport(snap);
  assert.equal(report.cron, false);
  assert.match(readFileSync("src/official.ts", "utf8"), /async scheduled/);
  assert.match(readFileSync("wrangler.official.toml", "utf8"), /crons = \[\]/);
  assert.match(readFileSync("wrangler.qa.toml", "utf8"), /C7_CHECK_ENABLED = "false"/);
  await worker.scheduled({ cron: "*/5 * * * *" } as ScheduledController, {
    AGENT_ENV: "production",
    C7_CHECK_ENABLED: "true",
  } as any);
  await worker.scheduled({ cron: "*/5 * * * *" } as ScheduledController, {
    AGENT_ENV: "qa",
  } as any);
  assert.equal(typeof official.fetch, "function");
  db.close();
});

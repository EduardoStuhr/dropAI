// Local disposable D1. No provider is reachable; all receipt inputs below are synthetic.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { alias, legacy, command, transport } from "./pod-fixture.ts";
import { consent, fixture } from "./shop-release-fixture.ts";
import { store } from "../src/operations/shop-snapshot.ts";
import {
  readOfficialShop,
  officialShopStatus,
} from "../src/operations/official-shop.ts";
import { manualGubo, podStatus } from "../src/operations/official-pod.ts";
import { slot } from "../src/operations/official-catalog.ts";
import { legacySlot, productionPin } from "../src/agents/tavily.ts";
import { officialReview } from "../src/agents/official-review.ts";
import { batchStatus } from "../src/agents/sourcing.ts";
import { collect } from "../src/agents/index-evidence.ts";
import { primaryStatus } from "../src/agents/primary.ts";
import {
  excluded,
  grantFor,
  minimumObservation,
} from "../src/agents/primary-policy.ts";
let escapes = 0;
globalThis.fetch = async () => {
  escapes++;
  throw Error("denied");
};
test.after(() => assert.equal(escapes, 0));
function setup(t: any) {
  const { db, env } = sandbox();
  const old = Date.now;
  let at = Date.parse("2026-12-31T23:58:00Z");
  Date.now = () => at;
  t.after(() => {
    Date.now = old;
    db.close();
  });
  const e: any = {
    DB: env.DB,
    AGENT_ENV: "production",
    PROD_ACCESS_AUTH_ENABLED: "true",
    PROD_DATABASE_PIN: productionPin,
    MAX_LEVEL: 2,
    PROD_TAVILY_ENABLED: "false",
    PROD_TAVILY_BATCH_ENABLED: "false",
    PROD_PRIMARY_READ_ENABLED: "false",
    PROD_SNAPSHOT_DOMAIN: store,
  };
  const put = db.prepare("INSERT INTO records VALUES(?,?)");
  put.run("release/official/v1", productionPin);
  put.run(
    legacySlot,
    JSON.stringify({
      version: 1,
      id: randomUUID(),
      phase: "INVALIDO",
      at,
      reserved: 1,
      request_id: randomUUID(),
      credits: 1,
    }),
  );
  put.run(slot, legacy());
  const add = (batch: string, rows: any[], override = {}) => {
    const id = randomUUID(),
      data = collect(rows, randomUUID());
    put.run(
      "production/research/tavily/v2/" + id,
      JSON.stringify({
        version: 2,
        id,
        batch,
        phase: "CONCLUIDO",
        at,
        month: new Date(at).toISOString().slice(0, 7),
        reason: !rows.length
          ? "EMPTY"
          : data.sources.length
            ? "OK"
            : "FILTERED",
        ...data,
        request_id: randomUUID(),
        reserved: 1,
        credits: 1,
        ...override,
      }),
    );
  };
  const shop = fixture(),
    g = transport();
  const catalog = () =>
    manualGubo({ ...e, ...g.vars }, command("renewCatalog", 0), true, g.send);
  const quote = () =>
    manualGubo({ ...e, ...g.vars }, command("quoteFreight", 1), true, g.send);
  const snapshot = () =>
    readOfficialShop({ ...e, ...shop.vars }, consent(), true, shop.send);
  const inputs = async () =>
    [
      await batchStatus(e),
      await podStatus(e, true),
      await officialShopStatus(e),
    ] as const;
  const review = async () => officialReview(...(await inputs())) as any;
  return {
    db,
    e,
    at,
    add,
    catalog,
    quote,
    snapshot,
    inputs,
    review,
    advance: (dt: number) => (at += dt),
    shop,
    g,
  };
}
const site = "https://exemplo-laboratorio.com.br";
const hit = (url: string, content: string, title = "") => ({
  url,
  content,
  title,
});
test("53 • índice, exclusão de software e editoriais, filtros atribuídos apenas aos contadores do recibo", async (t) => {
  const { add, e, review, advance, db } = setup(t);
  add("nacionais-utilidades", [
    hit("http://invalid.test", "texto"),
    hit(site, "CPF"),
    hit(site, "<div>"),
  ]);
  add("produtos-viagem", []);
  add("nacionais-casa", [
    hit(site, "API com catálogo", "ERP de integração"),
    hit(site + "/blog", "produto"),
    hit(site + "/produto/LAB-42", "SKU: LAB-42 | R$ 92,50"),
    hit(site + "/catalogo", "software fiscal"),
  ]);
  const logs = () =>
    JSON.stringify(db.prepare("SELECT * FROM records ORDER BY name").all());
  const before = logs(),
    r = await review(),
    index = await batchStatus(e);
  assert.equal(r.ATLAS.pages, 4);
  assert.equal(r.ATLAS.excluded, 3);
  assert.deepEqual(r.ATLAS.filtered[0].reasons, [
    { code: "URL", count: 1 },
    { code: "PRIVACY", count: 1 },
    { code: "CONTENT", count: 1 },
  ]);
  assert.equal(r.ATLAS.filtered.length, 1);
  assert.equal(r.ATLAS.next, "produtos-mesa");
  assert.deepEqual(
    index!.history[0].sources.map((x: any) => x.triage),
    [
      "NO_GO_SOFTWARE",
      "REFERENCIA_EDITORIAL",
      "REVISAR_CATALOGO",
      "NO_GO_SOFTWARE",
    ],
  );
  assert.equal(index!.history[0].sources[2].MERCURY.indexedPriceCents, 9250);
  assert.equal(r.cards.length, 0);
  assert.equal(r.ATLAS.demand, null);
  assert.equal(r.approved, false);
  assert.equal(logs(), before);
  advance(180000);
  const rollover = await batchStatus(e);
  assert.equal(rollover?.held, 0);
  assert.equal(
    rollover?.options.some((x) => x.id === "produtos-viagem"),
    false,
  );
  assert.equal((await review()).ATLAS.pages, 0);
});
test("53 • histórico de parceiro excluído mesmo com indicação de catálogo e mapa sintético", async (t) => {
  const { add, e } = setup(t);
  for (const label of ["afflux", "hoxus"]) {
    const host = "https://" + label + "-laboratorio.com.br";
    add(label === "afflux" ? "nacionais-casa" : "produtos-pod", [
      hit(host + "/catalogo", "catálogo oficial"),
    ]);
    assert.equal(
      grantFor(
        [
          {
            origin: host,
            path: "/catalogo",
            topics: ["nacionais-casa"],
            reviewed: new Date(Date.now() - 100).toISOString(),
            until: new Date(Date.now() + 1000).toISOString(),
            cost: 0,
            permission: "AUTOMATED_PUBLIC_READ",
            method: "GET",
            id: "lab-only",
            entity: "Lab",
            proof: host + "/termos",
          },
        ],
        host + "/catalogo",
        "nacionais-casa",
      ),
      null,
    );
  }
  for (const h of (await batchStatus(e))!.history)
    assert.equal(h.sources[0].triage, "NO_GO_SOFTWARE");
});
test("53 • recibos válidos pelo D1, alias explícito, saldo zero, capacidade e margem desconhecidas, sem nova execução", async (t) => {
  const { catalog, quote, snapshot, review, db, g, shop } = setup(t);
  assert.ok((await catalog()).ok);
  assert.ok((await quote()).ok);
  assert.ok((await snapshot()).ok);
  const saved = () => db.prepare("SELECT * FROM records").all(),
    before = saved();
  const r = await review(),
    card = r.cards[0];
  assert.equal(r.catalog.revision, 1);
  assert.equal(card.MERCURY.boundSku, alias);
  assert.equal(card.MERCURY.draft.units, 0);
  assert.equal(card.MERCURY.draft.revision, 1);
  assert.equal(card.TITAN.podAvailable, true);
  assert.equal(card.TITAN.capacity, null);
  assert.equal(card.TITAN.freight.revision, 2);
  assert.equal(card.TITAN.freight.cep, "01310-100");
  assert.equal(card.APOLLO.quotedFreightCents, 456);
  for (const key of [
    "acquisitionCents",
    "paidFreightCents",
    "feesCents",
    "dutiesCents",
    "returnsCents",
    "processingCents",
    "cacCents",
    "saleCents",
    "landedCents",
    "marginBps",
  ])
    assert.equal(card.APOLLO[key], null);
  assert.equal(r.IRIS.checkout, "BLOQUEADO");
  assert.equal(r.IRIS.returnPolicyApproved, false);
  assert.deepEqual(r.NEXUS, { shortlist: [], finalists: [] });
  assert.equal(card.NEXUS.blockers.includes("Demanda comprovada"), true);
  assert.equal(card.NEXUS.blockers.includes("Custo de frete"), false);
  assert.deepEqual(await review(), r);
  assert.deepEqual(saved(), before);
  assert.equal(shop.calls.length, 3);
  assert.equal(g.calls.length, 4);
  assert.doesNotMatch(
    JSON.stringify(r),
    /PRIVATE|cot_|gubo_live_|tvly-|gid:|con_LAB/,
  );
});
test("53 • sem transferência entre revisões, destinos, variantes ou janelas e sem aceitar alegações do cliente", async (t) => {
  const { catalog, quote, snapshot, inputs, review, advance } = setup(t);
  await catalog();
  await quote();
  await snapshot();
  const [s, c, h]: any = await inputs();
  for (const x of [
    { referenceAt: c.at - 1 },
    { sameCatalog: false },
    { sku: alias },
    { units: 2 },
    { cep: "00000-000" },
    { phase: "PENDENTE" },
    { revision: 1 },
    { result: { ...c.freight.result, expires: Date.now() } },
  ]) {
    const r: any = officialReview(
      s,
      {
        ...c,
        freight: { ...c.freight, ...x },
        APOLLO: { margin: 99 },
        NEXUS: { approved: true },
      },
      { ...h, observed: h.observed - 1 },
    );
    const v = r.cards[0];
    assert.equal(v.TITAN.freight, null);
    assert.equal(v.MERCURY.draft, null);
    assert.equal(v.APOLLO.marginBps, null);
    assert.equal(v.NEXUS.approved, false);
  }
  advance(300001);
  const r = await review();
  assert.equal(r.catalog, null);
  assert.deepEqual(r.cards, []);
  assert.deepEqual(r.NEXUS.finalists, []);
});
test("53 • conflito de recibos, leitor inativo e filtros inconsistentes retêm análise", async (t) => {
  const { add, review, db } = setup(t);
  db.exec("UPDATE operators SET enabled=0 WHERE name='APOLLO'");
  assert.equal((await review()).cards, undefined);
  db.exec("UPDATE operators SET enabled=1 WHERE name='APOLLO'");
  add("nacionais-pod", [], { reason: "FILTERED" });
  assert.equal((await review()).status, "REVISÃO INDISPONÍVEL");
});

test("58 • quatro páginas, três observações do operador, sem autorização ou alteração de recibos", async (t) => {
  const { add, e, db, review } = setup(t);
  const urls = [
    "https://argecobag.com.br/",
    "https://www.argecobag.com.br/ecobags-para-lojas",
    "https://lsconfex.com.br/ecobags-personalizadas.html",
    "https://bagpacks.com.br/ecobags",
  ];
  add(
    "produtos-pod",
    urls.map((url) => hit(url, "catálogo API envio direto")),
  );
  const snapshot = () =>
    db.prepare("SELECT * FROM records ORDER BY name").all();
  const original = snapshot();
  const s = await batchStatus(e);
  const rows = s!.history[0].sources;
  assert.deepEqual(
    rows.map((x: any) => x.evidence.url),
    urls,
  );
  assert.deepEqual(
    rows.map((x: any) => x.observation.units),
    [30, 30, 20, 100],
  );
  assert.deepEqual(
    rows.map((x: any) => x.observation.url),
    [
      "https://www.argecobag.com.br/",
      "https://www.argecobag.com.br/",
      "https://www.lsconfex.com.br/",
      "https://www.bagpacks.com.br/",
    ],
  );
  assert.equal(rows[2].observation.basis, "por modelo/cor");
  assert.match(rows[3].observation.basis, /FAQ/);
  for (const x of rows) {
    assert.equal(x.triage, "BLOQUEADO_LOTE_MINIMO");
    assert.ok(excluded(x.triage));
    assert.equal(x.observation.date, "2026-12-30");
    assert.match(x.observation.method, /operador/);
    assert.equal(x.observation.unitSupply, null);
    assert.equal(x.observation.directDispatch, null);
    assert.equal(x.NEXUS.status, "NO-GO");
    assert.equal(x.NEXUS.reason, x.triage);
    assert.equal(x.NEXUS.shortlisted, false);
    assert.equal(x.NEXUS.finalist, false);
    assert.equal(x.ATLAS.supplierConfirmed, false);
    assert.equal(x.SENTINEL.verdict, "sem_prova");
    assert.equal(x.APOLLO.margin, null);
  }
  const r = await review();
  assert.equal(r.ATLAS.excluded, 4);
  assert.deepEqual(r.NEXUS, { shortlist: [], finalists: [] });
  assert.equal(r.status, "NO-GO");
  assert.deepEqual(await primaryStatus(e, s), []);
  assert.deepEqual(snapshot(), original);
  db.exec("UPDATE operators SET enabled=0 WHERE name='TITAN'");
  assert.deepEqual((await batchStatus(e))!.history[0].sources, []);
});

test("58 • bloqueio de personalização não se estende a outros temas, produtos ou origens", () => {
  assert.equal(
    minimumObservation("produtos-casa", "https://www.argecobag.com.br/"),
    null,
  );
  for (const url of [
    "https://argecobag.com.br/produtos",
    "https://bagpacks.com.br/",
    "https://lsconfex.com.br/catalogo",
    "https://outra-argecobag.com.br/",
    "https://www.bagpacks.com.br.evil.com.br/ecobags",
    "http://www.bagpacks.com.br/ecobags",
    "https://www.argecobag.com.br/?private",
  ])
    assert.equal(minimumObservation("produtos-pod", url), null);
});

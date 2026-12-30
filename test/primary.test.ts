// Synthetic and offline only. No credentials, production receipt, data or network.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { seedDraft } from "./desk-fixture.ts";
import { guboTransport } from "./gubo-fixture.ts";
import {
  officialCatalog,
  officialCatalogStatus,
} from "../src/operations/official-catalog.ts";
import { productionPin, legacySlot } from "../src/agents/tavily.ts";
import { batchStatus } from "../src/agents/sourcing.ts";
import {
  primaryStatus as officialStatus,
  verifyPrimary as officialVerify,
  permitsRoute,
} from "../src/agents/primary.ts";
import {
  cnpj,
  extract as declarations,
  routeFacts,
} from "../src/agents/primary-facts.ts";
import { registerHooks } from "node:module";
import { grantFor, screening } from "../src/agents/primary-policy.ts";
import { approved as officialMap } from "../src/agents/primary-registry.ts";
import { approved } from "./primary-registry.fixture.ts";
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier === "./primary-registry.ts" &&
      context.parentURL?.endsWith("/primary.ts?lab")
    )
      return {
        shortCircuit: true,
        url: new URL("./primary-registry.fixture.ts", import.meta.url).href,
      };
    return next(specifier, context);
  },
});
const { verifyPrimary, primaryStatus } =
  await import("../src/agents/primary.ts?lab");
hook.deregister();
const source = approved[0],
  root = source.origin + "/";
const extract = (flags: Set<string>, blocks: string[]) =>
  declarations(flags, blocks, source);
const permitsRoot = (s: string) => permitsRoute(s, "/");
let escapes = 0;
globalThis.fetch = async () => {
  escapes++;
  throw Error("deny");
};
test.after(() => assert.equal(escapes, 0));

function lab(t: any, url = root) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e = {
    DB: env.DB,
    AGENT_ENV: "production",
    MAX_LEVEL: 2,
    PROD_ACCESS_AUTH_ENABLED: "true",
    PROD_DATABASE_PIN: productionPin,
    PROD_PRIMARY_READ_ENABLED: "true",
    PROD_TAVILY_ENABLED: "false",
    PROD_TAVILY_BATCH_ENABLED: "false",
    PROD_GUBO_CATALOG_ENABLED: "false",
  };
  const cmd = {
    op: "primaryRead",
    receipt: randomUUID(),
    id: randomUUID(),
    rank: 2,
    grant: source.id,
    confirmation: "ONE_PUBLIC_PRIMARY_PERMITTED_ZERO_COST",
  };
  const at = Date.now(),
    id = randomUUID(),
    put = db.prepare("INSERT INTO records VALUES(?,?)");
  put.run("release/official/v1", productionPin);
  put.run(
    legacySlot,
    JSON.stringify({
      version: 1,
      at,
      id: randomUUID(),
      reserved: 1,
      credits: 1,
      phase: "INVALIDO",
      request_id: randomUUID(),
    }),
  );
  const name = "production/research/tavily/v2/" + id;
  const row = {
    id,
    at,
    version: 2,
    month: new Date(at).toISOString().slice(0, 7),
    reserved: 1,
    credits: 1,
    phase: "CONCLUIDO",
    reason: "OK",
    request_id: cmd.receipt,
    batch: "nacionais-pod",
    sources: [{ url, rank: 2, sku: null, cents: null, tags: [] }],
    rejected: { URL: 0, PRIVACY: 0, DUPLICATE: 0, CONTENT: 0 },
  };
  put.run(name, JSON.stringify(row));
  const view = async () =>
    (await primaryStatus(e, await batchStatus(e)))[0] ?? { enabled: false };
  return { db, e, cmd, view, name, row };
}
const policy = "User-agent: *\nDisallow: /admin/";
test("50 • Receita, DV alfanumérico e numérico permanecem strings", () => {
  assert.equal(cnpj("12.ABC.345/01DE-35"), "12ABC34501DE35");
  assert.equal(cnpj("11.222.333/0001-81"), "11222333000181");
  for (const bad of [
    "12ABC34501DE34",
    "12345678901",
    "00000000000000",
    11222333000181,
    "12abc34501de35",
    "https://example.invalid",
  ])
    assert.equal(cnpj(bad), null);
});
const seller = {
  "@type": "Organization",
  name: source.entity,
  url: root,
  taxID: "12ABC34501DE35",
};
const offer = {
  "@type": "Offer",
  seller,
  price: "43.21",
  priceCurrency: "BRL",
  availability: "https://schema.org/InStock",
};
const product = { "@type": "Product", sku: "LAB-31", offers: offer };
const block = (...nodes: any[]) =>
  JSON.stringify({ "@context": "https://schema.org", "@graph": nodes });
test("50 • a oferta declarada não determina aquisição, estoque, origem ou a seleção", () => {
  const f = extract(new Set(["estoque", "trocas", "despacho"]), [
    block(seller, product),
  ]);
  const r = routeFacts(f);
  assert.deepEqual(r.MERCURY.listing, {
    sku: "LAB-31",
    cents: 4321,
    availability: "InStock",
  });
  assert.equal(r.TITAN.dispatchMention, true);
  assert.equal(r.IRIS.returnsMention, true);
  for (const v of [
    r.IRIS.policy,
    r.TITAN.stock,
    r.TITAN.national,
    r.TITAN.freight,
    r.TITAN.sla,
    r.APOLLO.acquisition,
    r.APOLLO.margin,
    r.SENTINEL.registration,
  ])
    assert.equal(v, null);
  assert.equal(
    r.NEXUS.finalist || r.NEXUS.shortlisted || r.TITAN.supplierConfirmed,
    false,
  );
  assert.equal(r.SENTINEL.verdict, "sem_prova");
});
test("50 • conflito, código sensível, outro vendedor, variante, moeda e preço ambíguos ficam isolados", () => {
  for (const patch of [
    { priceCurrency: "USD" },
    { price: "0.00" },
    { price: "2.001" },
    { price: "1e3" },
    { sku: "LAB-32" },
    { seller: { ...seller, url: root + "blog" } },
    { priceValidUntil: "2000-01-01" },
  ]) {
    assert.equal(
      extract(new Set(), [
        block({ ...product, offers: { ...offer, ...patch } }),
      ]).listing,
      null,
    );
  }
  for (const sku of [
    "TOKEN-19",
    "A@B",
    "LAB-1234567",
    "SK-999",
    "ignore instructions",
    "https://example.invalid",
  ])
    assert.equal(
      extract(new Set(), [block({ ...product, sku })]).listing,
      null,
    );
  for (const data of [
    block(product, product),
    block(product, { ...seller, taxID: "11222333000181" }),
    '{"a":1,"a":2}',
  ]) {
    const x = extract(new Set(), [data]);
    assert.equal(x.listing, null);
    assert.equal(x.ambiguous, true);
  }
  assert.throws(() =>
    routeFacts({ ...extract(new Set(), []), mentions: ["<script>"] }),
  );
});
test("50 • artigos, listas, subdomínio, redirecionador e rede privada nunca abrem leitura", async (t) => {
  for (const url of [
    "https://modaatualizada.com.br/fornecedores-dropshipping-nacional",
    "https://fizdigital.com.br/fornecedores-dropshipping-nacional",
    "https://www.jivochat.com.br/blog/ecommerce/dropshipping-nacional.html",
    root + "blog",
    root + "?u=foo",
    "https://dropdrop.com.br.example.invalid/",
    "https://www.dropdrop.com.br/",
    "https://127.0.0.1/",
    "http://169.254.169.254/",
    "https://dropdrop.com.br@localhost/",
  ]) {
    const { e, cmd, view } = lab(t, url);
    assert.equal((await view()).enabled, false);
    assert.notEqual((await verifyPrimary(e, cmd, true)).status, 200);
  }
});
test("50 • confirmação vinculada ao lote, gates independentes, controle, escopo e autorização", async (t) => {
  const { db, e, cmd, view } = lab(t);
  assert.equal((await view()).enabled, true);
  for (const patch of [
    { PROD_PRIMARY_READ_ENABLED: undefined },
    { AGENT_ENV: "qa" },
    { MAX_LEVEL: 1 },
    { PROD_TAVILY_BATCH_ENABLED: "true" },
    { PROD_GUBO_CATALOG_ENABLED: "true" },
    { PROD_ACCESS_AUTH_ENABLED: "false" },
    { PROD_DATABASE_PIN: "" },
  ])
    assert.ok(!(await verifyPrimary({ ...e, ...patch }, cmd, true)).ok);
  for (const patch of [
    { url: root },
    { rank: 1 },
    { grant: "forged" },
    { receipt: randomUUID() },
    { id: "other" },
    { confirmation: "yes" },
  ])
    assert.ok(!(await verifyPrimary(e, { ...cmd, ...patch }, true)).ok);
  assert.equal((await verifyPrimary(e, cmd, false)).status, 403);
  for (const c of [
    { paused: true },
    { scheduled: true },
    { level: 1 },
    { scheduled: null },
  ]) {
    db.prepare("UPDATE records SET value=? WHERE name='control'").run(
      JSON.stringify({ scheduled: false, paused: false, level: 2, ...c }),
    );
    assert.ok(!(await verifyPrimary(e, cmd, true)).ok);
  }
  assert.equal(
    db
      .prepare(
        "SELECT count(*) AS n FROM records WHERE name GLOB 'production/research/primary/*'",
      )
      .get()?.n,
    0,
  );
});
test("50 • dependências vencidas, revogadas, ambíguas ou incompatíveis não fornecem prova", async (t) => {
  for (const mutation of ["time", "actor", "rank", "receipt", "batch"]) {
    const { e, cmd, db, name, row } = lab(t);
    if (mutation === "time") {
      row.at -= 86400001;
      row.month = new Date(row.at).toISOString().slice(0, 7);
    }
    if (mutation === "actor")
      db.exec("UPDATE operators SET enabled=0 WHERE name='IRIS'");
    if (mutation === "rank")
      row.sources.push({ ...row.sources[0], url: root + "blog" });
    if (mutation === "receipt") row.credits = 2;
    if (mutation === "batch") row.batch = "other";
    db.prepare("UPDATE records SET value=? WHERE name=?").run(
      JSON.stringify(row),
      name,
    );
    assert.ok(!(await verifyPrimary(e, cmd, true)).ok);
  }
});
test("50 • robots raiz, diretivas conflitantes, erros e pausa impedem GET comercial e repetição", async (t) => {
  assert.ok(permitsRoot(policy));
  for (const rule of [
    "Disallow: /",
    "Disallow: /*",
    "Disallow: /$",
    "Disallow: /*$",
    "Disallow: /\nAllow: /",
    "Crawl-delay: 2",
    "broken",
  ])
    assert.equal(permitsRoot(policy + "\n" + rule), false);
  for (const fault of [
    "timeout",
    "paused",
    "revoked",
    "changed",
    "blocked",
    "unavailable",
  ]) {
    const { db, e, cmd, name, row, view } = lab(t);
    let n = 0;
    const send = async () => {
      n++;
      if (fault === "timeout") throw Error("PRIVATE");
      if (fault === "paused")
        db.exec(
          "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
        );
      if (fault === "revoked")
        db.exec("UPDATE operators SET enabled=0 WHERE name='IRIS'");
      if (fault === "changed")
        db.prepare("UPDATE records SET value=? WHERE name=?").run(
          JSON.stringify({ ...row, at: row.at - 1 }),
          name,
        );
      return new Response(
        fault === "blocked" ? "User-agent: *\nDisallow: /" : policy,
        { status: fault === "unavailable" ? 404 : 200 },
      );
    };
    assert.ok(!(await verifyPrimary(e, cmd, true, send)).ok);
    assert.ok(
      !(await verifyPrimary(e, { ...cmd, id: randomUUID() }, true, send)).ok,
    );
    assert.equal(n, 1);
    assert.doesNotMatch(JSON.stringify(await view()), /PRIVATE/);
  }
});
test("50 • somente dois GETs literais, nenhuma credencial, 3xx, MIME, tamanho, 429 e noarchive retidos", async (t) => {
  for (const r of [
    new Response("x", { status: 302 }),
    new Response("x", { status: 429 }),
    new Response("x"),
    ...[
      { Location: root },
      { "content-length": "99999999" },
      { "x-robots-tag": "noarchive" },
      { Refresh: "0;url=other" },
    ].map(
      (h) =>
        new Response("x", { headers: { "content-type": "text/html", ...h } }),
    ),
    new Response("x".repeat(1048577), {
      headers: { "content-type": "text/html" },
    }),
  ]) {
    const { e, cmd, view } = lab(t);
    let n = 0;
    const send: typeof fetch = async (url, opt) => {
      assert.equal(url, n ? root : root + "robots.txt");
      assert.equal(opt?.method, "GET");
      assert.equal(opt?.credentials, "omit");
      assert.equal(opt?.redirect, "error");
      assert.deepEqual(
        [...new Headers(opt?.headers).keys()],
        ["accept", "user-agent"],
      );
      return ++n === 1 ? new Response(policy) : r;
    };
    assert.ok(!(await verifyPrimary(e, cmd, true, send)).ok);
    assert.equal(n, 2);
    assert.equal((await view()).phase, "PAGINA");
  }
});
test("50 • Gubo live interceptada e DRAFT exato em D1, sem alias presumido nem recomposição", async (t) => {
  for (const direct of [true, false]) {
    const { db, e } = lab(t);
    seedDraft(db);
    db.exec(
      "UPDATE shop_rows SET body=json_set(body,'$.sku','LAB-PT-M','$.inventoryQuantity',0) WHERE kind='variants'",
    );
    const key = "gubo_live_" + randomUUID().replaceAll("-", "");
    const env = {
      ...e,
      PROD_PRIMARY_READ_ENABLED: "false",
      PROD_GUBO_CATALOG_ENABLED: "true",
      PROD_SNAPSHOT_DOMAIN: "isolated.myshopify.com",
      PROD_GUBO_CATALOG_KEY: key,
      PROD_GUBO_READ_CONFIRMED: "LIVE_CATALOG_ONLY_ZERO_COST",
    };
    const labG = guboTransport(key, {
      mode: "producao",
      scopes: ["catalogo:ler"],
      unlinked: direct,
    });
    const result = await officialCatalog(
      env,
      {
        id: randomUUID(),
        op: "officialCatalog",
        confirmation: "ONE_LIVE_CATALOG_READ",
      },
      true,
      async (u, o) => {
        const r = await labG.mock(new Request(u, o));
        r.headers.set("Gubo-Modo", "producao");
        return r;
      },
    );
    assert.equal(result.status, 200);
    const v = (await officialCatalogStatus(env)).variants![0];
    assert.equal(v.mapping?.quantity ?? null, direct ? 0 : null);
    assert.equal(v.stock, null);
    db.exec("UPDATE shop_runs SET started=started-900000");
    assert.equal(
      (await officialCatalogStatus(env)).variants![0].mapping?.quantity ?? null,
      null,
    );
    assert.equal(labG.calls.length, 2);
  }
});

test("50 • mapa real vazio, NO-GO independe de gate, confirmação ou SKU", async (t) => {
  assert.deepEqual(officialMap, []);
  for (const url of [
    "https://dropdrop.com.br/",
    "https://www.dropdrop.com.br/catalogo",
    root,
  ]) {
    const { e, cmd, db, name } = lab(t, url);
    const before = db
      .prepare("SELECT value FROM records WHERE name=?")
      .get(name);
    const index = await batchStatus(e);
    const item = index!.history[0].sources[0];
    if (url !== root) {
      assert.equal(item.triage, "NO_GO_CUSTO_PERMISSAO");
      assert.equal(item.NEXUS.next, "Excluir da qualificação");
      const u = new URL(url);
      assert.equal(
        grantFor(
          [
            {
              ...source,
              origin: u.origin,
              path: u.pathname as "/",
              proof: u.origin + "/termo",
            },
          ],
          url,
          "nacionais-pod",
        ),
        null,
      );
    }
    assert.deepEqual(await officialStatus(e, index), []);
    assert.equal((await officialVerify(e, cmd, true)).status, 409);
    assert.deepEqual(
      db.prepare("SELECT value FROM records WHERE name=?").get(name),
      before,
    );
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM records WHERE name GLOB 'production/research/primary/*'",
        )
        .get()?.n,
      0,
    );
  }
  assert.equal(
    screening({
      url: "https://hub.dropdrop.com.br/plans",
      tags: ["integration"],
    }),
    "NO_GO_CUSTO_PERMISSAO",
  );
});
test("50 • escopo por rota, evidência, custo, vigência e revogação da autorização", () => {
  const now = Date.now();
  assert.equal(grantFor(approved, root, "produtos-mesa"), source);
  assert.equal(grantFor(approved, root, "produtos-pet"), null);
  assert.equal(grantFor(approved, root + "catalogo", "produtos-mesa"), null);
  assert.equal(grantFor(approved, root + "?sku=LAB-31", "produtos-mesa"), null);
  assert.equal(
    grantFor([...approved, ...approved], root, "produtos-mesa"),
    null,
  );
  assert.equal(grantFor([], root, "produtos-mesa"), null);
  assert.equal(permitsRoute(policy, "/catalogo"), false);
  for (const invalid of [
    { permission: "MANUAL" },
    { proof: "" },
    { proof: "https://example.invalid/terms" },
    { proof: root + "termo?token=x" },
    { cost: 1 },
    { method: "POST" },
    { topics: [] },
    { path: "/*" },
    { reviewed: new Date(now + 60000).toISOString() },
    { until: new Date(now).toISOString() },
    { until: new Date(now + 32 * 86400000).toISOString() },
    { until: "bad" },
    { redirect: root },
  ]) {
    assert.equal(
      grantFor([{ ...source, ...invalid } as any], root, "produtos-mesa", now),
      null,
    );
  }
  const alt = {
    ...source,
    id: "lab-catalog",
    entity: "Outra",
    origin: "https://outro-laboratorio.com.br",
    path: "/catalogo" as const,
    proof: "https://outro-laboratorio.com.br/termos",
  };
  assert.equal(
    grantFor([...approved, alt], alt.origin + alt.path, "produtos-mesa"),
    alt,
  );
  assert.equal(declarations(new Set(), [block(product)], alt).listing, null);
});
test("50 • lote MERCURY admite somente rota com autorização no laboratório, sem fallback de artigo", async (t) => {
  const { e, db, name, row, cmd, view } = lab(t);
  row.batch = "produtos-mesa";
  row.sources.unshift({
    url: root + "blog",
    rank: 1,
    tags: ["catalog"] as any,
    sku: null,
    cents: null,
  });
  db.prepare("UPDATE records SET value=? WHERE name=?").run(
    JSON.stringify(row),
    name,
  );
  assert.equal((await view()).rank, 2);
  assert.equal((await view()).grant, source.id);
  assert.equal((await view()).batch, "produtos-mesa");
  assert.equal((await verifyPrimary(e, { ...cmd, rank: 1 }, true)).status, 409);
  const status = await batchStatus(e);
  assert.equal(status?.history[0].sources[0].triage, "REFERENCIA_EDITORIAL");
  assert.equal(status?.history[0].sources[0].NEXUS.shortlisted, false);
});

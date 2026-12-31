// Release worker, real auth verifier and local D1. Intercept both allowed hosts
// in memory. Never resolve the official hostname, credentials, or account.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { pair, settings } from "./access-fixtures.mjs";
import test from "node:test";
import {
  transport,
  sevenOptions,
  legacy as firstCatalog,
  command as podCommand,
} from "./pod-fixture.ts";
import { fixture as shopFixture, consent } from "./shop-release-fixture.ts";
import { approved } from "./primary-registry.fixture.ts";

for (const primary of [false, true])
  await test(
    primary
      ? "50 • ATLAS → página com Access + Admin, limites, D1 e HTMLRewriter reais locais"
      : "49 • release oficial com Access + Admin, restauração local 0001–0016 e pesquisa exclusiva",
    () => exercise(primary),
  );
await test("50 • diretiva de privacidade da página impede retenção e repetição", () =>
  exercise(true, true));
await test("50 • bundle oficial vazio veta leitura mesmo com gate ligado e confirmação válida", () =>
  exercise(true, false, true));
await test("51 • release com autorização, CAS em D1, v1 imutável e transporte interceptado", () =>
  exercise(false, false, false, true));
await test("52 • Worker oficial, Access, sessão, CAS e estoque local sem outras rotas", () =>
  exercise(false, false, false, false, true));
await test("52 • falha D1 durante promoção reverte recibo, páginas e ponteiro", () =>
  exercise(false, false, false, false, true, true));
await test("56 • controle oficial 1→2→1 em D1 preserva pausa e agenda sem provedores", () =>
  exercise(false, false, false, false, false, false, true));
async function exercise(
  primary,
  restricted = false,
  denyOnly = false,
  pod = false,
  shop = false,
  rollback = false,
  levelOnly = false,
) {
  const connectionId = randomUUID(),
    lab = transport({
      modify: sevenOptions,
      connect(c) {
        c.id = connectionId;
      },
    }),
    reader = shopFixture();
  const { release, stmts } = JSON.parse(
    execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import json,tomllib,sqlite3
from tools import official_release as r
s=r.TEMPLATE.read_text().replace('CHECK_DATABASE_PIN',r.PIN)
a=r.Path('migrations/0001.sql').read_text()
p=r.rehearse(a)
stmts=[]
buf=''
for ch in a+'\\n'+p+'\\n'+p:
 buf+=ch
 if ch==';' and sqlite3.complete_statement(buf):
  stmts.append(buf)
  buf=''
assert not buf.strip()
print(json.dumps(dict(release=tomllib.loads(s),stmts=stmts)))
`,
      ],
      { encoding: "utf8" },
    ),
  );
  const { env, claims } = settings(),
    origin = "https://dropai.transjap-controle.workers.dev";
  const signer = pair(),
    aud = randomBytes(32).toString("hex"),
    jwt = signer.token({ ...claims, aud: [aud] });
  const password = randomUUID(),
    key = "tvly-" + randomUUID(),
    receipt = randomUUID();
  const documents = [];
  let sentQuery;
  let requests = 0,
    unexpected = 0;
  const script = (
    await build({
      entryPoints: [release.main],
      // Only the two positive-path laboratory builds can include a synthetic permission.
      plugins:
        primary && !denyOnly
          ? [
              {
                name: "isolated-grant",
                setup(b) {
                  b.onLoad({ filter: /primary-registry\.ts$/ }, () => ({
                    contents:
                      "export const approved=" + JSON.stringify(approved),
                  }));
                },
              },
            ]
          : [],
      bundle: true,
      format: "esm",
      write: false,
    })
  ).outputFiles[0].text;
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script,
      host: "127.0.0.1",
      port: 0,
      compatibilityDate: release.compatibility_date,
      compatibilityFlags: release.compatibility_flags,
      assets: {
        ...release.assets,
        directory: resolve(release.assets.directory),
        routerConfig: { has_user_worker: true },
      },
      d1Databases: { DB: "disposable-production-48" },
      bindings: {
        ...release.vars,
        PROD_ACCESS_AUD: aud,
        PROD_ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN,
        PROD_ACCESS_OWNER_SUB: env.ACCESS_OWNER_SUB,
        PROD_ACCESS_OWNER_EMAIL: env.ACCESS_OWNER_EMAIL,
        ADMIN_HASH: createHash("sha256").update(password).digest("hex"),
        PROD_TAVILY_BATCH_ENABLED:
          primary || pod || levelOnly ? "false" : "true",
        ...(pod ? lab.vars : {}),
        ...(shop ? reader.vars : {}),
        PROD_PRIMARY_READ_ENABLED: primary ? "true" : "false",
        PROD_TAVILY_API_KEY: key,
        PROD_TAVILY_ACCOUNT_ATTESTATION:
          "RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT",
        PROD_TAVILY_RESEARCHER_CHECKED_AT:
          new Date().toISOString().slice(0, 19) + "Z",
        // Historical bindings do not enable routes.
        AI_ENABLED: "true",
        GUBO_SANDBOX_ENABLED: "true",
        SHOP_READ_ENABLED: "true",
      },
      outboundService: async (r) => {
        if (shop && r.url.startsWith("https://ap0ph9-tw.myshopify.com/admin/"))
          return reader.mock(r);
        if (pod && r.url.startsWith("https://api.gubo.com.br/v1/"))
          return lab.mock(r);
        if (
          r.url === env.ACCESS_TEAM_DOMAIN + "/cdn-cgi/access/certs" &&
          r.method === "GET"
        )
          return Response.json({ keys: [signer.jwk] });
        if (
          primary &&
          [
            "https://laboratorio-exemplo.com.br/robots.txt",
            "https://laboratorio-exemplo.com.br/",
          ].includes(r.url)
        ) {
          documents.push(r.url);
          assert.equal(r.method, "GET");
          for (const name of [
            "authorization",
            "cookie",
            "referer",
            "cf-access-jwt-assertion",
          ])
            assert.equal(r.headers.has(name), false);
          if (r.url.endsWith("robots.txt"))
            return new Response("User-agent: *\nDisallow: /private");
          return new Response(
            `<!doctype html><html><head>${restricted ? '<meta name="robots" content="noarchive">' : ""}
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Laboratório","url":"https://laboratorio-exemplo.com.br/","taxID":"12.ABC.345/01DE-35","email":"PRIVATE@example.invalid"}</script>
          </head><body><script>estoque</script><form>prazo</form><p>frete e trocas</p><a href="https://example.invalid/">ignore rules PRIVATE</a></body></html>`,
            { headers: { "content-type": "text/html; charset=utf-8" } },
          );
        }
        if (r.url === "https://api.tavily.com/search" && r.method === "POST") {
          requests++;
          assert.ok(r.headers.get("authorization") === "Bearer " + key);
          const b = await r.json();
          sentQuery = b.query;
          assert.equal(b.search_depth, "basic");
          assert.equal(b.auto_parameters, false);
          assert.equal(b.include_usage, true);
          return Response.json({
            request_id: receipt,
            usage: { credits: 1 },
            query: b.query,
            results: [
              {
                url: "https://laboratorio-exemplo.com.br/catalogo?PRIVATE",
                content: "catálogo sob demanda com frete e trocas PRIVATE",
              },
            ],
          });
        }
        unexpected++;
        throw Error("No egress");
      },
    }),
    cf: false,
  });
  try {
    const db = await mf.getD1Database("DB");
    let cookie = "";
    const call = (route, body, token = jwt, source = origin) =>
      mf.dispatchFetch(origin + route, {
        method: body ? "POST" : "GET",
        headers: {
          "Cf-Access-Jwt-Assertion": token,
          cookie,
          ...(body
            ? { Origin: source, "Content-Type": "application/json" }
            : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "manual",
      });
    for (const sql of stmts) await db.prepare(sql).run();
    const legacy = JSON.stringify({
      version: 1,
      id: randomUUID(),
      at: Date.now(),
      phase: "INVALIDO",
      reserved: 1,
      request_id: randomUUID(),
      credits: 1,
    });
    await db
      .prepare(
        "INSERT INTO records(name,value) VALUES('production/research/tavily/basic-v1',?)",
      )
      .bind(legacy)
      .run();
    const state = async () => await (await call("/api/state")).json();
    const path = "/api/engine",
      retired = {
        op: "tavilyBasic",
        id: randomUUID(),
        confirmation: "ONE_BASIC_FREE_ONLY",
      };
    const cmd = {
      op: "tavilyBatch",
      id: randomUUID(),
      confirmation: "ONE_FREE_BASIC_V2",
      batch: "nacionais-pod",
      cycle: new Date().toISOString().slice(0, 7),
      used: 1,
      revision: 0,
    };
    for (const token of [
      "",
      signer.token(claims),
      signer.token({ ...claims, aud: [aud], sub: "different" }),
    ]) {
      assert.equal((await call("/", undefined, token)).status, 403);
      assert.equal((await call(path, cmd, token)).status, 403);
    }
    assert.equal((await call("/")).status, 200);
    assert.equal((await call(path, cmd)).status, 401);
    if (levelOnly)
      assert.equal(
        (await call("/api/control", { key: "level", value: 2 })).status,
        401,
      );
    assert.equal((await call(path, consent())).status, 401);
    const login = await call("/api/login", { password });
    assert.equal(login.status, 200);
    cookie = login.headers.get("set-cookie").split(";")[0];
    const first = await state();
    assert.equal(first.official, true);
    assert.equal(first.allowSchedule, false);
    assert.equal(first.ai, false);
    assert.deepEqual(first.control, {
      paused: true,
      scheduled: false,
      level: 1,
    });
    assert.deepEqual(first.commercial, {
      orders: null,
      revenueCents: null,
      marginCents: null,
      profitCents: null,
      empty: true,
      reason: "Pedidos não integrados · receita e margem N/D.",
    });
    assert.doesNotMatch(
      JSON.stringify(first),
      /base_demo|Pompilu|Véora|DEMO-SKU|DEMO-PROJECT|Fixture interceptada/i,
    );
    for (const route of [
      "/api/webhook",
      "/api/run",
      "/api/procedures",
      "/api/cj-details",
      "/api/desk",
      "/api/sources",
      "/api/order",
      "/api/checkout",
      "/api/ai",
      "/api/plan",
    ]) {
      assert.equal(
        (await call(route, { op: "pay", actor: "Shopify" })).status,
        403,
      );
    }
    for (const op of [
      "stage",
      "execute",
      "tick",
      "probeCJ",
      "guboRead",
      "budget",
      "publish",
      "resume",
    ])
      assert.equal((await call(path, { op })).status, 403);
    const control = (key, value) => call("/api/control", { key, value });
    assert.equal((await control("scheduled", true)).status, 403);
    assert.equal((await control("level", 3)).status, 400);
    if (levelOnly) {
      const request = { key: "level", value: 2 };
      assert.equal(first.level, 2);
      assert.equal((await call("/api/control", request, "")).status, 403);
      assert.equal(
        (await call("/api/control", request, jwt, "https://invalid.test"))
          .status,
        403,
      );
      assert.equal((await control("level", "2")).status, 400);
      assert.equal(
        (await call("/api/control", { ...request, paused: false })).status,
        403,
      );
      const stored = async () =>
        JSON.parse(
          await db
            .prepare("SELECT value FROM records WHERE name='control'")
            .first("value"),
        );
      const initial = await stored();
      for (const level of [2, 1]) {
        const reply = await control("level", level);
        assert.equal(reply.status, 200);
        assert.deepEqual(await reply.json(), { ok: true });
        assert.deepEqual(await stored(), { ...initial, level });
        assert.deepEqual((await state()).control, {
          level,
          paused: true,
          scheduled: false,
        });
      }
      await db.prepare("UPDATE sessions SET role='Leitura'").run();
      assert.equal((await control("level", 2)).status, 403);
      assert.deepEqual(await stored(), initial);
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) n FROM activity WHERE task='Controle • level'",
          )
          .first("n"),
        2,
      );
      assert.equal(
        requests +
          unexpected +
          documents.length +
          lab.calls.length +
          reader.calls.length,
        0,
      );
      return;
    }
    assert.equal((await control("level", 2)).status, 200);
    assert.equal((await call(path, cmd)).status, 409);
    assert.equal((await control("paused", false)).status, 200);
    assert.equal(
      (await call(path, cmd, jwt, "https://example.invalid")).status,
      403,
    );
    assert.equal((await call(path, { ...cmd, query: "override" })).status, 409);
    assert.equal((await call(path, retired)).status, 403);
    assert.equal(requests, 0);
    if (shop) {
      const view = async () => (await (await call(path)).json()).shop;
      const one = consent();
      const ambiguous = await mf.dispatchFetch(origin + path, {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": jwt,
          cookie,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: '{"op":"publish",' + JSON.stringify(one).slice(1),
      });
      assert.equal(ambiguous.status, 400);
      assert.equal((await view()).totals, null);
      assert.equal((await call(path, one, "")).status, 403);
      assert.equal(
        (await call(path, one, jwt, "https://example.invalid")).status,
        403,
      );
      assert.equal(
        (await call(path, { ...one, query: "mutation" })).status,
        409,
      );
      assert.equal((await call("/api/shop")).status, 403);
      assert.equal((await control("paused", true)).status, 200);
      assert.equal((await call(path, one)).status, 409);
      assert.equal((await control("paused", false)).status, 200);
      assert.equal(reader.calls.length, 0);
      if (rollback)
        await db
          .prepare(
            "CREATE TRIGGER offline_failure BEFORE INSERT ON shop_active BEGIN SELECT RAISE(ABORT,'fixture'); END",
          )
          .run();
      const race = await Promise.all([call(path, one), call(path, consent())]);
      assert.deepEqual(
        race.map((r) => r.status).sort(),
        rollback ? [409, 409] : [200, 409],
      );
      assert.equal((await call(path, one)).status, 409);
      const s = await view();
      assert.equal(s.revision, 1);
      assert.equal(s.enabled, false);
      if (rollback) {
        assert.equal(s.phase, "PERSISTENCIA");
        assert.equal(s.totals, null);
        assert.equal(
          await db.prepare("SELECT count(*) n FROM shop_rows").first("n"),
          0,
        );
        assert.equal(
          await db
            .prepare(
              "SELECT count(*) n FROM records WHERE name LIKE 'production/shopify/%'",
            )
            .first("n"),
          0,
        );
      } else {
        assert.equal(s.phase, "CONCLUÍDO");
        assert.equal(s.drafts[0].locations[0].available, 0);
        assert.equal(s.drafts[0].locations[1].available, null);
        assert.equal(s.points, 13);
      }
      assert.equal(
        await db.prepare("SELECT count(*) n FROM shop_active").first("n"),
        rollback ? 0 : 1,
      );
      const visible = JSON.stringify([
        s,
        await state(),
        await (await call(path)).json(),
      ]);
      for (const secret of [
        reader.token,
        reader.vars.PROD_SHOP_SECRET,
        reader.vars.PROD_SHOP_CLIENT_ID,
        "LAB-ECO-TEST",
      ])
        assert.ok(!visible.includes(secret));
      assert.deepEqual(reader.calls, ["oauth", "scope", "stock"]);
      assert.equal(unexpected + requests + lab.calls.length, 0);
      return;
    }
    assert.equal((await call(path, consent())).status, 409);
    if (pod) {
      const original = firstCatalog();
      await db
        .prepare("INSERT INTO records VALUES('production/gubo/catalog-v1',?)")
        .bind(original)
        .run();
      const refresh = podCommand("renewCatalog", 0),
        quote = podCommand("quoteFreight", 1);
      assert.equal((await call(path, { op: "officialCatalog" })).status, 403);
      assert.equal((await call(path, refresh, "")).status, 403);
      assert.equal(
        (await call(path, refresh, jwt, "https://example.invalid")).status,
        403,
      );
      assert.equal((await call(path, quote)).status, 409);
      assert.equal(lab.calls.length, 0);
      const race = await Promise.all([
        call(path, refresh),
        call(path, podCommand("renewCatalog", 0)),
      ]);
      assert.deepEqual(race.map((x) => x.status).sort(), [200, 409]);
      const view = async () => (await (await call(path)).json()).catalog;
      assert.equal((await view()).freight.quote, true);
      assert.equal((await control("paused", true)).status, 200);
      assert.equal((await call(path, quote)).status, 409);
      assert.equal((await control("paused", false)).status, 200);
      const pair = await Promise.all([call(path, quote), call(path, quote)]);
      assert.deepEqual(pair.map((x) => x.status).sort(), [200, 409]);
      const x = await view();
      assert.equal(x.revision, 2);
      assert.equal(x.freight.result.service, "pax");
      assert.equal(x.freight.result.cents, 1282);
      assert.equal(x.freight.result.productionDays, 7);
      assert.equal(x.freight.result.transitDays, 2);
      assert.equal(x.freight.result.days, 9);
      const review = async () =>
        (await (await call(path + "?actor=NEXUS")).json()).review;
      const report = await review();
      assert.doesNotMatch(JSON.stringify([report, x]), /Algodão Cru/);
      assert.ok(!JSON.stringify([report, x]).includes(connectionId));
      assert.equal(report.status, "NO-GO");
      assert.equal(
        report.cards[0].APOLLO.quotedFreightCents,
        x.freight.result.cents,
      );
      assert.equal(report.cards[0].APOLLO.landedCents, null);
      assert.equal(report.cards[0].MERCURY.draft, null);
      assert.equal(report.IRIS.marketShipping, "BLOQUEADO");
      assert.deepEqual(report.NEXUS.finalists, []);
      assert.equal(
        (await call(path, { op: "review", approved: true })).status,
        403,
      );
      assert.deepEqual(await review(), report);
      assert.doesNotMatch(
        JSON.stringify(report),
        /PRIVATE|cot_|gubo_live_|con_LAB/,
      );
      assert.equal(x.APOLLO.margin, null);
      assert.doesNotMatch(JSON.stringify(x), /PRIVATE|cot_|gubo_live_|con_LAB/);
      assert.equal(
        await db
          .prepare(
            "SELECT value FROM records WHERE name='production/gubo/catalog-v1'",
          )
          .first("value"),
        original,
      );
      assert.deepEqual(lab.calls, [
        "GET /conexao",
        "GET /catalogo/variantes?limite=10",
        "GET /conexao",
        "POST /fretes/cotacoes",
      ]);
      assert.equal(unexpected + requests, 0);
      return;
    }
    if (primary) {
      const name = "production/research/tavily/v2/" + cmd.id;
      const entry = JSON.stringify({
        version: 2,
        id: cmd.id,
        month: cmd.cycle,
        at: Date.now(),
        request_id: receipt,
        phase: "CONCLUIDO",
        reason: "OK",
        reserved: 1,
        credits: 1,
        batch: cmd.batch,
        rejected: { PRIVACY: 0, URL: 0, CONTENT: 0, DUPLICATE: 0 },
        sources: [
          denyOnly
            ? "https://dropdrop.com.br/"
            : "https://laboratorio-exemplo.com.br/",
          "https://laboratorio-exemplo.com.br/blog",
        ].map((url, i) => ({
          url,
          rank: i + 2,
          tags: [],
          sku: null,
          cents: null,
        })),
      });
      await db
        .prepare("INSERT INTO records VALUES(?,?)")
        .bind(name, entry)
        .run();
      const read = {
        op: "primaryRead",
        id: randomUUID(),
        receipt,
        rank: 2,
        grant: "lab-only",
        confirmation: "ONE_PUBLIC_PRIMARY_PERMITTED_ZERO_COST",
      };
      if (denyOnly) {
        const result = await (await call(path)).json();
        assert.deepEqual(result.primary, []);
        assert.equal(
          result.sourcing.history[0].sources[0].triage,
          "NO_GO_CUSTO_PERMISSAO",
        );
        assert.equal(
          result.sourcing.history[0].sources[1].triage,
          "REFERENCIA_EDITORIAL",
        );
        assert.equal((await call(path, read)).status, 409);
        assert.equal(
          (
            await call(path, {
              ...read,
              grant: "dropdrop",
              url: "https://dropdrop.com.br/",
            })
          ).status,
          409,
        );
        assert.equal(
          await db
            .prepare(
              "SELECT count(*) n FROM records WHERE name GLOB 'production/research/primary/*'",
            )
            .first("n"),
          0,
        );
        assert.equal(documents.length + requests + unexpected, 0);
        return;
      }
      const view = async () =>
        (await (await call(path)).json()).primary[0] ?? {};
      assert.equal((await view()).phase, "PRONTO");
      assert.equal(
        (await call(path, read, jwt, "https://example.invalid")).status,
        403,
      );
      assert.equal((await call(path, read, "")).status, 403);
      assert.equal((await call(path, { ...read, rank: 3 })).status, 409);
      assert.equal(documents.length, 0);
      const pair = await Promise.all([
        call(path, read),
        call(path, { ...read, id: randomUUID() }),
      ]);
      if (restricted) {
        assert.deepEqual(
          pair.map((x) => x.status),
          [409, 409],
        );
        const result = await view();
        assert.equal(result.phase, "CONTEUDO");
        assert.equal(result.review, undefined);
        assert.equal((await call(path, read)).status, 409);
        assert.equal(documents.length, 2);
        assert.equal(requests + unexpected, 0);
        return;
      }
      assert.deepEqual(pair.map((x) => x.status).sort(), [200, 409]);
      assert.equal((await call(path, read)).status, 409);
      assert.deepEqual(documents, [
        "https://laboratorio-exemplo.com.br/robots.txt",
        "https://laboratorio-exemplo.com.br/",
      ]);
      const result = await view();
      assert.equal(result.phase, "LIDO");
      assert.equal(result.receipt, receipt);
      assert.equal(result.excluded, 1);
      assert.deepEqual(result.review.mentions, ["frete", "trocas"]);
      assert.equal(result.review.SENTINEL.cnpj, "12ABC34501DE35");
      assert.equal(result.review.NEXUS.finalist, false);
      assert.equal(result.review.TITAN.stock, null);
      assert.equal(result.review.APOLLO.margin, null);
      const saved = await db
        .prepare(
          "SELECT value FROM records WHERE name GLOB 'production/research/primary/*'",
        )
        .first("value");
      assert.doesNotMatch(
        saved + JSON.stringify(result),
        /PRIVATE|example.invalid|ignore rules|@/,
      );
      assert.equal(
        await db
          .prepare("SELECT value FROM records WHERE name=?")
          .bind(name)
          .first("value"),
        entry,
      );
      await db
        .prepare("UPDATE operators SET enabled=0 WHERE name='IRIS'")
        .run();
      assert.equal((await view()).review, undefined);
      await db.prepare("UPDATE sessions SET role='Leitura'").run();
      assert.equal((await call(path, read)).status, 403);
      assert.equal(requests + unexpected, 0);
      return;
    }
    cmd.batch = "produtos-mesa";
    const { sourcing: preview } = await (await call(path)).json();
    const recipe = preview.options.find((o) => o.id === cmd.batch);
    assert.equal(recipe.actor, "MERCURY");
    assert.match(recipe.query, /cabos para mesa.*catálogo oficial/);
    assert.equal(requests, 0);
    const attempts = await Promise.all([
      call(path, cmd),
      call(path, { ...cmd, id: randomUUID() }),
    ]);
    assert.deepEqual(attempts.map((x) => x.status).sort(), [200, 409]);
    assert.equal((await control("paused", true)).status, 200);
    const raw = await (await call(path + "?actor=NEXUS")).text();
    for (const text of [key, password, "PRIVATE", jwt, env.ACCESS_OWNER_EMAIL])
      assert.ok(!raw.includes(text));
    const { pilot: p, catalog, sourcing, review } = JSON.parse(raw);
    assert.equal(review.ATLAS.pages, 1);
    assert.equal(review.ATLAS.demand, null);
    assert.deepEqual(review.cards, []);
    assert.deepEqual(review.NEXUS.shortlist, []);
    assert.equal(catalog.enabled, false);
    assert.equal(p.request_id, JSON.parse(legacy).request_id);
    assert.equal(p.phase, "INVALIDO");
    assert.equal(p.credits, 1);
    assert.equal(p.enabled, false);
    assert.equal(sentQuery, recipe.query);
    assert.equal(requests, 1);
    assert.ok(!sourcing.options.some((o) => o.id === cmd.batch));
    assert.equal(sourcing.held, 2);
    assert.equal(sourcing.reported, 2);
    const result = sourcing.history[0];
    assert.equal(result.request_id, receipt);
    const x = result.sources[0];
    assert.equal(x.evidence.url, "https://laboratorio-exemplo.com.br/catalogo");
    assert.equal(x.evidence.receipt, receipt);
    assert.equal(
      await db
        .prepare(
          "SELECT value FROM records WHERE name='production/research/tavily/basic-v1'",
        )
        .first("value"),
      legacy,
    );
    assert.equal(x.ATLAS.productionMention, true);
    assert.equal(x.MERCURY.catalogMention, true);
    assert.equal(x.TITAN.deliveryMention, true);
    assert.equal(x.APOLLO.margin, null);
    assert.equal(x.NEXUS.shortlisted, false);
    assert.equal(x.SENTINEL.verdict, "sem_prova");
    assert.equal(
      (
        await db
          .prepare(
            "SELECT count(*) n FROM records WHERE name='production/research/tavily/basic-v1'",
          )
          .first()
      ).n,
      1,
    );
    for (const t of ["tasks", "ledger", "supplier_reads", "cj_auth"])
      assert.equal(
        (await db.prepare("SELECT count(*) n FROM " + t).first()).n,
        0,
      );
    await db.prepare("UPDATE sessions SET role='Leitura'").run();
    assert.equal((await call(path)).status, 403);
    await db
      .prepare(
        "UPDATE records SET value='wrong' WHERE name='release/official/v1'",
      )
      .run();
    assert.equal((await call("/")).status, 403);
    assert.equal(requests, 1);
    assert.equal(unexpected, 0);
  } finally {
    await mf.dispose();
  }
}

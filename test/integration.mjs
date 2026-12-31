import {desk} from "../src/desk/registry.ts";
import {save as skuSave} from "./desk-fixture.ts";
import {operations} from "../src/operations/api.ts";
import {editorial} from "../src/editorial/api.ts";
import {atelier} from "../src/atelier/api.ts";
import {validationAPI} from "../src/validation/api.ts";
import {sourceAPI} from "../src/sources/api.ts";
import { ownerCJ } from "../src/cj-auth.ts";
import { settings } from "./access-fixtures.mjs";
import { activationHTTP, responseFixture } from "./activation.mjs";
import { simulateHTTP } from "./sim-http.mjs";
// All data, tokens, webhook signatures and API responses are synthetic.
// A fresh local workerd + D1 directory is destroyed in finally, including on failures.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { exercise } from "./http.mjs";
import {
  study,
  scopes,
  page,
  product,
  variant,
  location,
  level,
  grants,
  shop,
} from "./fixtures.ts";
import { batchShop, shopStatus, shopRows } from "../src/shop-store.ts";
import test from "node:test";
import assert from "node:assert/strict";
const hash = (x) => createHash("sha256").update(x).digest("hex");
const folder = mkdtempSync(join(tmpdir(), "dropai-ci-"));
mkdirSync(join(folder, "private"), { mode: 0o700 });
const [pass, reader, hook] = [randomUUID(), randomUUID(), randomUUID()];
const migrations = JSON.parse(
  execFileSync(
    "python3",
    [
      "-c",
      `
import sqlite3,pathlib,json
out=[]
for f in sorted(pathlib.Path('migrations').glob('*.sql')):
 buf=''
 for c in f.read_text():
  buf+=c
  if c==';' and sqlite3.complete_statement(buf):
   out.append(buf);buf=''
 assert not buf.strip()
print(json.dumps(out))
`,
    ],
    { encoding: "utf8" },
  ),
);
let outbound = 0;
const temporary = crypto.randomUUID(),
  clientId = crypto.randomUUID();
// Intercept in the test bundle as well as denying egress at the runtime boundary.
const prelude = `
let requests=0
const syntheticFetch=async (url,opts)=>{
 if(new URL(url).hostname==="api.openai.com"){requests++;return (${responseFixture.toString()})(url,opts)}
 if(url==="https://developers.cjdropshipping.com/api2.0/v1/product/variant/query?variantSku=CJGJ1734054-Gray"){
 requests++
 return Response.json({code:200,result:true,data:[{variantSku:'CJGJ1734054-Gray',vid:'test_private_id',variantSellPrice:'3.14',variantWeight:30}]})
 }
 if(new URL(url).hostname!=="example.myshopify.com") throw Error("Network disabled")
 requests++
 if(url.endsWith('/admin/oauth/access_token'))return Response.json({access_token:${JSON.stringify(temporary)},expires_in:86399})
 const mockGraph=(x)=>Response.json(x,{headers:{'x-shopify-api-version':'2026-10'}})
 const {query}=JSON.parse(opts.body)
 if(query.includes('currentAppInstallation'))return mockGraph(${JSON.stringify(scopes(grants.slice(0, 2)))})
 if(query.includes('query Catalog'))return mockGraph(${JSON.stringify(page([product(1)]))})
 if(query.includes('query Variants'))return mockGraph(${JSON.stringify(page([variant(1, true)], null, "productVariants"))})
 throw Error("Unexpected query")
}`;
const script = (
  await build({
    stdin: {
      contents: `
 import worker from "./src/worker.ts"
 import {lab} from "./test/laboratory.ts"
 export default {...worker,scheduled(event,env){return worker.scheduled(event,{...env,lab,testTransport:()=>true})},async fetch(req,env,ctx){
 // Synthetic certificate metadata exists ONLY in this test wrapper.
 env={...env,lab,testTransport:()=>true}
 const fixture=req.headers.get('x-fixture-cert')
 if(fixture)Object.defineProperty(req,'cf',{value:{tlsClientAuth:{certPresented:'1',certVerified:'SUCCESS',certRevoked:fixture==='revoked'?'1':'0',certFingerprintSHA256:fixture==='wrong'?'0'.repeat(64):env.REVIEW_OWNER_SHA256}}})
 if(fixture==='enabled')env={...env,AI_ASSISTED_ENABLED:'true',CJ_ACCESS_TOKEN:${JSON.stringify(randomUUID())},CJ_ROTATED:'true',CJ_READ_ENABLED:'true',CJ_DAILY_POINTS:'10',CJ_REQUEST_POINTS:'10',CJ_TOKEN_EXPIRES_AT:new Date(Date.now()+3600000).toISOString(),AI_ROTATED:'true',AI_ENABLED:'true',AI_SPEND_CONFIRMED:'true',OPENAI_API_KEY:${JSON.stringify(randomUUID())},MAX_LEVEL:2,AI_RUN_USD:'0.5',AI_WEB_USD:'0',AI_TASK_USD:'0.1',AI_MODEL_USD:'0.5',AI_DAILY_BUDGET:'0.5',AI_MONTHLY_BUDGET:'0.5',AI_MAX_CALLS_PER_DAY:'100'}
 const res=await worker.fetch(req,env,ctx)
 const out=new Response(res.body,res)
 out.headers.set('x-test-requests',String(requests))
 return out
 }}`,
      resolveDir: process.cwd(),
    },
    define: { fetch: "syntheticFetch" },
    banner: { js: prelude },
    bundle: true,
    format: "esm",
    write: false,
  })
).outputFiles[0].text;
const config = {
  ...convertV4MiniflareOptions({
    modules: true,
    script,
    host: "127.0.0.1",
    port: 0,
    compatibilityDate: "2026-07-01",
    d1Databases: { DB: "synthetic" },
    bindings: {
      REVIEW_OWNER_SHA256: hash(randomUUID()),
      ADMIN_HASH: hash(pass),
      VIEWER_HASH: hash(reader),
      SHOP_DOMAIN: "example.myshopify.com",
      SHOP_SECRET: hook,
      SHOP_CLIENT_ID: clientId,
      SHOP_READ_ENABLED: "true",
      AGENT_ENV: "fixture",
      SHOP_ROTATED: "true",
      SHOP_SCOPE_CONFIRMED: "true",
    },
    outboundService: async () => {
      outbound++;
      throw Error("No external network");
    },
  }),
  cf: false,
  resourcePersistencePath: join(folder, ".wrangler/state/v3"),
};
let mf = new Miniflare(config);
try {
  let DB = await mf.getD1Database("DB");
  for (const sql of migrations) await DB.prepare(sql).run();
  for (const [key, list] of Object.entries(study))
    await DB.prepare("INSERT INTO records VALUES(?,?)")
      .bind("study/" + key + "/0000", JSON.stringify(list))
      .run();
  let worker = await mf.getWorker();
  async function local(url, options) {
    const u = new URL(url);
    if (u.pathname === "/__scheduled") {
      const r = await worker.scheduled({
        cron: u.searchParams.get("cron"),
        scheduledTime: Date.now(),
      });
      assert.equal(r.outcome, "ok");
      return new Response();
    }
    return worker.fetch(url, options);
  }
  await test("HTTP, perfis, webhooks, emergência, sete tarefas e dois gatilhos sintéticos", async () => {
    await exercise(local, pass, reader, hook);
    assert.equal(outbound, 0);
  });
  const env = (name) => ({
    ...shop(),
    SHOP_DOMAIN: name + ".myshopify.com",
    DB,
  });
  function fake(replies, check = () => {}) {
    const history = [];
    async function send(url, opts) {
      const { query, variables } = JSON.parse(opts.body);
      assert.ok(!/mutation|orders|customer|address/i.test(query));
      if (query.includes("currentAppInstallation"))
        return Response.json(scopes());
      history.push([query.split("(")[0], variables]);
      await check(history.length);
      const entry = replies.shift();
      if (!entry) throw Error("Fixture esgotada");
      return entry instanceof Response ? entry : Response.json({...entry, extensions:{cost:{actualQueryCost:1}}});
    }
    return { send, history };
  }
  const sequence = () => [
    page([product(1)]),
    page([variant(1, true)], null, "productVariants"),
    page([location], null, "locations"),
    page([level], null, "levels"),
  ];
  async function complete(e, run, send, start = 0) {
    for (let i = start; i < 40; i++) {
      const r = await batchShop(e, run, i, send);
      if (r.complete) return;
    }
    assert.fail("Não concluiu");
  }
  await test("D1 • catálogo, variante, estoque, local e publicação atômica", async () => {
    const e = env("a"),
      run = randomUUID(),
      f = fake(sequence());
    await complete(e, run, f.send);
    const s = await shopStatus(e);
    assert.ok(s.at);
    assert.equal(s.run, run);
    const get = async (kind) => (await shopRows(e, kind, run)).items[0];
    assert.equal((await get("variants")).sku, "TEST-1");
    assert.equal((await get("products")).vendor, "Varejista de teste");
    assert.deepEqual(await get("locations"), location);
    const item = await get("levels");
    assert.equal(item.available, 4);
    assert.equal(item.committed, 1);
    assert.equal(item.variant, "V1");
    assert.equal(item.location, "L1");
    assert.equal(await shopStatus(env("empty")), null);
    assert.equal(
      (await shopRows(env("empty"), "products", run)).items.length,
      0,
    );
    assert.equal((await batchShop(e, run, 0, f.send)).replayed, true);
    assert.equal(f.history.length, 4);
  });
  await test("D1 • 301 produtos e 301 variantes com cursores independentes e sem locais", async () => {
    const e = env("bulk"),
      run = randomUUID(),
      batches = [];
    for (const [k, make] of [
      ["products", product],
      ["productVariants", variant],
    ])
      for (let i = 0; i < 7; i++)
        batches.push(
          page(
            Array.from({ length: i === 6 ? 1 : 50 }, (_, j) =>
              make(i * 50 + j, false),
            ),
            i === 6 ? null : "c" + i,
            k,
          ),
        );
    const f = fake(batches);
    await complete(e, run, (url, o) =>
      JSON.parse(o.body).query.includes("currentAppInstallation")
        ? Response.json(scopes(grants.slice(0, 2)))
        : f.send(url, o),
    );
    assert.equal(f.history.length, 14);
    assert.equal(f.history[7][1].after, null);
    assert.equal(f.history[6][1].after, "c5");
    assert.equal((await shopStatus(e)).policy.locations, false);
    for (const k of ["products", "variants"]) {
      const rows = [];
      for (let i = 0; i <= 300; i += 50)
        rows.push(...(await shopRows(e, k, run, i)).items);
      assert.equal(new Set(rows.map((x) => x.id)).size, 301);
    }
  });
  await test("D1 • 301 vínculos com estoque rastreado e dois locais", async () => {
    const e = env("large"),
      run = randomUUID(),
      batches = [];
    for (const [k, make] of [
      ["products", product],
      ["productVariants", variant],
      [
        "levels",
        (i) => ({
          ...level,
          id: "Q" + i,
          item: { id: "I" + i, tracked: true },
        }),
      ],
    ]) {
      if (k === "levels")
        batches.push(
          page([location, { ...location, id: "L2" }], null, "locations"),
        );
      for (let i = 0; i < 7; i++)
        batches.push(
          page(
            Array.from({ length: i === 6 ? 1 : 50 }, (_, j) =>
              make(i * 50 + j, true),
            ),
            i === 6 ? null : "c" + i,
            k,
          ),
        );
    }
    batches.push(page([], null, "levels", "L2"));
    const f = fake(batches);
    await complete(e, run, f.send);
    assert.equal(f.history.length, 23);
    assert.equal(f.history.at(-1)[1].place, "L2");
    assert.equal(f.history.at(-1)[1].after, null);
    const final = (await shopRows(e, "levels", run, 300)).items;
    assert.equal(final.length, 1);
    assert.equal(final[0].variant, "V300");
    assert.equal(final[0].location, "L1");
  });
  await test("D1 • falha 429, checkpoint, retomada e troca de ponteiro", async () => {
    const e = env("a"),
      old = (await shopStatus(e)).run,
      run = randomUUID();
    const f = fake([
      page([product(2)], "next"),
      new Response(null, { status: 429, headers: { "Retry-After": "60" } }),
      page([product(1)]),
      page([variant(1, true), variant(2)], null, "productVariants"),
      ...sequence().slice(2),
    ]);
    await batchShop(e, run, 0, f.send);
    await assert.rejects(batchShop(e, run, 1, f.send), /limite/);
    assert.equal((await shopStatus(e)).run, old);
    assert.equal((await shopRows(e, "products", run)).items.length, 0);
    await assert.rejects(batchShop(e, run, 1, f.send), /Aguarde/);
    assert.equal(f.history.length, 2);
    // Advance only the disposable test checkpoint.
    await DB.prepare("UPDATE shop_runs SET resume=0 WHERE run=?")
      .bind(run)
      .run();
    await complete(e, run, f.send, 1);
    assert.equal(f.history[2][1].after, "next");
    assert.equal((await shopStatus(e)).run, run);
    assert.equal((await shopRows(e, "products", old)).items.length, 0);
  });
  await test("D1 • mudança de escopos, relações incompletas e duplicidade não promovem dados", async () => {
    const e = env("a"),
      old = (await shopStatus(e)).run;
    for (const replies of [
      [page([product(1)], "A"), page([product(1)])],
      [
        page([product(1)], "A"),
        page([product(2)], "B"),
        page([product(3)], "A"),
      ],
      [page([product(2)]), ...sequence().slice(1)],
      [
        ...sequence().slice(0, 3),
        page([{ ...level, item: { id: "I2", tracked: true } }], null, "levels"),
      ],
    ]) {
      const run = randomUUID();
      await assert.rejects(
        complete(e, run, fake(replies).send),
        /paginação|incompleto/,
      );
      assert.equal((await shopStatus(e)).run, old);
      assert.equal((await shopStatus(e)).last.state, "failed");
    }
    const run = randomUUID();
    await batchShop(e, run, 0, fake(sequence()).send);
    await assert.rejects(
      batchShop(e, run, 1, async () =>
        Response.json(scopes(grants.slice(0, 2))),
      ),
      /escopos/,
    );
    assert.equal((await shopStatus(e)).run, old);
  });
  await test("D1 • concorrência, replay, pausa durante a resposta e expiração do lease", async () => {
    const e = env("concurrency"),
      run = randomUUID(),
      f = fake(sequence());
    const results = await Promise.allSettled([
      batchShop(e, run, 0, f.send),
      batchShop(e, run, 0, f.send),
    ]);
    assert.ok(results.some((r) => r.status === "fulfilled"));
    assert.equal(f.history.length, 1);
    assert.ok((await batchShop(e, run, 0, f.send)).replayed);
    await assert.rejects(batchShop(e, randomUUID(), 0, f.send), /Aguarde/);
    // D1 binds JS numbers as REAL. Exercise a genuine pause, not malformed storage.
    const pause = async (paused) =>
      DB.prepare(
        "UPDATE records SET value=json_set(value,'$.paused',json(?)) WHERE name='control'",
      )
        .bind(JSON.stringify(paused))
        .run();
    const mid = fake(sequence().slice(1), () => pause(true));
    await assert.rejects(batchShop(e, run, 1, mid.send), /interrompida/);
    assert.equal((await shopStatus(e)).last.pages, 1);
    await assert.rejects(batchShop(e, run, 1, f.send), /Aguarde/);
    await pause(false);
    await DB.prepare("UPDATE shop_runs SET owner='fixture',lease=1 WHERE run=?")
      .bind(run)
      .run();
    await complete(e, run, f.send, 1);
    assert.equal((await shopStatus(e)).run, run);
  });
  await test("D1 • sem escopos mínimos não há leitura comercial ou exposição de token", async () => {
    const e = env("blocked");
    await assert.rejects(
      batchShop(e, randomUUID(), 0, async () =>
        Response.json(scopes(["read_products"])),
      ),
      /escopos/,
    );
    const status = await shopStatus(e);
    assert.ok(!JSON.stringify(status).includes(e.SHOP_TOKEN));
    assert.equal(status.last.policy.allowed, false);
    assert.equal(status.run, undefined);
    assert.equal(outbound, 0);
  });
  await test("Worker • nenhum dado legado de pedidos, segredo ou página parcial na API", async () => {
    const host = "http://127.0.0.1:8788";
    const post = (path, data, cookie = "") =>
      local(host + "/api/" + path, {
        method: "POST",
        headers: {
          cookie,
          Origin: host,
          "Content-Type": "application/json",
          ...(data?.actor === "Shopify" ? { "x-fixture-cert": "valid" } : {}),
        },
        body: JSON.stringify(data),
      });
    const login = async (password) =>
      (await post("login", { password })).headers
        .get("set-cookie")
        .split(";")[0];
    const admin = await login(pass),
      viewer = await login(reader),
      run = randomUUID();
    const get = async (path) => {
      const res = await local(host + "/api/" + path, {
        headers: { cookie: viewer },
      });
      const body = await res.text();
      for (const sentinel of [
        hook,
        temporary,
        clientId,
        pass,
        reader,
        "TEST-LEGACY",
      ])
        assert.ok(!body.includes(sentinel));
      return [res.status, JSON.parse(body)];
    };
    await DB.prepare("INSERT INTO records VALUES('shop',?)")
      .bind(JSON.stringify({ orders: [{ id: "TEST-LEGACY" }] }))
      .run();
    assert.equal((await get("state"))[1].shop, null);
    const batch = (page, cookie) =>
      post("run", { actor: "Shopify", run, page }, cookie);
    assert.equal((await get("state"))[1].events, 1);
    const denied = await batch(0, viewer);
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get("x-test-requests"), "0");
    const pause = (paused) =>
      post("control", { key: "paused", value: paused }, admin);
    assert.equal((await pause(true)).status, 200);
    const stopped = await batch(0, admin);
    assert.equal(stopped.status, 409);
    assert.equal(stopped.headers.get("x-test-requests"), "0");
    assert.equal((await pause(false)).status, 200);
    for (let i = 0; i < 3; i++) {
      const response = await batch(i, admin);
      assert.equal(response.status, 200);
      assert.equal(
        Number(response.headers.get("x-test-requests")),
        [3, 6, 8][i],
      );
      if (i === 0)
        await DB.prepare(
          "INSERT INTO events(id,topic) VALUES('example.myshopify.com|late','products/update')",
        ).run();
      if (i < 2)
        assert.equal((await get("shop?kind=products&run=" + run))[0],409);
    }
    assert.equal(
      (await get("shop?kind=products&run=" + run))[1].items[0].id,
      "P1",
    );
    assert.equal((await get("shop?kind=orders&run=" + run))[0], 400);
    const state = (await get("state"))[1];
    assert.equal(state.shop.policy.locations, false);
    assert.equal(state.shop.run, run);
    assert.equal(state.events, 1);
    assert.equal(
      (
        await DB.prepare(
          "SELECT synced FROM events WHERE id='example.myshopify.com|late'",
        ).first()
      ).synced,
      0,
    );
    assert.equal(outbound, 0);
  });
  await test("006A • análises locais, identidade vinculada, isolamento, concorrência e revisão", async (t) => {
    const host = "http://127.0.0.1:8788";
    const post = (path, body, cookie = "", cert = "", Origin = host) =>
      local(host + "/api/" + path, {
        method: "POST",
        headers: {
          cookie,
          Origin,
          "Content-Type": "application/json",
          "x-fixture-cert": cert,
        },
        body: JSON.stringify(body),
      });
    const login = async (password) =>
      (await post("login", { password })).headers
        .get("set-cookie")
        .split(";")[0];
    const a = await login(pass),
      v = await login(reader);
    const body = {
      op: "analyze",
      request: randomUUID(),
      product: "mala",
      revision: "006A.1",
    };
    const run = "review-" + body.request;
    const count = (sql) =>
      DB.prepare("SELECT count(*) n FROM " + sql).first("n");
    const untouched = () =>
      Promise.all(
        ["ledger", "shop_runs", "shop_rows", "approvals", "events"].map(count),
      );
    const before = await untouched();
    const get = async () =>
      (await local(host + "/api/review", { headers: { cookie: a } })).json();
    assert.equal((await local(host + "/api/review")).status, 401);
    assert.equal((await get()).authorized, false);
    assert.equal((await post("review", body, v)).status, 403);
    assert.equal(
      (await post("review", body, a, "", "https://example.invalid")).status,
      403,
    );
    await post("control", { key: "paused", value: true }, a);
    assert.equal((await post("review", body, a)).status, 409);
    await post("control", { key: "paused", value: false }, a);
    await DB.prepare("UPDATE operators SET enabled=0 WHERE name='TITAN'").run();
    assert.equal((await post("review", body, a)).status, 409);
    await DB.prepare("UPDATE operators SET enabled=1 WHERE name='TITAN'").run();
    const responses = await Promise.all([
      post("review", body, a),
      post("review", body, a),
    ]);
    assert.deepEqual(
      responses.map((r) => r.status),
      [200, 200],
    );
    assert.equal(
      (await post("review", { ...body, product: "cabos" }, a)).status,
      409,
    );
    const entries = (
      await DB.prepare("SELECT * FROM tasks WHERE run=? ORDER BY rowid")
        .bind(run)
        .all()
    ).results;
    assert.deepEqual(
      entries.map((t) => t.actor),
      ["ATLAS", "MERCURY", "TITAN", "APOLLO", "SENTINEL", "NEXUS"],
    );
    for (const [i, t] of entries.entries()) {
      assert.equal(t.mode, "Local");
      assert.equal(t.state, "Concluída");
      assert.equal(JSON.parse(t.result).provenance.upstream.length, i);
      assert.equal(JSON.parse(t.parents).length, i);
    }
    assert.equal(
      await DB.prepare("SELECT count(*) n FROM memory WHERE source LIKE ?")
        .bind(run + "-%")
        .first("n"),
      6,
    );
    const req = {
      ...body,
      op: "decide",
      request: randomUUID(),
      expected: 0,
      reason: "Custos pendentes",
      decision: "Pedir evidências",
    };
    const send = (x) => post("review", x, a, "valid");
    for (const cert of ["", "wrong", "revoked"])
      assert.equal(
        (await post("review", { ...req, authorized: true }, a, cert)).status,
        403,
      );
    assert.equal((await post("review", req, v, "valid")).status, 403);
    assert.equal((await send({ ...req, revision: "antiga" })).status, 400);
    assert.equal((await send({ ...req, reason: "" })).status, 400);
    assert.equal(
      (
        await send({
          ...req,
          decision: "Aprovar",
          eligible: true,
          score: 100,
          inputs: {},
          blockers: [],
        })
      ).status,
      409,
    );
    assert.equal((await get()).history.length, 0);
    const two = [req, { ...req, request: randomUUID() }];
    const result = await Promise.all(two.map(send));
    assert.deepEqual(result.map((r) => r.status).sort(), [200, 409]);
    const winner = two[result.findIndex((r) => r.ok)];
    assert.equal((await (await send(winner)).json()).replayed, true);
    assert.equal((await send({ ...winner, decision: "Rejeitar" })).status, 409);
    const final = {
      ...req,
      expected: 1,
      request: randomUUID(),
      decision: "Rejeitar",
    };
    assert.equal((await send(final)).status, 200);
    assert.equal(
      (await send({ ...final, request: randomUUID(), expected: 2 })).status,
      409,
    );
    const log = await get();
    assert.equal(log.history.length, 2);
    assert.equal(log.history[0].reviewer, "Titular 01");
    assert.equal(log.history[0].decision, "Rejeitar");
    assert.equal(JSON.parse(log.history[0].snapshot).finance.result, null);
    await t.test(
      "007A • titular, origem, versão, concorrência e isolamento do design",
      async () => {
        const path = "design?concept=A";
        const getDesign = async (cert = "", concept = "A") =>
          (
            await local(host + "/api/design?concept=" + concept, {
              headers: { cookie: a, "x-fixture-cert": cert },
            })
          ).json();
        const tables = () =>
          Promise.all(
            [
              "product_decisions",
              "tasks",
              "memory",
              "shop_active",
              "shop_pages",
              "ledger",
              "approvals",
              "events",
            ].map(count),
          );
        const totals = await tables();
        const action = {
          request: randomUUID(),
          revision: "007A.1",
          topic: "Identidade",
          expected: 0,
          decision: "Solicitar alteração",
          reason: "Hierarquia visual",
          comment: "Rever contraste",
        };
        const write = (data) => post(path, data, a, "valid");
        assert.equal((await local(host + "/api/" + path)).status, 401);
        assert.equal((await post(path, action, v, "valid")).status, 403);
        assert.equal(
          (await post(path, action, a, "valid", "https://example.invalid"))
            .status,
          403,
        );
        assert.equal(
          (
            await local(host + "/api/" + path, {
              method: "POST",
              headers: { cookie: a, Origin: host, "x-fixture-cert": "valid" },
              body: "{}",
            })
          ).status,
          403,
        );
        assert.equal(
          (await post("design?concept=X", action, a, "valid")).status,
          400,
        );
        for (const cert of ["", "wrong", "revoked"]) {
          assert.equal((await getDesign(cert)).authorized, false);
          assert.equal((await post(path, action, a, cert)).status, 403);
        }
        assert.equal((await getDesign("valid")).authorized, true);
        for (const invalid of [
          { authorized: true },
          { op: "publish" },
          { topic: "Produto" },
          { comment: "Texto livre" },
          { revision: "antiga" },
          { reason: "" },
          { decision: "Aprovar" },
          { expected: -1 },
          { request: "fora do formato" },
        ])
          assert.equal((await write({ ...action, ...invalid })).status, 400);
        await post("control", { key: "paused", value: true }, a);
        assert.equal((await write(action)).status, 409);
        await post("control", { key: "paused", value: false }, a);
        assert.equal((await getDesign()).history.length, 0);
        const pair = [action, { ...action, request: randomUUID() }];
        const results = await Promise.all(pair.map(write));
        assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
        const saved = pair[results.findIndex((x) => x.ok)];
        assert.equal((await (await write(saved)).json()).replayed, true);
        assert.equal(
          (await write({ ...saved, reason: "Legibilidade" })).status,
          409,
        );
        const yes = {
          ...action,
          request: randomUUID(),
          decision: "Aprovar design",
          comment: "Manter esta versão",
          expected: 1,
        };
        assert.equal((await write(yes)).status, 200);
        assert.equal(
          (await write({ ...yes, request: randomUUID(), expected: 2 })).status,
          409,
        );
        assert.equal(
          (
            await write({
              ...action,
              request: randomUUID(),
              topic: "Ajuda",
              decision: "Rejeitar design",
            })
          ).status,
          200,
        );
        const { history } = await getDesign();
        assert.equal(history.length, 3);
        assert.equal(history[0].decision, "Rejeitar design");
        assert.equal(history[1].seq, 2);
        assert.ok(
          history.every(
            (x) =>
              x.reviewer === "Titular 01" &&
              x.at > 0 &&
              x.revision === action.revision,
          ),
        );
        assert.equal((await getDesign("valid", "B")).history.length, 0);
        assert.equal(await count("activity WHERE task LIKE 'Design • A%'"), 3);
        assert.deepEqual(totals, await tables());
      },
    );
    await t.test(
      "008A • equipe local, isolamento, pausa e revisão concorrente",
      async () => {
        const campaign = "M8-A-01",
          revision = "008A.1",
          path = "marketing?campaign=" + campaign;
        const totals = () =>
          Promise.all(
            [
              "ledger",
              "design_reviews",
              "product_decisions",
              "shop_active",
              "shop_pages",
              "events",
              "approvals",
            ].map(count),
          );
        const start = await totals();
        const read = async (cert = "valid") =>
          (
            await local(host + "/api/" + path, {
              headers: { cookie: a, "x-fixture-cert": cert },
            })
          ).json();
        const write = (data) => post(path, data, a, "valid");
        const plan = { op: "analyze", revision };
        const choice = {
          op: "decide",
          revision,
          expected: 0,
          request: randomUUID(),
          decision: "Solicitar alteração",
          reason: "Legibilidade",
          comment: "Rever contraste",
        };
        assert.equal((await local(host + "/api/" + path)).status, 401);
        assert.equal((await post(path, plan, v)).status, 403);
        assert.equal((await post(path, choice, v, "valid")).status, 403);
        assert.equal(
          (await post(path, plan, a, "", "https://example.invalid")).status,
          403,
        );
        assert.equal(
          (await post("marketing?campaign=inválida", plan, a)).status,
          400,
        );
        assert.equal((await write(choice)).status, 409);
        assert.equal((await write({ ...plan, op: "publish" })).status, 400);
        await post("control", { key: "paused", value: true }, a);
        assert.equal((await write(plan)).status, 409);
        await post("control", { key: "paused", value: false }, a);
        await DB.prepare(
          "UPDATE operators SET enabled=0 WHERE name='PIXEL'",
        ).run();
        assert.equal((await write(plan)).status, 409);
        await DB.prepare(
          "UPDATE operators SET enabled=1 WHERE name='PIXEL'",
        ).run();
        const pair = await Promise.all([write(plan), write(plan)]);
        const output = await Promise.all(pair.map((x) => x.json()));
        assert.equal(output.filter((x) => x.replayed).length, 1);
        const run = output[0].run;
        assert.equal(run, "marketing-008A.1-M8-A-01");
        const jobs = (
          await DB.prepare("SELECT * FROM tasks WHERE run=? ORDER BY rowid")
            .bind(run)
            .all()
        ).results;
        assert.equal(jobs.length, 7);
        for (const [i, t] of jobs.entries()) {
          assert.equal(t.mode, "Local");
          assert.equal(t.state, "Concluída");
          assert.equal(JSON.parse(t.result).provenance.revision, revision);
          assert.equal(JSON.parse(t.parents).length, i);
        }
        assert.equal(
          await count("memory WHERE source LIKE 'marketing-008A.1-M8-A-01-%'"),
          7,
        );
        assert.equal((await read()).analyzed, true);
        for (const cert of ["", "wrong", "revoked"]) {
          assert.equal((await read(cert)).authorized, false);
          assert.equal((await post(path, choice, a, cert)).status, 403);
        }
        for (const invalid of [
          { expected: -1 },
          { revision: "008A.0" },
          { comment: "texto livre" },
          { decision: "Publicar" },
          { canPublish: true },
          { budget: 1 },
          { reviewer: "admin" },
          { reason: "" },
        ])
          assert.equal((await write({ ...choice, ...invalid })).status, 400);
        await post("control", { key: "paused", value: true }, a);
        assert.equal((await write(choice)).status, 409);
        await post("control", { key: "paused", value: false }, a);
        const requests = [choice, { ...choice, request: randomUUID() }];
        const race = await Promise.all(requests.map(write));
        assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
        const winner = requests[race.findIndex((x) => x.ok)];
        assert.equal((await (await write(winner)).json()).replayed, true);
        assert.equal(
          (await write({ ...winner, comment: "Rever gancho" })).status,
          409,
        );
        const accept = {
          ...choice,
          decision: "Aprovar rascunho",
          comment: "Manter esta versão",
          expected: 1,
          request: randomUUID(),
        };
        assert.equal((await (await write(accept)).json()).canPublish, false);
        assert.equal(
          (await write({ ...accept, request: randomUUID(), expected: 2 }))
            .status,
          409,
        );
        const state = await read();
        assert.equal(state.history.length, 2);
        assert.equal(state.history[0].reviewer, "Titular 01");
        assert.equal(state.states[campaign], "Aprovar rascunho");
        assert.equal(state.canPublish, false);
        const other = "marketing?campaign=M8-C-19";
        assert.equal((await post(other, plan, a)).status, 200);
        assert.equal(
          (
            await post(
              other,
              {
                ...choice,
                request: randomUUID(),
                decision: "Rejeitar rascunho",
              },
              a,
              "valid",
            )
          ).status,
          200,
        );
        assert.equal((await read()).history.length, 2);
        assert.equal(
          await count("activity WHERE task LIKE 'Marketing • M8-%'"),
          3,
        );
        assert.deepEqual(start, await totals());
      },
    );
    await simulateHTTP({
      t,
      db: () => DB,
      local,
      post,
      host,
      a,
      v,
      restart: async () => {
        await mf.dispose();
        mf = new Miniflare(config);
        DB = await mf.getD1Database("DB");
        worker = await mf.getWorker();
      },
    });
    assert.deepEqual(before, await untouched());
    // Separate synthetic minute bucket from the earlier high-volume HTTP fixtures.
    await DB.prepare("DELETE FROM quota WHERE k LIKE 'edit/%'").run();
    await activationHTTP(t, DB, post, a, v, local, host);
    assert.equal(outbound, 0);
  });
  await test("05B.5 • envelope sintético preenchido antes do backup D1", async () => {
    // The preceding synthetic variant read shares the 1 QPS fence.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const deadline = new Date(Date.now() + 86400000).toISOString();
    const vault = ownerCJ(
      {
        ...settings().env,
        DB,
        CJ_AUTH_ENABLED: "true",
        CJ_ROTATED: "true",
        CJ_API_KEY: randomUUID(),
        CJ_VAULT_KEY: randomBytes(32).toString("base64"),
      },
      async () =>
        Response.json({
          code: 200,
          result: true,
          data: {
            accessToken: randomUUID(),
            refreshToken: randomUUID(),
            accessTokenExpiryDate: deadline,
            refreshTokenExpiryDate: deadline,
          },
        }),
    );
    const id = randomUUID();
    await vault.change("prepareCJ", id, "issue");
    await vault.change("confirmCJ", id, "issue");
    assert.equal((await vault.status()).last.state, "complete");
  });
  await test("05B.12 • registro local antes da restauração",async()=>{
    const e={...settings().env,DB};
    const id=randomUUID();
    const action=b=>sourceAPI(e,b,true,async()=>{throw Error("egress blocked")});
    assert.ok((await action({op:"collect",id,kind:"candidate",topic:"mala",parent:null,confirm:true})).ok);
    assert.ok((await action({op:"review",id:randomUUID(),fact:id,decision:"approve",version:0,reason:"checked"})).ok);
    const [c]=(await (await validationAPI(e,null,true)).json()).list;
    assert.ok((await validationAPI(e,{id:randomUUID(),candidate:id,snapshot:c.snapshot,version:0,action:"review",reason:"gaps"},true)).ok);
    assert.ok((await atelier(e,{id:randomUUID(),direction:"grid",palette:"clay",face:"sans",version:0},true)).ok);
    const plan=randomUUID();
    assert.ok((await editorial(e,{op:"save",id:plan,plan,version:0,style:null,day:new Date(Date.now()+86400000).toISOString().slice(0,10),format:"feed",framing:"wide",focus:"type",finish:"cut",experiment:"frame"},true)).ok);
    assert.ok((await editorial(e,{op:"decide",id:randomUUID(),plan,version:1,decision:"approve",share:false,privacy:true,rights:true},true)).ok);
    assert.ok((await desk(e,skuSave(),true)).ok);
    assert.ok((await operations(e,{id:randomUUID(),edition:1,stage:"intake",version:0,decision:"review"},true)).ok);
  });
} finally {
  await mf.dispose();
}
try {
  await test("D1 • restauração de 37 tabelas em destino temporário", () => {
    const output = execFileSync(
      "python3",
      [resolve("tools/restore_check.py")],
      { cwd: folder, encoding: "utf8" },
    );
    assert.match(output, /Restauração local verificada/);
    assert.match(output, /'cj_auth': 1/);
    assert.match(output, /'sku_journal': 1/);
    assert.match(output, /'procedure_reviews': 1/);
    assert.match(output, /'editorial_versions': 1/);
    assert.match(output, /'editorial_decisions': 1/);
    assert.match(output, /'atelier_drafts': 1/);
    assert.match(output, /'candidate_checks': 1/);
    assert.match(output, /'source_reviews': 1/);
    assert.match(output, /'source_facts': 1/);
    assert.match(output, /'sessions':/);
    assert.match(output, /'quota':/);
    assert.match(output, /'events':/);
    assert.match(output, /'locks':/);
    console.log(output.trim());
  });
} finally {
  rmSync(folder, { recursive: true, force: true });
}

// Fresh isolate, separate DB, real asset router.
const { accessHTTP } = await import("./access-http.mjs");
await accessHTTP(migrations);
await import("./official-http.mjs");

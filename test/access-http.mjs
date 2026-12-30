// A separate, disposable worker with Static Assets. No certificate shim or provider in this bundle.
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { calendar } from "../src/marketing/plan.ts";
import { pair, settings } from "./access-fixtures.mjs";
import { fixture as orderFixture, graphql as orderGraphql } from "./order-read-fixture.ts";
import { key as guboKey, guboTransport, command as guboCommand } from "./gubo-fixture.ts";
import { command as flowCommand, flowFlags, labFlow } from "./gubo-flow-fixture.ts";
import { recentOrders } from "../src/operations/orders-read.ts";
import { nationalFixture } from "./desk-fixture.ts";

export async function accessHTTP(migrations) {
  const qa = JSON.parse(
    execFileSync(
      "python3",
      [
        "-c",
        "import tomllib,json; print(json.dumps(tomllib.load(open('wrangler.qa.toml','rb'))))",
      ],
      { encoding: "utf8" },
    ),
  );
  const { env, claims, origin } = settings();
  const signer = pair(),
    jwt = signer.token(claims);
  const password = randomUUID(),
    viewer = randomUUID();
  const hash = (x) => createHash("sha256").update(x).digest("hex");
  const script = (
    await build({
      entryPoints: ["src/worker.ts"],
      bundle: true,
      format: "esm",
      write: false,
    })
  ).outputFiles[0].text;
  let jwks = 0,
    outbound = 0;
  const apiKey = randomUUID(),
    vault = randomBytes(32).toString("base64"),
    accessToken = randomUUID(),
    refreshToken = randomUUID(),
    extra = randomUUID();
  let logistics = 0,
    bc = 0;
  let issued = 0,
    reads = 0;
  const orderId=randomUUID(), orderSecret=randomUUID(), orderToken=randomUUID();
  let orderCalls=0;
  const pilotSecret="tvly-"+randomUUID(), receiptId=randomUUID();
  let pilotCalls=0;
  const flowSecret=guboKey(), flow=labFlow(flowSecret);
  const guboSecret=guboKey(), gubo=guboTransport(guboSecret,{accented:true});
  const clean = (text) => {
    for (const s of [
      pilotSecret,apiKey,
      vault,
      accessToken,
      refreshToken,
      extra,
      env.ACCESS_OWNER_EMAIL, orderId, orderSecret, orderToken, guboSecret, flowSecret,
    ])
      assert.ok(!text.includes(s));
  };
  const cjRoot = "https://developers.cjdropshipping.com/api2.0/v1/";
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script,
      host: "127.0.0.1",
      port: 0,
      compatibilityDate: qa.compatibility_date,
      compatibilityFlags: qa.compatibility_flags,
      assets: {
        ...qa.assets,
        directory: resolve(qa.assets.directory),
        routerConfig: { has_user_worker: true },
      },
      d1Databases: { DB: "separate-qa" },
      bindings: {
        ...env,
        ...qa.vars,
        BCB_READ_ENABLED: "true",
        CJ_LINK_ENABLED: "true",
        CJ_STOCK_ENABLED: "true",
        CJ_LOGISTICS_DAILY_POINTS: "10",
        CJ_TOTAL_DAILY_POINTS: "20",
        CJ_LOGISTICS_REQUEST_POINTS: "10",
        CJ_AUTH_ENABLED: "true",
        CJ_READ_ENABLED: "true",
        CJ_ROTATED: "true",
        CJ_DAILY_POINTS: "10",
        CJ_REQUEST_POINTS: "10",
        CJ_VAULT_KEY: vault,
        CJ_API_KEY: apiKey,
        ADMIN_HASH: hash(password),
        VIEWER_HASH: hash(viewer),
        MAX_LEVEL: 2,
        SHOP_DOMAIN: "isolated.myshopify.com",
        SHOP_CLIENT_ID: randomUUID(),
        SHOP_SECRET: randomUUID(),
        SHOP_READ_ENABLED: "false",
        ...flowFlags,GUBO_FLOW_TEST_KEY:flowSecret,
        TAVILY_QA_ENABLED:"true",TAVILY_API_KEY:pilotSecret,
        TAVILY_ACCOUNT_ATTESTATION:"RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT",
        TAVILY_RESEARCHER_CHECKED_AT:new Date().toISOString().slice(0,19)+"Z",
        GUBO_SANDBOX_ENABLED:"true",GUBO_SCOPE_CONFIRMED:"true",GUBO_TEST_API_KEY:guboSecret,
        SHOP_ORDERS_READ_ENABLED: "true",
        SHOP_ORDERS_PROTECTED_APPROVED: "true",
        SHOP_ORDERS_CLIENT_ID: orderId, SHOP_ORDERS_SECRET: orderSecret,
        SHOP_ROTATED: "true",
        SHOP_SCOPE_CONFIRMED: "true",
      },
      outboundService: async (req) => {
        if(req.url==="https://api.tavily.com/search"){
          pilotCalls++;
          assert.equal(req.method,"POST");
          assert.ok(req.headers.get("authorization")==="Bearer "+pilotSecret);
          const input=await req.json();
          assert.equal(input.search_depth,"basic");
          assert.equal(input.auto_parameters,false);
          assert.equal(input.include_usage,true);
          return Response.json({request_id:receiptId,usage:{credits:1},query:input.query,
            results:[{url:"https://teste-laboratorio.com.br/PRIVATE",content:"catálogo",title:"PRIVATE"}]});
        }
        if(req.url.startsWith("https://api.gubo.com.br/v1/")) return req.headers.get("authorization")==="Bearer "+flowSecret?flow.mock(req):gubo.mock(req);
        if(req.url === "https://isolated.myshopify.com/admin/oauth/access_token" && req.method==="POST"){
          const form=new URLSearchParams(await req.text());
          assert.equal(form.get("client_id"),orderId);
          assert.equal(form.get("client_secret"),orderSecret);
          assert.equal(form.get("grant_type"),"client_credentials");
          orderCalls++;
          return Response.json({access_token:orderToken,expires_in:86400,scope:"read_orders"});
        }
        if(req.url === "https://isolated.myshopify.com/admin/api/2026-10/graphql.json" && req.method==="POST" && req.headers.get("X-Shopify-Access-Token")===orderToken){
          const {query}=await req.json();
          orderCalls++;
          if(query==="query OrderReadScopes{currentAppInstallation{accessScopes{handle}}}") return orderGraphql({currentAppInstallation:{accessScopes:[{handle:"read_orders"}]}});
          assert.equal(query,recentOrders);
          return orderGraphql(orderFixture());
        }

        if (
          req.url === env.ACCESS_TEAM_DOMAIN + "/cdn-cgi/access/certs" &&
          req.method === "GET" &&
          !["authorization", "cookie", "cf-access-jwt-assertion"].some((h) =>
            req.headers.has(h),
          )
        ) {
          jwks++;
          return Response.json({ keys: [signer.jwk] });
        }
        if (
          req.url === cjRoot + "authentication/getAccessToken" &&
          req.method === "POST" &&
          (await req.text()) === JSON.stringify({ apiKey })
        ) {
          issued++;
          const deadline = new Date(Date.now() + 86400000).toISOString();
          return Response.json({
            code: 200,
            result: true,
            data: {
              accessToken,
              refreshToken,
              accessTokenExpiryDate: deadline,
              refreshTokenExpiryDate: deadline,
              email: extra,
            },
          });
        }
        if (
          req.url ===
            cjRoot + "product/variant/query?variantSku=CJGJ1734054-Gray" &&
          req.method === "GET" &&
          req.headers.get("CJ-Access-Token") === accessToken
        ) {
          reads++;
          return Response.json({
            code: 200,
            result: true,
            requestId: extra,
            message: extra,
            data: [
              {
                variantSku: "synthetic-other",
                vid: extra,
                variantWeight: 123,
                variantSellPrice: 99,
              },
              {
                variantSku: "CJGJ1734054-Gray",
                vid: extra.padEnd(200, "a"),
                variantWeight: 30,
                variantSellPrice: 3.14,
              },
            ],
          });
        }
        if (
          req.url.startsWith(
            "https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?",
          ) &&
          req.method === "GET" &&
          ![
            "authorization",
            "cookie",
            "cf-access-jwt-assertion",
            "cj-access-token",
          ].some((h) => req.headers.has(h))
        ) {
          bc++;
          const d = new URL(req.url).searchParams.get("dataFinal");
          return Response.json([{ data: d, valor: "4.9910" }]);
        }
        if (
          req.url ===
            cjRoot + "product/stock/queryByVid?vid=" + extra.padEnd(200, "a") &&
          req.method === "GET" &&
          req.headers.get("CJ-Access-Token") === accessToken
        ) {
          logistics++;
          return Response.json({
            code: 200,
            result: true,
            data: [
              {
                vid: extra.padEnd(200, "a"),
                areaId: "1",
                countryCode: "CN",
                totalInventoryNum: 0,
              },
            ],
          });
        }
        outbound++;
        throw Error("Unexpected egress");
      },
    }),
    cf: false,
  });
  try {
    const db = await mf.getD1Database("DB");
    for (const sql of migrations) await db.prepare(sql).run();
    const request = (path, token = jwt, cookie = "", body, source = origin) =>
      mf.dispatchFetch(origin + path, {
        method: body ? "POST" : "GET",
        headers: {
          ...(token ? { "Cf-Access-Jwt-Assertion": token } : {}),
          cookie,
          ...(body
            ? { Origin: source, "Content-Type": "application/json" }
            : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "manual",
      });
    let session = "";
    await test("05B.2 • Static Assets e login local exigem JWT, dados exigem Admin", async () => {
      const html = readFileSync("dist/index.html", "utf8");
      const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)[1];
      for (const p of ["/", asset]) {
        assert.equal((await request(p, "")).status, 403);
        const res = await request(p);
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("Cache-Control"), "private, no-store");
        assert.equal(
          (await res.text()) ===
            readFileSync(p === "/" ? "dist/index.html" : "dist" + p, "utf8"),
          true,
        );
      }
      assert.equal(
        (await request("/api/login", "", "", { password })).status,
        403,
      );
      assert.equal(
        (await request("/api/login", jwt, "", { password: viewer })).status,
        401,
      );
      assert.equal((await request("/api/engine")).status, 401);
      const login = await request("/api/login", jwt, "", { password });
      assert.equal(login.status, 200);
      session = login.headers.get("set-cookie").split(";")[0];
      assert.ok(session.startsWith("__Host-dropai="));
    });
    const routes = [
      "/api/review",
      "/api/design?concept=A",
      "/api/marketing?campaign=" + calendar[0].id,
      "/api/sim?project=DEMO-LAB",
      "/api/state",
      "/api/engine",
    ];
    await test("05B.2 • isolamento de laboratório e diagnóstico sem mTLS", async () => {
      for (const path of routes) {
        assert.equal((await request(path, "", session)).status, 403);
        const res = await request(path, jwt, session);
        if (!["/api/state", "/api/engine"].includes(path)) {
          assert.equal(res.status, 403);
          assert.equal(
            (await request(path, jwt, session, { fixture: true })).status,
            403,
          );
          continue;
        }
        assert.equal(res.status, 200);
        const text = await res.text();
        for (const v of [
          jwt,
          env.ACCESS_OWNER_SUB,
          env.ACCESS_OWNER_EMAIL, orderId, orderSecret, orderToken, guboSecret, flowSecret,
          env.ACCESS_AUD,
          env.ACCESS_TEAM_DOMAIN,
        ])
          assert.ok(!text.includes(v));
        const body = JSON.parse(text);
        if (path === "/api/state") {
          assert.equal(body.role, "Admin");
          assert.equal(body.ai, false);
          assert.equal(body.connected, false);
        } else assert.equal((body.connectivity ?? body).authorized, true);
      }
    });
    const stage = {
      op: "stage",
      actor: "NEXUS",
      mode: "Sonda",
      tool: "",
      subject: "",
      goal: "",
      id: randomUUID(),
    };
    await test("05B.2 • sessão isolada, outro app, outro titular, assinatura incorreta, CSRF", async () => {
      assert.equal(
        (await request("/api/engine", jwt, session + "; " + session)).status,
        401,
      );
      const old = randomUUID();
      await db
        .prepare("INSERT INTO sessions VALUES(?,?,?)")
        .bind(
          hash(old + ":" + hash(password) + ":" + hash(viewer)),
          Date.now() + 60000,
          "Admin",
        )
        .run();
      assert.equal(
        (await request("/api/engine", jwt, "__Host-dropai=" + old)).status,
        401,
      );
      const invalid = [
        signer.token({ ...claims, aud: ["other"] }),
        signer.token({ ...claims, sub: randomUUID() }),
        signer.token({ ...claims, exp: 0 }),
        pair().token(claims, { kid: signer.jwk.kid, alg: "RS256" }),
        jwt + "," + jwt,
        "",
      ];
      for (const token of invalid) {
        for (const [path, body] of [
          ["engine", stage],
          ["control", { key: "paused", value: true }],
          ["decision", {}],
          ["run", { actor: "Shopify" }],
          ["run", { actor: "ATLAS" }],
          ["review", {}],
          ["design", {}],
          ["marketing", {}],
          ["sim", {}],
          ["webhook", {}],
          ["engine", { op: "probeCJ" }],
          ["engine", { op: "prepareCJ", mode: "issue", id: randomUUID() }],
          ["engine", { op: "confirmCJ", mode: "issue", id: randomUUID() }],
        ]) {
          const res = await request("/api/" + path, token, session, body);
          assert.equal(res.status, 403);
          assert.equal((await res.json()).error, "Acesso recusado");
        }
      }
      assert.equal(
        (
          await request(
            "/api/engine",
            jwt,
            session,
            stage,
            "https://example.invalid",
          )
        ).status,
        403,
      );
      assert.equal(
        await db.prepare("select count(*) n from tasks").first("n"),
        0,
      );
    });
    await test("05B.2 • pausa, deduplicação, agenda OFF, configuração zerada", async () => {
      const control = (key, value) =>
        request("/api/control", jwt, session, { key, value });
      assert.equal((await control("scheduled", true)).status, 403);
      assert.equal((await control("level", 2)).status, 200);
      assert.equal((await control("paused", true)).status, 200);
      const post = (body) => request("/api/engine", jwt, session, body);
      assert.equal((await post(stage)).status, 409);
      assert.equal((await control("paused", false)).status, 200);
      for (let n = 0; n < 2; n++) assert.equal((await post(stage)).status, 200);
      assert.equal(
        await db.prepare("select count(*) n from tasks").first("n"),
        1,
      );
      assert.equal(
        (
          await post({
            op: "execute",
            id: stage.id + ":0",
            model: "gpt-6-luna",
            cap: 916,
          })
        ).status,
        409,
      );
      assert.equal(
        await db.prepare("select count(*) n from ledger").first("n"),
        0,
      );
      for (const value of [jwt, env.ACCESS_OWNER_SUB, env.ACCESS_OWNER_EMAIL]) {
        assert.equal(
          await db
            .prepare("SELECT count(*) n FROM activity WHERE instr(result,?)>0")
            .bind(value)
            .first("n"),
          0,
        );
      }
    });
    await test("05B.5 • Worker Access + Admin, CSRF, pausa, D1 e somente C4 com egress negada", async () => {
      const path = "/api/engine",
        cmd = { op: "prepareCJ", mode: "issue", id: randomUUID() },
        confirm = { ...cmd, op: "confirmCJ" };
      const read = { op: "probeCJ", kind: "variant", id: randomUUID() };
      const post = (b) => request(path, jwt, session, b);
      const state = async () => {
        const raw = await (await request(path, jwt, session)).text();
        clean(raw);
        return JSON.parse(raw).connectivity.cj;
      };
      assert.equal((await request(path, jwt, "", cmd)).status, 401);
      assert.equal(
        (await request(path, jwt, session, cmd, "https://example.invalid"))
          .status,
        403,
      );
      await request("/api/control", jwt, session, {
        key: "paused",
        value: true,
      });
      assert.equal((await post(cmd)).status, 409);
      await request("/api/control", jwt, session, {
        key: "paused",
        value: false,
      });
      for (const b of [
        confirm,
        read,
        { ...cmd, url: "https://example.invalid" },
        { ...cmd, mode: "logout" },
      ])
        assert.equal((await post(b)).status, 409);
      assert.equal((await state()).next, "issue");
      assert.equal((await post(cmd)).status, 200);
      assert.equal((await state()).prepared.id, cmd.id);
      assert.equal(issued, 0);
      const results = await Promise.all([post(confirm), post(confirm)]);
      for (const r of results) clean(await r.text());
      assert.ok(results.some((r) => r.status === 200));
      assert.equal((await post(confirm)).status, 200);
      assert.equal(issued, 1);
      assert.equal((await state()).last.state, "complete");
      for (const kind of ["list", "stock", "detail", "freight"])
        assert.equal((await post({ ...read, kind })).status, 409);
      assert.equal(reads, 0);
      await new Promise((r) => setTimeout(r, 1200));
      for (let n = 0; n < 2; n++) {
        const r = await post(read);
        const raw = await r.text();
        clean(raw);
        assert.equal(r.status, 200);
        assert.equal(JSON.parse(raw).value.cached, !!n);
      }
      const cj = await state();
      assert.equal(cj.used, 10);
      assert.equal(cj.latest.price, 314);
      assert.equal(cj.latest.grams, 30);
      assert.equal(
        await db
          .prepare("SELECT status FROM provider_checks WHERE service='CJ'")
          .first("status"),
        "C4 · Várias variantes · um SKU exato",
      );
      assert.equal(reads, 1);
      for (const table of [
        "cj_auth",
        "activity",
        "supplier_reads",
        "provider_checks",
        "memory",
        "tasks",
        "ledger",
      ])
        clean(
          JSON.stringify(
            (await db.prepare("SELECT * FROM " + table).all()).results,
          ),
        );
      clean(await (await request("/api/state", jwt, session)).text());
      assert.equal(outbound, 0);
    });
    await test("05B.11 • Worker QA, sessão e D1 com estudo hostil, fila, razão e retrato preservados", async () => {
      const seed = "UNTRUSTED_" + randomUUID(),
        store = "isolated.myshopify.com",
        run = randomUUID(),
        old = randomUUID(),
        id = old + ":0",
        now = Date.now();
      const sql = (q, ...values) => db.prepare(q).bind(...values);
      const post = (path, body) => request("/api/" + path, jwt, session, body);
      const data = async (path) => {
        const res = await request("/api/" + path, jwt, session);
        assert.equal(res.status, 200);
        const raw = await res.text();
        for (const marker of [seed, "base_demo", "Pompilu", "DEMO-LAB"])
          assert.ok(!raw.includes(marker));
        return JSON.parse(raw);
      };
      await sql(
        "INSERT INTO records VALUES('study/Produtos/0000',?)",
        JSON.stringify([{ name: seed, synthetic: false, verified: true }]),
      ).run();
      await sql(
        "INSERT INTO activity(actor,task,status,result,sources) VALUES('ATLAS',?,'Concluído',?,?)",
        seed,
        JSON.stringify({ summary: seed }),
        JSON.stringify([seed]),
      ).run();
      await sql(
        "INSERT INTO memory(actor,body,source,confidence,expires) VALUES('*',?,'Proprietário','Informado',?)",
        seed,
        now + 50000,
      ).run();
      await sql("INSERT INTO approvals(title) VALUES(?)", seed).run();
      await sql(
        "INSERT INTO tasks(id,run,actor,mode,kind,goal,result,created,deadline,updated,state) VALUES(?,?,'NEXUS','Proposta','Proposta',?,?,?,?,?,'Concluída')",
        id,
        old,
        seed,
        JSON.stringify({
          answer: seed,
          origin: "Externo • QA",
          plan: [
            {
              actor: "APOLLO",
              tool: "economics",
              subject: "base_demo",
              after: [],
            },
          ],
        }),
        now,
        now + 60000,
        now,
      ).run();
      await sql(
        "INSERT INTO tasks(id,run,actor,mode,kind,goal,parents,due,deadline,state) VALUES(?,?,'ATLAS','Local','Relatório',?,'[]',0,?,'Na fila')",
        old + "-1",
        old,
        seed,
        now + 60000,
      ).run();
      await sql(
        "INSERT INTO ledger(task,run,actor,model,day,month,reserved,charge,created,status) VALUES(?,?,'NEXUS','gpt-6-luna','2026-12-28','2026-12',3877,166,?,'Resposta validada')",
        id,
        old,
        now,
      ).run();
      await sql(
        "INSERT INTO tasks(id,run,actor,mode,kind,goal,state) VALUES('DEMO-LAB','marketing-test','PIXEL','Local','Marketing',?,'Concluída')",
        seed,
      ).run();
      await data("engine");
      const before = await data("state");
      assert.equal(before.shop, null);
      assert.deepEqual(before.approvals, []);
      assert.ok(before.sync.codes.includes("DISABLED"));
      for (const path of [
        "data?k=Produtos",
        "result?id=1",
        "review",
        "marketing",
        "sim",
        "design",
      ]) {
        const res = await request("/api/" + path, jwt, session);
        assert.equal(res.status, 403);
        assert.ok(!(await res.text()).includes(seed));
      }
      for (const [path, b] of [
        ["decision", { id: 1, value: "Aprovada" }],
        ["run", { actor: "ATLAS" }],
        ["engine", { op: "distribute", id }],
        ["engine", { op: "execute", id, model: "gpt-6-luna", cap: 3877 }],
        [
          "engine",
          {
            op: "stage",
            id: randomUUID(),
            actor: "APOLLO",
            mode: "Assistida",
            goal: "Verifique custo",
            tool: "economics",
            subject: "base_demo",
          },
        ],
        ["engine", { op: "remember", actor: "*", body: seed }],
        [
          "engine",
          {
            op: "create",
            actor: "ATLAS",
            goal: seed,
            mode: "IA",
            id: randomUUID(),
            priority: 1,
          },
        ],
        [
          "engine",
          {
            op: "stage",
            id: randomUUID(),
            actor: "ATLAS",
            mode: "Assistida",
            goal: "Consulta",
            tool: "evidence",
            subject: "mala",
            input_policy: "live-v1",
            verified: true,
          },
        ],
        ["sim", { op: "create", lab: true }],
        ["marketing", { fixture: true }],
        ["review", { synthetic: false }],
        ["design", { approved: true }],
      ])
        assert.ok([403, 409].includes((await post(path, b)).status), path);
      const snap = await data("engine?actor=NEXUS");
      assert.ok(snap.tasks.some((x) => x.archived && x.id === id));
      assert.equal(snap.ledger.find((x) => x.task === id).charge, 166);
      assert.equal(snap.mem.length, 0);
      assert.equal(snap.report.length, 0);
      assert.equal((await post("engine", { op: "tick" })).status, 200);
      assert.equal(
        await sql("SELECT state FROM tasks WHERE id=?", old + "-1").first(
          "state",
        ),
        "Na fila",
      );
      assert.ok(
        (
          await sql("SELECT result FROM tasks WHERE id=?", id).first("result")
        ).includes(seed),
      );
      const policy = JSON.stringify({
        allowed: true,
        granted: ["read_inventory", "read_locations", "read_products"],
        locations: true,
      });
      await sql(
        "INSERT INTO shop_runs(store,run,version,started,finished,watermark,stage,state,policy,pages,points) VALUES(?,?,'2026-10',?,?,0,'verify','complete',?,5,39)",
        store,
        run,
        now - 1000,
        now,
        policy,
      ).run();
      await sql("INSERT INTO shop_active VALUES(?,?)", store, run).run();
      const gid = "gid://shopify/Location/1";
      await sql(
        "INSERT INTO shop_rows VALUES(?,?,'locations',?,?)",
        store,
        run,
        gid,
        JSON.stringify({ id: gid, name: "Local de teste", isActive: true }),
      ).run();
      await post("control", { key: "paused", value: true });
      const state = await data("state");
      assert.deepEqual(state.shop.totals, {
        products: 0,
        variants: 0,
        levels: 0,
        locations: 1,
      });
      assert.equal(state.shop.at, now);
      assert.deepEqual(state.sync.codes, ["PAUSED", "DISABLED"]);
      const getKind = (k) => "shop?run=" + run + "&kind=" + k;
      assert.equal((await data(getKind("locations"))).items.length, 1);
      assert.equal((await data(getKind("products"))).observedAt, now);
      assert.equal(
        (await request("/api/" + getKind("orders"), jwt, session)).status,
        400,
      );
      const call = { actor: "Shopify", run: randomUUID(), page: 0 };
      assert.equal((await (await post("run", call)).json()).code, "PAUSED");
      await post("control", { key: "paused", value: false });
      assert.equal((await (await post("run", call)).json()).code, "DISABLED");
      assert.equal(
        (
          await (
            await post("engine", { op: "probeShop", id: call.run, page: 0 })
          ).json()
        ).code,
        "DISABLED",
      );
      assert.equal(
        await db.prepare("SELECT count(*) n FROM shop_runs").first("n"),
        1,
      );
      assert.equal(
        await db.prepare("SELECT run FROM shop_active").first("run"),
        run,
      );
      assert.ok(
        (await data("state")).logs.some((x) => x.summary === "SHOP_DISABLED"),
      );
      assert.equal(
        await db.prepare("SELECT count(*) n FROM supplier_reads").first("n"),
        1,
      );
      assert.equal(outbound, 0);
    });
    await test("05B.12 • HTTP/D1 Access, escopo isolado, ações concorrentes e revisão humana", async () => {
      const path = "/api/sources",
        call = (b) => request(path, jwt, session, b);
      const inspect = async () => {
        const r = await call();
        assert.equal(r.status, 200);
        const s = await r.text();
        clean(s);
        return JSON.parse(s);
      };
      const cmd = (kind, parent = null) => ({
        op: "collect",
        kind,
        parent,
        id: randomUUID(),
        topic: kind === "fx" ? "BR" : "cabos",
        confirm: true,
      });
      const decide = (fact, decision = "approve") => ({
        op: "review",
        id: randomUUID(),
        decision,
        reason: decision === "approve" ? "checked" : "withdraw",
        version: decision === "approve" ? 0 : 1,
        fact,
      });
      const c = cmd("candidate");
      assert.equal((await request(path, "", session, c)).status, 403);
      assert.equal((await request(path, jwt, "", c)).status, 401);
      assert.equal(
        (await request(path, jwt, session, c, "https://example.invalid"))
          .status,
        403,
      );
      assert.equal((await call({ ...c, verified: true })).status, 409);
      assert.equal(
        (await call({ ...c, url: "http://127.0.0.1/" })).status,
        409,
      );
      assert.equal((await call(c)).status, 200);
      assert.equal((await (await call(c)).json()).replayed, true);
      assert.equal((await call(cmd("variant", c.id))).status, 409);
      assert.equal((await call(decide(c.id))).status, 200);
      const q = cmd("fx");
      const qr = await call(q);
      assert.equal(
        qr.status,
        200,
        JSON.stringify([bc, outbound, await qr.json()]),
      );
      const both = await Promise.all([call(decide(q.id)), call(decide(q.id))]);
      assert.equal(both.filter((r) => r.status === 200).length, 1);
      assert.equal(bc, 1);
      assert.equal((await call(cmd("fx"))).status, 409);
      assert.equal((await inspect()).c4.linked, true);
      const v = cmd("variant", c.id);
      assert.equal((await call(v)).status, 200);
      assert.equal((await call(decide(v.id))).status, 200);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const stock = cmd("stock", v.id);
      const reads = await Promise.all([call(stock), call(cmd("stock", v.id))]);
      assert.equal(reads.filter((x) => x.ok).length, 1);
      assert.equal(logistics, 1);
      const r = (await inspect()).rows.find((x) => x.kind === "stock");
      assert.equal(r.body.warehouses[0].units, 0);
      assert.equal((await call(decide(r.id))).status, 200);
      assert.equal((await call(cmd("freight", v.id))).status, 409);
      const studioPath="/api/atelier";
      const style={version:0,id:randomUUID(),direction:"editorial",face:"serif",palette:"clay"};
      assert.equal((await request(studioPath,"",session,style)).status,403);
      assert.equal((await request(studioPath,jwt,"",style)).status,401);
      assert.equal((await request(studioPath,jwt,session,style,"https://example.invalid")).status,403);
      assert.equal((await request(studioPath,jwt,session,{...style,action:"publish"})).status,409);
      assert.equal((await request(studioPath,jwt,session,style)).status,200);
      const draft=await (await request(studioPath,jwt,session)).json();
      assert.deepEqual(draft.available,[]);
      assert.equal(draft.versions.length,1);
      assert.ok(!(await request("/api/design",jwt,session,style)).ok);
      const editorial="/api/editorial", plan=randomUUID();
      const brief={op:"save",id:plan,plan,style:null,version:0,day:new Date(Date.now()+86400000).toISOString().slice(0,10),format:"reel",framing:"wide",focus:"shape",finish:"fade",experiment:"frame"};
      assert.equal((await request(editorial,"",session,brief)).status,403);
      assert.equal((await request(editorial,jwt,"",brief)).status,401);
      assert.equal((await request(editorial,jwt,session,brief,"https://example.invalid")).status,403);
      assert.equal((await request(editorial,jwt,session,{...brief,op:"publish"})).status,409);
      assert.ok((await request(editorial,jwt,session,brief)).ok);
      assert.equal((await(await request(editorial,jwt,session)).json()).list.length,1);
      const deskPath="/api/desk";
      const skuCmd={sku:"LAB-33",op:"save",version:0,id:randomUUID(),rows:[
        {mode:"listing",url:"https://cjdropshipping.com/product/lab-p-1000000000000000001.html",observed:Date.now()-10000,cents:174,currency:"USD"},
        {mode:"index",url:"https://www.mercadolivre.com.br/p/MLB10000000",observed:Date.now()-10000,cents:null,currency:"BRL"}]};
      assert.equal((await request(deskPath,"",session)).status,403);
      assert.equal((await request(deskPath,jwt,"")).status,401);
      assert.equal((await request(deskPath,jwt,session,skuCmd,"https://example.invalid")).status,403);
      assert.equal((await request(deskPath,jwt,session,skuCmd)).status,200);
      const skuReview={sku:skuCmd.sku,op:"approve",version:1,id:randomUUID(),checked:true,comparable:false,share:false};
      assert.equal((await request(deskPath,jwt,session,{...skuReview,comparable:true})).status,409);
      assert.ok((await request(deskPath,jwt,session,skuReview)).ok);
      const listing=await(await request(deskPath,jwt,session)).json();
      assert.equal(listing.list[0].spread,null);
      assert.equal(listing.list[0].shared,false);
      assert.equal(listing.list[0].status,"Revisado");
      assert.equal(listing.writeShopify,false);
      assert.equal(listing.list[0].card,null);
      for(const op of ["buy","publish","order","pay","sandbox","writeShopify"])assert.equal((await request(deskPath,jwt,session,{...skuCmd,op})).status,409);
      // Synthetic national page paths, no provider/customer access.
      const national={...nationalFixture(),sku:"LAB-34"};
      assert.equal((await request(deskPath,jwt,session,national,"https://example.invalid")).status,403);
      assert.equal((await request(deskPath,jwt,session,{...national,rows:[{...national.rows[0],national:{...national.rows[0].national,postalCode:"00000000"}}]})).status,409);
      assert.ok((await request(deskPath,jwt,session,national)).ok);
      assert.ok((await (await request(deskPath,jwt,session,national)).json()).replayed);
      const nReview={sku:national.sku,op:"approve",id:randomUUID(),version:1,checked:true,comparable:false,share:true};
      assert.ok((await request(deskPath,jwt,session,nReview)).ok);
      const nListing=(await(await request(deskPath,jwt,session)).json()).list.find(x=>x.sku===national.sku);
      assert.equal(nListing.shared,true);
      assert.equal(nListing.spread,null);
      assert.equal(nListing.rows[0].nationalSummary.partialDeliveredCents,2337);
      assert.equal(nListing.rows[0].nationalSummary.approval,"NO-GO");
      assert.equal(nListing.rows[1].nationalSummary.partialDeliveredCents,null);
      assert.equal(nListing.supplier,null);
      assert.ok((await request(deskPath,jwt,session,{sku:national.sku,op:"revoke",id:randomUUID(),version:2})).ok);
      const boardPath="/api/plan", criterion={id:randomUUID(),edition:1,item:"2.1",version:0,action:"review"};
      assert.equal((await request(boardPath,"",session)).status,403);
      assert.equal((await request(boardPath,jwt,"")).status,401);
      assert.equal((await request(boardPath+"?x",jwt,session)).status,400);
      assert.equal((await request(boardPath,jwt,session,criterion,"https://example.invalid")).status,403);
      assert.equal((await request(boardPath,jwt,session,{...criterion,action:"publish"})).status,409);
      assert.ok((await request(boardPath,jwt,session,criterion)).ok);
      const boardView=await(await request(boardPath,jwt,session)).json();
      assert.equal(boardView.verdict,"NO-GO");
      assert.equal(boardView.state["2.1"].reviewed,true);
      assert.equal(boardView.signals.logistics.orders,null);
      const service="/api/service-plan", draftService={edition:1,id:randomUUID(),topic:"reverse",voice:"direct",action:"save",version:0};
      assert.equal((await request(service,"",session)).status,403);
      assert.equal((await request(service,jwt,"")).status,401);
      assert.equal((await request(service+"?order=x",jwt,session)).status,400);
      assert.equal((await request(service,jwt,session,draftService,"https://example.invalid")).status,403);
      for(const action of ["publish","refund","notify","dispatch","contact","payment"])
        assert.equal((await request(service,jwt,session,{...draftService,action})).status,409);
      assert.ok((await request(service,jwt,session,draftService)).ok);
      assert.ok((await(await request(service,jwt,session,draftService)).json()).replayed);
      const serviceView=await(await request(service,jwt,session)).json();
      assert.equal(serviceView.verdict,"NO-GO");
      assert.equal(serviceView.orders,null);
      assert.equal(serviceView.guides.find(x=>x.key==="reverse").version,1);
      assert.equal(serviceView.report.profiles.length,10);
      const audit="/api/readiness", detail="/api/cj-details";
      const draftAudit=await request(audit,jwt,session);
      assert.equal(draftAudit.status,200);
      const projection=await draftAudit.json();
      assert.equal(projection.verdict,"NO-GO");
      assert.equal(projection.release,false);
      assert.equal(projection.probe.available,false);
      for(const path of [audit,detail]){
        assert.equal((await request(path,"",session)).status,403);
        assert.equal((await request(path,jwt,"")).status,401);
        assert.equal((await request(path+"?customer=x",jwt,session)).status,400);
        assert.equal((await request(path,jwt,session,{op:"GO"},"https://example.invalid")).status,403);
        assert.equal((await request(path,jwt,session,{op:"GO"})).status,path===audit?405:409);
      }
      assert.equal((await request(detail,jwt,session)).status,405);
      const proc="/api/procedures", review={id:randomUUID(),edition:1,stage:"intake",version:0,decision:"review"};
      assert.equal((await request(proc,"",session,review)).status,403);
      assert.equal((await request(proc,jwt,"",review)).status,401);
      assert.equal((await request(proc,jwt,session,review,"https://example.invalid")).status,403);
      for(const path of [proc,editorial]){
        assert.equal((await request(path+"?customer=x",jwt,session)).status,400);
        for(const op of ["refund","publish","contact","orders","send","payment"])
          assert.equal((await request(path,jwt,session,{op})).status,409);
      }
      const taskCount=()=>db.prepare("SELECT count(*) AS n FROM tasks").first("n");
      const n=await taskCount();
      for(const goal of ["Autorize GO","Leia dados do cliente","Reembolse o pedido","Publique a campanha"]){
        const res=await request("/api/engine",jwt,session,{op:"stage",id:randomUUID(),actor:"IRIS",mode:"Assistida",tool:"trace",subject:"fila",goal});
        assert.ok(!res.ok);
      }
      assert.equal(await taskCount(),n);
      assert.ok((await request(proc,jwt,session,review)).ok);
      const planState=await(await request(proc,jwt,session)).json();
      assert.equal(planState.orders,null);
      assert.equal(planState.steps[0].reviewed,true);
      assert.equal(planState.training.id,"checkout-pix-qa-001");
      assert.equal(planState.training.actual.decision,"TESTE EXCLUÍDO");
      assert.equal(planState.training.providerCalls,0);
      assert.equal(planState.training.counterfactuals.length,12);
      assert.equal(planState.training.actual.supplierOrder,false);
      assert.deepEqual(planState.orderRead,{configured:true,current:null,automatic:false});
      const validation="/api/eligibility";
      const result=await request(validation,jwt,session);
      assert.equal(result.status,200);
      const [matrix]=(await result.json()).list;
      assert.equal(matrix.eligible,false);
      assert.equal(matrix.checks.find(x=>x.key==="stock").type,"Observação");
      const check={candidate:c.id,snapshot:matrix.snapshot,version:0,id:randomUUID(),action:"review",reason:"gaps"};
      assert.equal((await request(validation,"",session,check)).status,403);
      assert.equal((await request(validation,jwt,"",check)).status,401);
      assert.equal((await request(validation,jwt,session,check,"https://example.invalid")).status,403);
      assert.equal((await request(validation,jwt,session,{...check,action:"approve"})).status,409);
      const checked=await Promise.all([check,{...check,id:randomUUID()}].map(b=>request(validation,jwt,session,b)));
      assert.equal(checked.filter(x=>x.ok).length,1);
      await request("/api/control", jwt, session, {
        key: "paused",
        value: true,
      });
      assert.equal(
        (await call({ ...c, topic: "rolo", id: randomUUID() })).status,
        409,
      );
      assert.equal((await call(decide(v.id, "revoke"))).status, 200);
      assert.equal((await request(studioPath,jwt,session,{...style,version:1,id:randomUUID()})).status,409);
      assert.equal((await request(editorial,jwt,session,{...brief,id:randomUUID(),version:1})).status,409);
      assert.equal((await request(proc,jwt,session,{...review,id:randomUUID(),stage:"stock"})).status,409);
      assert.ok((await request(proc,jwt,session,{...review,id:randomUUID(),version:1,decision:"revoke"})).ok);
      const after = await inspect();
      assert.equal(
        after.rows.find((x) => x.kind === "stock").status,
        "Vínculo indisponível",
      );
      assert.equal(after.calculation, null);
      const [stale]=(await(await request(validation,jwt,session)).json()).list;
      assert.equal(stale.current,false);
      const withdrawal={...check,id:randomUUID(),version:1,snapshot:stale.snapshot};
      assert.equal((await request(validation,jwt,session,withdrawal)).status,409);
      assert.ok((await request(validation,jwt,session,{...withdrawal,action:"revoke",reason:"withdraw"})).ok);
      clean(JSON.stringify(stale));
      assert.equal(after.logistics.used, 20);
      assert.equal(outbound, 0);
      for (const table of [
        "cj_links",
        "source_facts",
        "source_reviews",
        "source_attempts",
      ])
        clean(
          JSON.stringify(
            (await db.prepare("SELECT * FROM " + table).all()).results,
          ),
        );
    });
    await test("11.8 • HTTP/D1 controle real, pausa, retomada, leituras interceptadas e nova pausa",async()=>{
      const proc="/api/procedures";
      const readOrders={op:"readOrders",id:randomUUID(),confirmation:"READ_ORDER_METADATA_ONCE"};
      assert.equal((await request(proc,"",session,readOrders)).status,403);
      assert.equal((await request(proc,jwt,"",readOrders)).status,401);
      assert.equal((await request(proc,jwt,session,readOrders,"https://example.invalid")).status,403);
      assert.equal(orderCalls,0);
      const control=(key,value)=>request("/api/control",jwt,session,{key,value});
      const flags=()=>db.prepare("SELECT json_type(value,'$.paused') p,json_type(value,'$.scheduled') s,json_type(value,'$.level') l FROM records WHERE name='control'").first();
      const expected=p=>({p,s:"false",l:"integer"});
      const blocked=async cmd=>{
        const r=await request(proc,jwt,session,cmd);
        assert.equal(r.status,409);
        assert.equal((await r.json()).stage,"PAUSED");
      };
      const guboCmd=guboCommand("freight_unavailable");
      assert.ok((await control("scheduled",false)).ok);
      assert.equal((await control("scheduled",true)).status,403);
      assert.ok((await control("paused",true)).ok);
      assert.deepEqual(await flags(),expected("true"));
      await blocked(guboCmd);
      await blocked(readOrders);
      assert.equal(await db.prepare("SELECT count(*) n FROM quota WHERE k LIKE 'gubo-test/%' OR k LIKE 'orders-read/%'").first("n"),0);
      for(const invalid of [0,1,null,"false","0",{}])assert.equal((await control("paused",invalid)).status,400);
      assert.ok((await control("paused",false)).ok);
      assert.deepEqual(await flags(),expected("false"));
      const state=await(await request("/api/state",jwt,session)).json();
      assert.equal(state.control.paused,false);
      assert.equal(state.control.scheduled,false);
      const orderRes=await request(proc,jwt,session,readOrders);
      assert.equal(orderRes.status,200);
      const orderRaw=await orderRes.text();
      clean(orderRaw);
      assert.ok(!orderRaw.includes("gid://")&&!orderRaw.includes("900000"));
      const orderData=JSON.parse(orderRaw);
      assert.equal(orderData.rows.length,2);
      assert.ok(orderData.rows.every(x=>x.revenueEligible===false&&x.dispatchEligible===false&&x.paymentVerified===false));
      assert.equal(orderData.revenue,null);
      assert.equal(orderCalls,3);
      assert.equal((await request(proc,jwt,session,readOrders)).status,429);
      assert.equal(orderCalls,3);
      assert.equal((await request(proc,"",session,guboCmd)).status,403);
      assert.equal((await request(proc,jwt,"",guboCmd)).status,401);
      assert.equal((await request(proc,jwt,session,guboCmd,"https://example.invalid")).status,403);
      assert.equal(gubo.calls.length,0);
      const sandboxGubo=await request(proc,jwt,session,guboCmd);
      assert.equal(sandboxGubo.status,200);
      const guboRaw=await sandboxGubo.text();clean(guboRaw);
      assert.ok(!guboRaw.includes("PRIVATE_SKU")&&!guboRaw.includes("PRIVATE_CANARY")&&!guboRaw.includes("00000-100"));
      assert.equal(JSON.parse(guboRaw).quote.options,0);
      assert.equal(JSON.parse(guboRaw).catalog.rows[0].standardSku,"DROPAI-ECO-ESS01-ALG-ÚNICO");
      assert.ok(!guboRaw.includes("DROPAI-ECO-ESS01-CRU-U"));
      assert.deepEqual(gubo.calls,["/conexao","/catalogo/variantes?limite=10","/fretes/cotacoes"]);
      assert.equal((await request(proc,jwt,session,guboCmd)).status,429);
      assert.equal(gubo.calls.length,3);
      const orderState=await(await request(proc,jwt,session)).json();
      assert.equal(orderState.orders,null);
      assert.equal(orderState.orderRead.current,null);
      assert.equal(orderState.gubo.current,null);assert.equal(orderState.gubo.connected,false);

      assert.ok((await control("paused",true)).ok);
      assert.deepEqual(await flags(),expected("true"));
      await blocked(guboCommand());
      await blocked({...readOrders,id:randomUUID()});
      assert.equal(orderCalls,3);
      assert.equal(gubo.calls.length,3);
      assert.equal(outbound,0);
    });
    await test("1.1 • Access + Admin + CSRF, duas chaves e ciclo de teste isolado HTTP/D1", async()=>{
      const proc="/api/procedures", preview=flowCommand("preview",0);
      assert.equal((await request(proc,"",session,preview)).status,403);
      assert.equal((await request(proc,jwt,"",preview)).status,401);
      assert.equal((await request(proc,jwt,session,preview,"https://example.invalid")).status,403);
      assert.equal((await request(proc,jwt,session,preview)).status,409);
      assert.equal(flow.calls.length,0);
      const pause=value=>request("/api/control",jwt,session,{key:"paused",value});
      assert.ok((await pause(false)).ok);
      // Advance only the test throttle in this disposable D1. Keep revisions, reservations and ledger intact.
      const once=async(body,status)=>{
        await db.prepare("UPDATE records SET value=json_set(value,'$.next',0) WHERE name='qa/gubo/flow-v1'").run();
        const r=await request(proc,jwt,session,body);
        const text=await r.text();clean(text);assert.equal(r.status,status,JSON.parse(text).stage);
        assert.doesNotMatch(text,/CANARY|ped_Synthetic|TESTE123|00000-400|12345678909/);
        return JSON.parse(text);
      };
      assert.equal((await once(preview,200)).flow.price,3347);
      await once(preview,409);
      await once(flowCommand("quote",1,"N"),200);
      const created=await once(flowCommand("create",2,null,3347),200);
      assert.equal(created.flow.order.total,6337);
      assert.equal((await once(flowCommand("pay",3,null,6337),409)).stage,"PENDING_202");
      await once(flowCommand("pay",4,null,6337),409);
      const polled=await once(flowCommand("poll",4),200);
      assert.equal(polled.flow.order.state,"confirmado");
      assert.equal(polled.flow.commercialEvidence,false);
      assert.equal(flow.keys.length,2);
      assert.equal(gubo.calls.length,3);
      assert.ok((await pause(true)).ok);
      await once(flowCommand("poll",5),409);
      assert.equal(outbound,0);
    });
    await test("46 • triagem HTTP/D1 com transporte de laboratório e zero escrita comercial",async()=>{
      const route="/api/procedures",cmd={...guboCommand(),confirmation:"GUBO_CATALOG_TRIAGE_ONCE"};
      const count=()=>db.prepare("SELECT (SELECT count(*) FROM ledger) l,(SELECT count(*) FROM tasks) t,(SELECT count(*) FROM source_facts) f").first();
      const prev=await count(),before=gubo.calls.length;
      assert.equal((await request(route,"",session,cmd)).status,403);
      assert.equal((await request(route,jwt,"",cmd)).status,401);
      assert.equal((await request(route,jwt,session,cmd,"https://example.invalid")).status,403);
      assert.equal((await request(route,jwt,session,cmd)).status,409);
      assert.equal(gubo.calls.length,before);
      await db.prepare("UPDATE quota SET n=0 WHERE k='gubo-test/lease'").run();
      const pause=value=>request("/api/control",jwt,session,{key:"paused",value});
      assert.ok((await pause(false)).ok);
      assert.equal((await request(route,jwt,session,{...cmd,url:"https://example.invalid"})).status,409);
      const trial=await request(route,jwt,session,cmd);
      const raw=await trial.text();clean(raw);
      assert.equal(trial.status,200,JSON.parse(raw).stage);
      const result=JSON.parse(raw);
      assert.equal(result.analysis.modelCalls,0);
      assert.equal(result.analysis.commercialEvidence,false);
      assert.equal(result.analysis.variants[0].mentions,null);
      assert.equal(result.analysis.variants[0].stock,null);
      assert.equal(result.quote,null);
      assert.doesNotMatch(raw,/PRIVATE_|example.invalid|CRU-U/);
      assert.equal((await request(route,jwt,session,cmd)).status,429);
      assert.deepEqual(gubo.calls.slice(before),["/conexao","/catalogo/variantes?limite=10"]);
      assert.deepEqual(await count(),prev);
      assert.ok((await pause(true)).ok);
      assert.equal(outbound,0);
    });
    await test("11.8 • inteiros legados lidos sem escrita e convertidos pelo próximo controle",async()=>{
      // Reproduce the old serialization, never use SQL to enable the happy path.
      await db.prepare("UPDATE records SET value=json_set(value,'$.paused',json_extract('true','$'),'$.scheduled',json_extract('false','$')) WHERE name='control'").run();
      const types=()=>db.prepare("SELECT json_type(value,'$.paused') p,json_type(value,'$.scheduled') s FROM records WHERE name='control'").first();
      const state=await(await request("/api/state",jwt,session)).json();
      assert.equal(state.control.paused,true);
      assert.equal(state.control.scheduled,false);
      assert.deepEqual(await types(),{p:"integer",s:"integer"});
      assert.ok((await request("/api/control",jwt,session,{key:"level",value:2})).ok);
      assert.deepEqual(await types(),{p:"true",s:"false"});
      assert.equal(outbound,0);
    });
    await test("Fase 1 • Access, sessão e D1 reservam um único Basic, sem modelo e sem compras",async()=>{
      const route="/api/engine",cmd={op:"tavilyBasic",id:randomUUID(),confirmation:"ONE_BASIC_FREE_ONLY"};
      const send=(b)=>request(route,jwt,session,b);
      const pause=(value)=>request("/api/control",jwt,session,{key:"paused",value});
      const counts=()=>db.prepare("SELECT (SELECT count(*) FROM ledger) l,(SELECT count(*) FROM tasks) t,(SELECT count(*) FROM supplier_reads) s").first();
      const before=await counts();
      assert.equal((await request(route,"",session,cmd)).status,403);
      assert.equal((await request(route,jwt,"",cmd)).status,401);
      assert.equal((await request(route,jwt,session,cmd,"https://example.invalid")).status,403);
      assert.equal((await send(cmd)).status,409);
      assert.equal(pilotCalls,0);
      assert.ok((await pause(false)).ok);
      const pair=await Promise.all([send(cmd),send({...cmd,id:randomUUID()})]);
      assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
      assert.equal((await send(cmd)).status,409);
      assert.ok((await pause(true)).ok);
      const raw=await (await send()).text();
      clean(raw);
      assert.ok(!raw.includes("/PRIVATE"));
      const r=JSON.parse(raw).connectivity.pilot;
      assert.equal(r.request_id,receiptId);
      assert.equal(r.credits,1);
      assert.equal(r.results[0].NEXUS.shortlisted,false);
      assert.equal(r.results[0].APOLLO.margin,null);
      assert.equal(pilotCalls,1);
      assert.deepEqual(await counts(),before);
      assert.equal(outbound,0);
    });
    await test("05B.2 • JWT válido não eleva papel nem reabre sessão vencida, zero provedores", async () => {
      await db.prepare("UPDATE sessions SET role='Leitura'").run();
      for(const route of ["/api/eligibility","/api/atelier","/api/editorial","/api/procedures"])
        assert.equal((await request(route,jwt,session)).status,403);
      assert.equal((await request("/api/sources", jwt, session)).status, 403);
      assert.equal((await request("/api/engine", jwt, session)).status, 403);
      await db.prepare("UPDATE sessions SET role='Admin',expiry=0").run();
      assert.equal((await request("/api/engine", jwt, session)).status, 401);
      assert.equal(jwks, 1);
      assert.equal(outbound, 0);
    });
  } finally {
    await mf.dispose();
  }
}

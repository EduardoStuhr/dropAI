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
  let issued = 0,
    reads = 0;
  const clean = (text) => {
    for (const s of [
      apiKey,
      vault,
      accessToken,
      refreshToken,
      extra,
      env.ACCESS_OWNER_EMAIL,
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
      },
      outboundService: async (req) => {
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
    await test("05B.2 • revisão, design, marketing, simulação e diagnóstico sem mTLS", async () => {
      for (const path of routes) {
        assert.equal((await request(path, "", session)).status, 403);
        const res = await request(path, jwt, session);
        assert.equal(res.status, 200);
        const text = await res.text();
        for (const v of [
          jwt,
          env.ACCESS_OWNER_SUB,
          env.ACCESS_OWNER_EMAIL,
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
    await test("05B.2 • JWT válido não eleva papel nem reabre sessão vencida, zero provedores", async () => {
      await db.prepare("UPDATE sessions SET role='Leitura'").run();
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

import test from "node:test";
import assert from "node:assert/strict";
import { accessVerifier, identity } from "../src/access.ts";
import { pair, settings } from "./access-fixtures.mjs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, copyFileSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const { env, claims, origin, now } = settings();
const a = pair(),
  b = pair();
const request = (token: string, base = origin) =>
  new Request(base, { headers: { "Cf-Access-Jwt-Assertion": token } });
const good = a.token(claims);
const keys = (...keys: unknown[]) => Response.json({ keys });
const check = accessVerifier(
  async () => keys(a.jwk),
  () => now * 1000,
);

test("05B.2 • RS256, app humana, sem nbf ou email_verified obrigatórios", async () => {
  for (const patch of [{}, { email_verified: true, iat: now, nbf: now }]) {
    assert.equal(
      await check(request(a.token({ ...claims, ...patch })), env),
      true,
    );
  }
  for (const patch of [
    { exp: now },
    { exp: now - 1 },
    { exp: undefined },
    { exp: "9999999999" },
    { exp: null },
    { nbf: now + 1 },
    { nbf: "1" },
    { iat: now + 1 },
    { iss: claims.iss + "/" },
    { aud: ["outra"] },
    { aud: [] },
    { aud: env.ACCESS_AUD },
    { aud: [env.ACCESS_AUD, "outro"] },
    { type: "org" },
    { type: undefined },
    { common_name: "service" },
    { sub: "" },
    { sub: undefined },
    { sub: randomUUID() },
    { email: "other@example.invalid" },
    { email: env.ACCESS_OWNER_EMAIL.toUpperCase() },
    { email: undefined },
    { email_verified: false },
  ]) {
    assert.equal(
      await check(request(a.token({ ...claims, ...patch })), env),
      false,
    );
  }
});
test("05B.2 • assinatura anterior às claims e formato estrito", async () => {
  const h = { kid: a.jwk.kid, alg: "RS256" };
  for (const header of [
    { ...h, alg: "none" },
    { ...h, alg: "HS256" },
    { ...h, alg: "PS256" },
    { alg: "RS256" },
    { ...h, kid: "" },
    { ...h, kid: b.jwk.kid },
    { ...h, jku: "https://example.invalid" },
    { ...h, typ: "JOSE" },
    '{"alg":"RS256","alg":"RS256","kid":"' + h.kid + '"}',
  ]) {
    assert.equal(await check(request(a.token(claims, header)), env), false);
  }
  for (const raw of [
    b.token(claims, h),
    good + ".",
    good + "=",
    good + "," + good,
    "e30.e30.test",
    "x".repeat(8193),
    a.token("[]"),
    a.token("{broken"),
    a.token('{"sub":"x",' + JSON.stringify(claims).slice(1)),
    a.token('{"su\\u0062":"x",' + JSON.stringify(claims).slice(1)),
    a
      .token({ ...claims, sub: randomUUID() })
      .split(".")
      .slice(0, 2)
      .join(".") +
      "." +
      good.split(".")[2],
  ])
    assert.equal(await check(request(raw), env), false);
  const repeated = request(good);
  repeated.headers.append("Cf-Access-Jwt-Assertion", good);
  assert.equal(await check(repeated, env), false);
});
test("05B.2 • domínio, host, pins e ambiente recusados antes da rede", async () => {
  let n = 0;
  const guard = accessVerifier(async () => {
    n++;
    return keys(a.jwk);
  });
  const badHost = request(good, origin.replace("synthetic", "elsewhere"));
  badHost.headers.set("Host", env.QA_ACCESS_HOSTNAME);
  assert.equal(await guard(badHost, env), false);
  for (const domain of [
    claims.iss + "/",
    claims.iss + "?x",
    claims.iss + "#x",
    claims.iss + ".invalid",
    "https://user@synthetic.cloudflareaccess.com",
    "https://a.b.cloudflareaccess.com",
    "https://a.cloudflareaccess.com:443",
    "http://synthetic.cloudflareaccess.com",
    "https://127.0.0.1",
    "https://-a.cloudflareaccess.com",
  ]) {
    assert.equal(
      await guard(request(good), { ...env, ACCESS_TEAM_DOMAIN: domain }),
      false,
    );
  }
  for (const k of Object.keys(env))
    assert.equal(await guard(request(good), { ...env, [k]: undefined }), false);
  for (const url of [
    origin + ".invalid",
    origin + ":8443",
    origin.replace("https", "http"),
    origin.replace("-qa", ""),
  ])
    assert.equal(await guard(request(good, url), env), false);
  assert.equal(
    await guard(request(good), { ...env, AGENT_ENV: "prod" }),
    false,
  );
  assert.equal(
    await guard(
      new Request(origin, {
        headers: {
          "Cf-Access-Authenticated-User-Email": env.ACCESS_OWNER_EMAIL,
          Cookie: "CF_Authorization=" + good,
        },
      }),
      env,
    ),
    false,
  );
  assert.equal(n, 0);
});
test("05B.2 • cache por emissor, rotação, limite de refresh e expiração sem reutilização", async () => {
  let ms = now * 1000,
    calls = 0;
  const verify = accessVerifier(
    async (url, init) => {
      calls++;
      assert.equal(url, env.ACCESS_TEAM_DOMAIN + "/cdn-cgi/access/certs");
      assert.equal(init?.redirect, "error");
      assert.ok(init?.signal);
      assert.equal(init?.headers, undefined);
      if (calls > 2) throw Error();
      return calls === 1 ? keys(a.jwk) : keys(b.jwk);
    },
    () => ms,
  );
  assert.deepEqual(
    await Promise.all([verify(request(good), env), verify(request(good), env)]),
    [true, true],
  );
  const rotated = request(b.token(claims));
  assert.equal(await verify(rotated, env), false);
  assert.equal(calls, 1);
  ms += 11000;
  assert.equal(await verify(rotated, env), true);
  assert.equal(await verify(request(good), env), false);
  assert.equal(calls, 2);
  ms += 300001;
  assert.equal(await verify(rotated, env), false);
  assert.equal(await verify(rotated, env), false);
  assert.equal(calls, 3);
  const other = "https://other.cloudflareaccess.com";
  const scoped = accessVerifier(async (url) =>
    String(url).startsWith(other) ? keys(b.jwk) : keys(a.jwk),
  );
  assert.equal(await scoped(request(good), env), true);
  assert.equal(
    await scoped(request(a.token({ ...claims, iss: other })), {
      ...env,
      ACCESS_TEAM_DOMAIN: other,
    }),
    false,
  );
});
test("05B.2 • JWKS indisponível, ambíguo, redirecionado, enorme ou inválido", async () => {
  for (const response of [
    keys(),
    keys(a.jwk, a.jwk),
    keys({ ...a.jwk, use: "enc" }),
    keys({ ...a.jwk, alg: "RS512" }),
    keys({ ...a.jwk, kty: "EC" }),
    Response.redirect("https://example.invalid"),
    new Response(null, { status: 503 }),
    new Response("x".repeat(65537)),
    new Response('{"keys":[],"keys":[' + JSON.stringify(a.jwk) + "]}"),
  ]) {
    assert.equal(
      await accessVerifier(async () => response)(request(good), env),
      false,
    );
  }
});
test("05B.2 • Access inválido nunca rebaixa para mTLS", async () => {
  const pin = "a".repeat(64);
  const r = new Request(origin);
  const cert = {
    certPresented: "1",
    certVerified: "SUCCESS",
    certRevoked: "0",
    certFingerprintSHA256: pin,
  };
  Object.defineProperty(r, "cf", { value: { tlsClientAuth: cert } });
  const config = { REVIEW_OWNER_SHA256: pin };
  assert.equal(await identity(r, config), "mtls");
  for (const patch of [
    {},
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "yes" },
  ]) {
    assert.equal(await identity(r, { ...config, ...env, ...patch }), null);
  }
  cert.certRevoked = "1";
  assert.equal(await identity(r, config), "unverified");
});
test("05B.2 • configuração não herda cron ou banco e recusa colisão e edição", () => {
  const cwd = mkdtempSync(join(tmpdir(), "dropai-check-"));
  try {
    copyFileSync("wrangler.qa.toml", join(cwd, "wrangler.qa.toml"));
    const id = randomUUID();
    const run = (prod: string, ...args: string[]) =>
      execFileSync("python3", [resolve("tools/prepare_qa.py"), ...args], {
        cwd,
        stdio: "pipe",
        env: { PATH: process.env.PATH, D1_QA_ID: id, D1_PROD_ID: prod },
      });
    for (const prod of [
      "",
      "placeholder",
      id,
      id.toUpperCase(),
      "00000000-0000-0000-0000-000000000000",
    ])
      assert.throws(() => run(prod));
    const prod = randomUUID();
    run(prod);
    run(prod, "--check");
    appendFileSync(
      join(cwd, "wrangler.qa.private.toml"),
      '\n[triggers]\ncrons=["*/5 * * * *"]',
    );
    assert.throws(() => run(prod, "--check"));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("05B.2 • timeout do JWKS falha fechado sem repetição automática", async () => {
  let calls = 0,
    aborted = false;
  const verify = accessVerifier(async (_url, init) => {
    calls++;
    return new Promise<Response>((_, reject) => {
      const deadline = setTimeout(() => reject(Error("watchdog")), 5000);
      init?.signal?.addEventListener(
        "abort",
        () => {
          aborted = true;
          clearTimeout(deadline);
          reject(Error("cancelled"));
        },
        { once: true },
      );
    });
  });
  assert.equal(await verify(request(good), env), false);
  assert.equal(aborted, true);
  assert.equal(await verify(request(good), env), false);
  assert.equal(calls, 1);
});

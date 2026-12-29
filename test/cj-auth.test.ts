import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { settings } from "./access-fixtures.mjs";
import { ownerCJ } from "../src/cj-auth.ts";
import { root } from "../src/cj.ts";

let network = 0;
globalThis.fetch = async () => {
  network++;
  throw Error("Network denied");
};
test.after(() => assert.equal(network, 0));
const key = () => randomBytes(32).toString("base64");
const day = 86400000;
const date = (days: number) => new Date(Date.now() + days * day).toISOString();
function setup() {
  const { env, db } = sandbox();
  const e = {
    ...env,
    ...settings().env,
    CJ_API_KEY: randomUUID(),
    CJ_VAULT_KEY: key(),
    CJ_ACCESS_TOKEN: undefined,
    CJ_TOKEN_EXPIRES_AT: undefined,
    CJ_AUTH_ENABLED: "true",
    CJ_DAILY_POINTS: "10",
    CJ_REQUEST_POINTS: "10",
  };
  const pair = {
    accessToken: randomUUID(),
    refreshToken: randomUUID(),
    accessTokenExpiryDate: date(2),
    refreshTokenExpiryDate: date(5),
    email: randomUUID(),
  };
  function clean(value: unknown) {
    const s = JSON.stringify(value);
    for (const secret of [
      pair.accessToken,
      pair.refreshToken,
      pair.email,
      e.CJ_API_KEY,
      e.CJ_VAULT_KEY,
      e.ACCESS_OWNER_EMAIL,
      e.ACCESS_OWNER_SUB,
    ])
      assert.ok(!s.includes(secret));
  }
  return { e, db, pair, clean };
}
const ok = (data: unknown) => Response.json({ result: true, code: 200, data });
async function clock(t: any) {
  const real = Date.now;
  let now = real();
  t.after(() => {
    Date.now = real;
  });
  Date.now = () => now;
  return (v: number) => {
    now += v;
  };
}
test("05B.5 • preparação, concorrência, replay, restauração cifrada e renovação manual após expiração", async (t) => {
  const advance = await clock(t);
  const { e, db, pair, clean } = setup();
  let sends = 0,
    valid = true;
  const send = async (url: any, o: any) => {
    sends++;
    valid &&= o.redirect === "error" && !!o.signal;
    if (sends === 2) {
      valid &&=
        o.method === "GET" &&
        url === root + "product/variant/query?variantSku=CJGJ1734054-Gray" &&
        o.headers["CJ-Access-Token"] === pair.accessToken;
      return ok([
        {
          variantSku: "CJGJ1734054-Gray",
          vid: pair.email,
          variantWeight: 50,
          variantSellPrice: "3.14",
        },
      ]);
    }
    const refresh = sends === 3;
    valid &&=
      o.method === "POST" &&
      url ===
        root +
          "authentication/" +
          (refresh ? "refreshAccessToken" : "getAccessToken") &&
      o.body ===
        JSON.stringify(
          refresh
            ? { refreshToken: pair.refreshToken }
            : { apiKey: e.CJ_API_KEY },
        );
    return ok(
      refresh
        ? {
            ...pair,
            accessToken: randomUUID(),
            refreshToken: randomUUID(),
            accessTokenExpiryDate: date(4),
            refreshTokenExpiryDate: date(6),
          }
        : pair,
    );
  };
  const v = ownerCJ(e, send),
    id = randomUUID();
  const confirm = () => v.change("confirmCJ", id, "issue");
  await assert.rejects(confirm);
  await v.change("prepareCJ", id, "issue");
  await v.change("prepareCJ", id, "issue");
  await assert.rejects(() => v.change("confirmCJ", id, "refresh"));
  assert.equal(sends, 0);
  const replies = await Promise.allSettled([confirm(), confirm()]);
  assert.ok(replies.some((x) => x.status === "fulfilled"));
  clean(replies);
  assert.ok((await confirm()).replayed);
  assert.equal(sends, 1);
  assert.equal((await v.status()).next, null);
  await assert.rejects(() => v.change("prepareCJ", randomUUID(), "refresh"));
  const backup = db.prepare("SELECT * FROM cj_auth").all();
  clean([backup, await v.status()]);
  const restore = sandbox();
  for (const r of backup)
    restore.db
      .prepare(
        "INSERT INTO cj_auth VALUES(" +
          Object.keys(r)
            .map(() => "?")
            .join(",") +
          ")",
      )
      .run(...Object.values(r));
  const copy = ownerCJ(
    { ...e, DB: restore.env.DB, CJ_AUTH_ENABLED: "false" },
    send,
  );
  await assert.rejects(() => copy.variant(randomUUID()));
  advance(1200);
  for (const patch of [
    { CJ_VAULT_KEY: key() },
    { ACCESS_AUD: randomUUID() },
    { CJ_API_KEY: randomUUID() },
    { CJ_READ_ENABLED: "false" },
    { CJ_REQUEST_POINTS: "50" },
    { CJ_DAILY_POINTS: "500" },
  ])
    await assert.rejects(() =>
      ownerCJ({ ...e, ...patch }, send).variant(randomUUID()),
    );
  assert.equal(sends, 1);
  assert.equal((await copy.variant(randomUUID())).price, 314);
  assert.ok((await copy.variant(randomUUID())).cached);
  clean(restore.db.prepare("SELECT * FROM supplier_reads").all());
  advance(3 * day);
  await assert.rejects(() => v.variant(randomUUID()));
  assert.equal((await v.status()).next, "refresh");
  assert.equal(sends, 2);
  const rid = randomUUID();
  await v.change("prepareCJ", rid, "refresh");
  await v.change("confirmCJ", rid, "refresh");
  assert.equal(sends, 3);
  assert.ok(valid);
  assert.ok((await v.status()).ready);
  advance(7 * day);
  assert.equal((await v.status()).next, "issue");
  await assert.rejects(() => v.change("prepareCJ", randomUUID(), "refresh"));
});
test("05B.5 • recusa configuração, isolamento, preparo vencido, adulteração e pausa mesmo após retomada", async (t) => {
  const advance = await clock(t);
  const { e, db } = setup();
  for (const patch of [
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { ACCESS_OWNER_SUB: "" },
    { CJ_AUTH_ENABLED: "false" },
    { CJ_ROTATED: "false" },
    { CJ_API_KEY: "" },
    { CJ_VAULT_KEY: undefined },
    { CJ_VAULT_KEY: Buffer.alloc(32).toString("base64") },
    { CJ_ACCESS_TOKEN: randomUUID() },
  ]) {
    const v = ownerCJ({ ...e, ...patch });
    await assert.rejects(() => v.change("prepareCJ", randomUUID(), "issue"));
  }
  const v = ownerCJ(e);
  const id = randomUUID();
  await v.change("prepareCJ", id, "issue");
  advance(120000);
  await assert.rejects(() => v.change("confirmCJ", id, "issue"));
  const fresh = randomUUID();
  await v.change("prepareCJ", fresh, "issue");
  db.exec("UPDATE cj_auth SET iv=replace(hex(randomblob(8)),' ','')");
  await assert.rejects(() => v.change("confirmCJ", fresh, "issue"), /Cofre/);
  db.exec(
    `INSERT OR REPLACE INTO records VALUES('control','{"paused":true}'); INSERT OR REPLACE INTO records VALUES('control','{"paused":false}')`,
  );
  assert.equal((await v.status()).prepared, null);
  await assert.rejects(() => v.change("confirmCJ", fresh, "issue"));
});
test("05B.5 • pausa durante emissão descarta o par e mantém diário", async () => {
  const { e, db, pair, clean } = setup();
  const v = ownerCJ(e, async () => {
    db.exec(`UPDATE records SET value='{"paused":true}' WHERE name='control'`);
    return ok(pair);
  });
  const id = randomUUID();
  await v.change("prepareCJ", id, "issue");
  await assert.rejects(() => v.change("confirmCJ", id, "issue"));
  const row = db.prepare("SELECT * FROM cj_auth").get();
  assert.equal(row?.state, "failed");
  assert.equal(row?.expires, null);
  clean(row);
});
test("05B.5 • esquema, expiração, tamanho, 401/403/429, suspensão, timeout e falha de gravação sem retry ou vazamento", async (t) => {
  const advance = await clock(t);
  const { e, pair, db, clean } = setup();
  for (const fail of [
    ...[401, 403, 429, 500].map(
      (status) => () => new Response(pair.email, { status }),
    ),
    () => Response.json({ code: 1600014, message: pair.email }),
    () => ok({ ...pair, refreshToken: null }),
    () => ok({ ...pair, accessToken: "x".repeat(1025) }),
    () => ok({ ...pair, accessTokenExpiryDate: date(-1) }),
    () => ok({ ...pair, refreshTokenExpiryDate: "invalid" }),
    () => ok({ ...pair, extra: "x".repeat(16384) }),
    () => {
      throw new DOMException(pair.email, "TimeoutError");
    },
    () => {
      db.exec(
        "CREATE TRIGGER fault BEFORE UPDATE ON cj_auth WHEN NEW.state='complete' BEGIN SELECT RAISE(ABORT,'mock'); END;",
      );
      return ok({
        ...pair,
        accessTokenExpiryDate: date(2),
        refreshTokenExpiryDate: date(5),
      });
    },
  ]) {
    const id = randomUUID();
    let n = 0;
    const v = ownerCJ(e, async () => {
      n++;
      return fail();
    });
    await v.change("prepareCJ", id, "issue");
    for (let i = 0; i < 2; i++)
      await assert.rejects(
        () => v.change("confirmCJ", id, "issue"),
        (err) => {
          clean(String(err));
          return true;
        },
      );
    await assert.rejects(() => v.change("prepareCJ", randomUUID(), "issue"));
    const info = await v.status();
    assert.equal(info.last?.state, "failed");
    assert.equal(n, 1);
    clean([info, db.prepare("SELECT * FROM cj_auth").all()]);
    advance(day + 1);
  }
});
test("05B.5 • renovação recusada não reemite, não substitui o par e não permite leitura expirada", async (t) => {
  const advance = await clock(t);
  const { e, db, pair, clean } = setup();
  let sends = 0;
  const v = ownerCJ(e, async () =>
    ++sends === 1 ? ok(pair) : new Response(pair.email, { status: 401 }),
  );
  const id = randomUUID(),
    rid = randomUUID();
  await v.change("prepareCJ", id, "issue");
  await v.change("confirmCJ", id, "issue");
  advance(3 * day);
  await v.change("prepareCJ", rid, "refresh");
  await assert.rejects(() => v.change("confirmCJ", rid, "refresh"), /recusado/);
  await assert.rejects(() => v.change("prepareCJ", randomUUID(), "issue"));
  await assert.rejects(() => v.variant(randomUUID()));
  const r = await v.status();
  assert.equal(r.ready, false);
  assert.equal(r.next, null);
  assert.equal(r.expires, Date.parse(pair.accessTokenExpiryDate));
  clean([r, db.prepare("SELECT * FROM cj_auth").all()]);
  assert.equal(sends, 2);
});

test("10B • Product Details usa só o cofre, uma reserva inclusive em corrida e nenhum vínculo", async (t) => {
  const advance = await clock(t);
  const { e, pair, db, clean } = setup();
  const v = ownerCJ(e, async () => ok(pair)),
    id = randomUUID();
  await v.change("prepareCJ", id, "issue");
  await v.change("confirmCJ", id, "issue");
  advance(2200);
  const iso = () => new Date(Date.now()).toISOString().slice(0, 10);
  const enabled = {
    ...e,
    CJ_DETAILS_ENABLED: "true",
    CJ_READ_ENABLED: "false",
    CJ_AUTH_ENABLED: "false",
  };
  let calls = 0,
    contract = false;
  const send = async (url: any, init: any) => {
    calls++;
    contract =
      url === root + "product/query?variantSku=CJGJ1734054-Gray" &&
      init.method === "GET" &&
      !init.body &&
      init.headers["CJ-Access-Token"] === pair.accessToken &&
      init.redirect === "error";
    return ok({
      variants: [
        {
          variantSku: "CJGJ1734054-Gray",
          vid: pair.email,
          variantSellPrice: 133,
        },
      ],
      email: pair.email,
    });
  };
  for (const patch of [
    { CJ_DETAILS_ENABLED: undefined },
    { CJ_READ_ENABLED: "true" },
    { CJ_DAILY_POINTS: "20" },
    { CJ_AUTH_ENABLED: "true" },
    { CJ_ROTATED: "false" },
    { CJ_STOCK_ENABLED: "true" },
    { CJ_FREIGHT_ENABLED: "true" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { AGENT_ENV: "prod" },
    { CJ_VAULT_KEY: key() },
  ]) {
    await assert.rejects(() =>
      ownerCJ({ ...enabled, ...patch }, send).probe(randomUUID(), iso()),
    );
  }
  const d = ownerCJ(enabled, send),
    rid = randomUUID();
  await assert.rejects(() => d.probe(rid, "1999-11-11"));
  for (const flag of ["paused", "scheduled"]) {
    db.exec(
      "UPDATE records SET value=json_set(value,'$." +
        flag +
        "',1) WHERE name='control'",
    );
    await assert.rejects(() => d.probe(rid, iso()));
    db.exec(
      "UPDATE records SET value=json_set(value,'$." +
        flag +
        "',json('false')) WHERE name='control'",
    );
  }
  assert.equal(calls, 0);
  const results = await Promise.allSettled([
    d.probe(rid, iso()),
    d.probe(randomUUID(), iso()),
  ]);
  assert.equal(calls, 1);
  assert.ok(contract);
  assert.deepEqual(
    results.filter((r) => r.status === "fulfilled").map((r) => r.value),
    ["match"],
  );
  advance(4000);
  await assert.rejects(() => d.probe(rid, iso()));
  await assert.rejects(() => v.variant(randomUUID()));
  const rows = db.prepare("SELECT * FROM supplier_reads").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].points, 10);
  clean(rows);
  assert.equal(rows[0].summary, '{"result":"match"}');
  assert.equal(db.prepare("SELECT count(*) n FROM cj_links").get()?.n, 0);
  assert.equal(calls, 1);
  advance(day);
  let errors = 0;
  const next = ownerCJ(enabled, async () => {
    errors++;
    return Response.json(
      { code: 1600300, message: pair.email },
      { status: 400 },
    );
  });
  assert.equal(await next.probe(randomUUID(), iso()), "params");
  advance(2100);
  await assert.rejects(() => next.probe(randomUUID(), iso()));
  assert.equal(errors, 1);
  const failed = db
    .prepare("SELECT * FROM supplier_reads WHERE state='failed'")
    .get();
  clean(failed);
  assert.equal(failed?.summary, '{"result":"params"}');
  assert.equal(failed?.points, 10);
  advance(day);
  await assert.rejects(() => next.probe(randomUUID(), iso()));
  assert.equal(errors, 1);
  db.close();
});

test("10B • C4 falha anterior impede sonda em todo o dia UTC, inclusive com outro UUID", async (t) => {
  const advance = await clock(t);
  const { e, pair, db } = setup();
  const v = ownerCJ(e, async () => ok(pair)),
    id = randomUUID();
  await v.change("prepareCJ", id, "issue");
  await v.change("confirmCJ", id, "issue");
  advance(1500);
  const now = Date.now(),
    utc = new Date(now).toISOString().slice(0, 10);
  db.prepare(
    "INSERT INTO supplier_reads VALUES(?,'C4:CN-BR:1:variant',?,10,?,'failed',NULL)",
  ).run(randomUUID(), utc, now - 5000);
  const probe = ownerCJ({
    ...e,
    CJ_DETAILS_ENABLED: "true",
    CJ_READ_ENABLED: "false",
    CJ_AUTH_ENABLED: "false",
  });
  await assert.rejects(() => probe.probe(randomUUID(), utc));
  assert.equal(
    db.prepare("SELECT sum(points) n FROM supplier_reads").get()?.n,
    10,
  );
  db.close();
});

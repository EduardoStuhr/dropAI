import { metered } from "./billing-fixture.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { settings } from "./access-fixtures.mjs";
import { sourceAPI } from "../src/sources/api.ts";
import { records, business, subtotal } from "../src/sources/registry.ts";
import { stockData, freightData, fxRead, day } from "../src/sources/readers.ts";
import { ownerCJ } from "../src/cj-auth.ts";
import { root } from "../src/cj.ts";
import { handle } from "../src/agents/tools.ts";
import { supported, gapAnswers } from "../src/agents/answer.ts";
import { engine } from "../src/engine.ts";
import { quote } from "../src/agents/responses.ts";
import { reviewedMessage } from "./profile-fixtures.ts";
let outbound = 0;
globalThis.fetch = async () => {
  outbound++;
  throw Error("egress denied");
};
test.after(() => assert.equal(outbound, 0));
function setup(t: any) {
  const { env, db } = sandbox();
  let now = Date.parse("2026-12-28T16:00:00Z");
  const real = Date.now;
  t.after(() => {
    Date.now = real;
    db.close();
  });
  Date.now = () => now;
  const e = {
    ...env,
    ...settings().env,
    CJ_API_KEY: randomUUID(),
    CJ_VAULT_KEY: randomBytes(32).toString("base64"),
    CJ_AUTH_ENABLED: "true",
    CJ_ACCESS_TOKEN: undefined,
    CJ_TOKEN_EXPIRES_AT: undefined,
    CJ_DAILY_POINTS: "10",
    CJ_REQUEST_POINTS: "10",
    CJ_LINK_ENABLED: "true",
    CJ_STOCK_ENABLED: "true",
    CJ_FREIGHT_ENABLED: "true",
    CJ_LOGISTICS_REQUEST_POINTS: "10",
    CJ_LOGISTICS_DAILY_POINTS: "20",
    CJ_TOTAL_DAILY_POINTS: "30",
    BCB_READ_ENABLED: "true",
  };
  const vid = randomUUID(),
    token = randomUUID(),
    other = randomUUID(),
    calls: string[] = [];
  const transport = async (url: any, o: any) => {
    calls.push(url);
    assert.equal(o.redirect, "error");
    assert.ok(o.signal);
    const cj = (data: unknown) =>
      Response.json({ code: 200, result: true, message: other, data });
    if (
      url.startsWith("https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?")
    ) {
      assert.equal(o.credentials, "omit");
      assert.deepEqual(Object.keys(o.headers), ["Accept"]);
      return Response.json([{ data: "28/12/2026", valor: "5.1234" }]);
    }
    if (url === root + "authentication/getAccessToken")
      return cj({
        accessToken: token,
        refreshToken: other,
        accessTokenExpiryDate: new Date(now + day).toISOString(),
        refreshTokenExpiryDate: new Date(now + day).toISOString(),
      });
    assert.equal(o.headers["CJ-Access-Token"], token);
    if (url === root + "product/variant/query?variantSku=CJGJ1734054-Gray")
      return cj([
        {
          variantSku: "CJGJ1734054-Gray",
          vid,
          variantSellPrice: "3.14",
          variantWeight: 88,
        },
      ]);
    if (url === root + "product/stock/queryByVid?vid=" + vid)
      return cj([
        { vid, areaId: "4", countryCode: "CN", totalInventoryNum: 0 },
        { vid, areaId: 7, countryCode: "CN", totalInventoryNum: 11 },
      ]);
    assert.equal(url, root + "logistic/freightCalculate");
    assert.equal(o.method, "POST");
    assert.deepEqual(JSON.parse(o.body), {
      startCountryCode: "CN",
      endCountryCode: "BR",
      products: [{ quantity: 1, vid }],
    });
    return cj([
      { logisticPrice: 2.31, logisticName: other },
      { logisticPrice: 3 },
    ]);
  };
  const cmd = (kind: string, parent: string | null = null) => ({
    id: randomUUID(),
    op: "collect",
    kind,
    topic: kind === "fx" ? "BR" : "cabos",
    parent,
    confirm: true,
  });
  const review = (fact: string, version = 0) => ({
    id: randomUUID(),
    op: "review",
    decision: version ? "revoke" : "approve",
    reason: version ? "withdraw" : "checked",
    version,
    fact,
  });
  const run = (b: any, patch = {}, owner = true) =>
    sourceAPI({ ...e, ...patch }, b, owner, transport);
  const ok = async (b: any) => {
    const r = await run(b);
    const v: any = await r.json();
    assert.equal(r.status, 200, JSON.stringify(v));
    return v;
  };
  const approve = async (kind: string, parent: string | null = null) => {
    const { id } = await ok(cmd(kind, parent));
    await ok(review(id));
    return id;
  };
  const setupC4 = async () => {
    const vault = ownerCJ(e, transport),
      id = randomUUID();
    await vault.change("prepareCJ", id, "issue");
    await vault.change("confirmCJ", id, "issue");
    now += 2000;
    await vault.variant(randomUUID());
    now += 2000;
    return approve("variant", await approve("candidate"));
  };
  const tool = (actor: string, name: string, subject: string) =>
    handle(
      e,
      { input_policy: "live-v1", actor, kind: name + ":" + subject },
      {
        type: "function_call",
        call_id: "offline",
        name,
        arguments: JSON.stringify({ subject }),
      },
    );
  return {
    e,
    db,
    cmd,
    review,
    run,
    approve,
    ok,
    setupC4,
    calls,
    tool,
    step: (n: number) => (now += n),
    clean: (s: string) => {
      for (const x of [vid, token, other, e.CJ_API_KEY, e.CJ_VAULT_KEY])
        assert.ok(!s.includes(x));
    },
  };
}
test("05B.12 • titular, escopo, SSRF e tentativas de promover prosa ou fonte falsa", async (t) => {
  const { cmd, run, calls, db } = setup(t);
  const valid = cmd("fx");
  for (const patch of [
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { BCB_READ_ENABLED: "false" },
  ])
    assert.ok(!(await run(valid, patch)).ok);
  assert.equal((await run(valid, {}, false)).status, 403);
  for (const b of [
    { url: "http://169.254.169.254/" },
    { kind: "__proto__" },
    { kind: "toString" },
    { kind: "stock", topic: "mala" },
    { topic: "https://localhost/" },
    { confirmed: true },
    { confirm: false },
    { currency: "USD" },
    { verified: true },
    { evidence: "modelo" },
    { cep: "00000000" },
    { warehouse: 1 },
    { price: 0 },
    { method: "manual" },
  ])
    assert.equal((await run({ ...valid, ...b })).status, 409);
  assert.equal(calls.length, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM source_facts").get()?.n, 0);
});
test("05B.12 • BCB revisão independente do operador, duplicação, versão, decisão terminal e expiração", async (t) => {
  const { e, cmd, ok, run, review, calls, tool, approve, step, db } = setup(t);
  await approve("candidate");
  assert.equal(
    (await tool("ATLAS", "evidence", "cabos")).origin,
    "Sem fonte verificada",
  );
  const b = cmd("fx");
  const r = await Promise.all([run(b), run(cmd("fx"))]);
  assert.equal(r.filter((x) => x.ok).length, 1);
  assert.equal(calls.length, 1);
  assert.ok((await ok(b)).replayed);
  assert.equal((await run({ ...cmd("candidate"), id: b.id })).status, 409);
  assert.equal((await tool("ATLAS", "evidence", "cabos")).date, null);
  const decision = review(b.id);
  await ok(decision);
  assert.ok((await ok(decision)).replayed);
  assert.equal((await run(review(b.id))).status, 409);
  const v: any = await tool("ATLAS", "evidence", "cabos");
  assert.equal(v.references[0].value.rate, 51234);
  assert.equal(v.demand, null);
  assert.ok(
    !supported(
      { kind: "evidence:cabos", input_policy: "live-v1", evidence: v },
      "Alta demanda",
      "sem_prova",
    ),
  );
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  await ok(review(b.id, 1));
  assert.equal((await run(review(b.id))).status, 409);
  assert.equal(business(await records(e), "cabos", "evidence"), null);
  step(31 * day);
  assert.ok((await records(e)).some((r) => r.status === "Expirada"));
});
test("05B.12 • CJ vínculo cifrado, consumo atômico, estoque zero, preço, estimativa, subtotal e cascata", async (t) => {
  const {
    db,
    ok,
    setupC4,
    review,
    tool,
    step,
    cmd,
    approve,
    run,
    calls,
    clean,
  } = setup(t);
  const parent = await setupC4();
  assert.equal((await run(cmd("freight", parent))).status, 409);
  const b = cmd("stock", parent);
  const both = await Promise.all([run(b), run(cmd("stock", parent))]);
  assert.equal(
    both.filter((x) => x.ok).length,
    1,
    JSON.stringify(await ok(null)),
  );
  const stock = (await ok(null)).rows.find((x: any) => x.kind === "stock");
  assert.equal(stock.body.warehouses[0].units, 0);
  assert.equal(
    ((await tool("TITAN", "supplier", "C4")) as any).references.length,
    1,
  );
  await ok(review(stock.id));
  step(2000);
  await approve("freight", parent);
  await approve("fx");
  assert.equal(calls.length, 5);
  const a: any = await tool("APOLLO", "economics", "cabos");
  assert.deepEqual(a.subtotal, {
    usdCents: [545, 614],
    brlCents: [2792, 3146],
  });
  assert.equal(a.contribution, null);
  assert.equal(
    ((await tool("APOLLO", "economics", "mala")) as any).subtotal,
    null,
  );
  const titan: any = await tool("TITAN", "supplier", "C4");
  assert.equal(titan.references.length, 3);
  assert.equal(
    db.prepare("SELECT sum(points) n FROM supplier_reads").get()?.n,
    30,
  );
  clean(
    JSON.stringify([
      a,
      titan,
      await ok(null),
      ...[
        "supplier_reads",
        "cj_links",
        "source_attempts",
        "source_facts",
        "source_reviews",
      ].map((x) => db.prepare("SELECT * FROM " + x).all()),
    ]),
  );
  await ok(review(stock.id, 1));
  assert.equal(
    ((await tool("APOLLO", "economics", "cabos")) as any).subtotal,
    null,
  );
  await ok(review(parent, 1));
  assert.equal(
    (await tool("TITAN", "supplier", "C4")).origin,
    "CJ indisponível",
  );
  step(901000);
  assert.equal((await ok(null)).c4.state, "Expirada");
});
test("05B.12 • sem autorização, pontos ou vínculo íntegro não há chamada logística", async (t) => {
  const { setupC4, run, cmd, db, calls } = setup(t);
  const id = await setupC4();
  for (const patch of [
    { CJ_LINK_ENABLED: "false" },
    { CJ_STOCK_ENABLED: "false" },
    { CJ_TOTAL_DAILY_POINTS: "10" },
    { CJ_LOGISTICS_DAILY_POINTS: "0" },
    { CJ_LOGISTICS_REQUEST_POINTS: "0" },
    { CJ_ROTATED: "false" },
  ])
    assert.equal((await run(cmd("stock", id), patch)).status, 409);
  db.exec("UPDATE cj_links SET sealed='invalid'");
  assert.equal((await run(cmd("stock", id))).status, 409);
  assert.equal(calls.length, 2);
});
test("05B.12 • contratos sem fallback, sem conversão entre moedas incompatíveis", async () => {
  for (const x of [
    [],
    [{ areaId: 1, vid: "v", countryCode: "US", totalInventoryNum: 1 }],
    [{ areaId: 1, vid: "v", countryCode: "CN", storageNum: 0 }],
    [{ areaId: 1, vid: "outro", countryCode: "CN", totalInventoryNum: 2 }],
  ])
    assert.throws(() => stockData(x, "v"));
  for (const x of [
    [],
    [{ logisticPrice: -1 }],
    [{ logisticPrice: 1, currency: "EUR" }],
    [{ logisticPrice: "1.111" }],
  ])
    assert.throws(() => freightData(x));
  assert.deepEqual(freightData([{ logisticPrice: 0 }]), {
    options: 1,
    low: 0,
    high: 0,
  });
  assert.equal(subtotal({ currency: "BRL" }, { currency: "USD" }, null), null);
  const n = Date.parse("2026-12-28T15:00:00Z");
  for (const x of [
    [],
    [{ data: "29/12/2026", valor: "5" }],
    [{ data: "31/11/2026", valor: 1 }],
    [{ data: "20/12/2026", valor: 4 }],
    [{ data: "28/12/2026", valor: 0 }],
    [{ data: "28/12/2026", valor: 4, fake: true }],
  ]) {
    await assert.rejects(() => fxRead(n, async () => Response.json(x)));
  }
  await assert.rejects(() =>
    fxRead(n, async () => Response.redirect("https://example.invalid/")),
  );
});
test("05B.12 • segundo turno ATLAS recebe só projeção válida e revalida após revogação", async (t) => {
  const { e, approve, ok, review, db } = setup(t);
  const fact = await approve("fx");
  const call = (b: any) => engine(e, b, new URLSearchParams(), true);
  const model = "gpt-6-luna",
    prior = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prior;
  });
  for (const revoke of [false, true]) {
    let sent = 0;
    const id = randomUUID();
    const stage = await call({
      op: "stage",
      id,
      actor: "ATLAS",
      mode: "Assistida",
      tool: "evidence",
      subject: "cabos",
      goal: "Verifique o contexto do tema",
    });
    assert.equal(stage.status, 200);
    globalThis.fetch = async (url, o) => {
      assert.equal(String(url), "https://api.openai.com/v1/responses");
      const payload = JSON.parse(String(o!.body));
      sent++;
      const deliver = (output: any) =>
        Response.json({
          status: "completed",
          ...metered(300, 40),
          output: [output],
        });
      if (sent === 1)
        return deliver({
          type: "function_call",
          status: "completed",
          call_id: "test_call",
          name: "evidence",
          arguments: '{"subject":"cabos"}',
        });
      const data = JSON.parse(payload.input.at(-1).output);
      assert.equal(data.references.length, 1);
      assert.equal(data.references[0].value.rate, 51234);
      assert.equal(data.margin, null);
      assert.ok(!JSON.stringify(data).includes(fact));
      const text = gapAnswers({ input_policy: "live-v1" }, data)![0];
      if (revoke) await ok(review(fact, 1));
      return deliver(reviewedMessage(payload, text));
    };
    const r = await call({
      op: "execute",
      id: id + ":0",
      cap: quote("Assistida", model, 800).total,
      model,
    });
    assert.equal(r.status, revoke ? 409 : 200, JSON.stringify(await r.json()));
    assert.equal(sent, 2);
    const task = db
      .prepare("SELECT state,result FROM tasks WHERE run=?")
      .get(id);
    assert.equal(task!.state, revoke ? "Falhou" : "Concluída");
    if (revoke) assert.equal(task!.result, null);
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM ledger WHERE run=? AND charge IS NOT NULL",
        )
        .get(id)?.n,
      2,
    );
  }
});
test("05B.12 • timeout logístico não repete nem devolve a reserva e não divulga corpo", async (t) => {
  const { setupC4, cmd, e, db, step } = setup(t);
  const parent = await setupC4(),
    b = cmd("stock", parent);
  const marker = randomUUID();
  let count = 0;
  const mock = async () => {
    count++;
    throw new Error(marker);
  };
  for (const input of [b, b, cmd("stock", parent)]) {
    const r = await sourceAPI(e, input, true, mock);
    assert.equal(r.status, 409);
    assert.ok(!(await r.text()).includes(marker));
    step(3000);
  }
  assert.equal(count, 1);
  assert.equal(
    db
      .prepare("SELECT sum(points) n FROM supplier_reads WHERE state='failed'")
      .get()?.n,
    10,
  );
  assert.ok(
    !JSON.stringify(db.prepare("SELECT * FROM source_attempts").all()).includes(
      marker,
    ),
  );
});
test("05B.12 • invalidação terminal, indisponibilidade após TTL e falha de forma", async (t) => {
  const { ok, cmd, run, tool, db, review, approve, step } = setup(t);
  const id = await approve("fx");
  step(day + 1);
  assert.equal((await tool("ATLAS", "evidence", "cabos")).date, null);
  assert.equal((await run(review(id, 1))).status, 409);
  const c = cmd("candidate");
  await ok(c);
  await ok({ ...review(c.id), decision: "invalidate", reason: "conflict" });
  assert.equal((await run(review(c.id))).status, 409);
  db.prepare("UPDATE source_facts SET body=? WHERE id=?").run(
    JSON.stringify({ verified: true, price: 44 }),
    c.id,
  );
  assert.ok(!(await ok(null)).rows.some((x: any) => x.id === c.id));
});
test("05B.12 • indicação do titular não produz referência independente mesmo revisada", async (t) => {
  const { approve, cmd, review, run, ok, tool, db } = setup(t);
  const parent = await approve("candidate");
  const b = { ...cmd("operator", parent), date: "2026-12-28", price: 3299 };
  for (const patch of [
    { date: "2026-12-29" },
    { date: "2026-11-31" },
    { date: "2026-12-20" },
    { price: 0 },
    { price: 1.1 },
    { price: "20" },
    { origin: "BCB" },
    { topic: "mala" },
    { url: "https://example.invalid/" },
    { currency: "USD" },
  ])
    assert.equal((await run({ ...b, ...patch })).status, 409);
  await ok(b);
  await ok(review(b.id));
  assert.ok(
    (await ok(null)).rows.some(
      (r: any) => r.kind === "operator" && r.status === "Revisada",
    ),
  );
  assert.equal((await run({ ...b, price: 4300 })).status, 409);
  await approve("fx");
  for (const [actor, name] of [
    ["ATLAS", "evidence"],
    ["MERCURY", "evidence"],
    ["APOLLO", "economics"],
  ]) {
    const output = await tool(actor, name, "cabos");
    assert.doesNotMatch(JSON.stringify(output), /3299|operator/);
    assert.equal((output as any).margin, null);
  }
  db.prepare(
    "UPDATE source_facts SET body=json_set(body,'$.rate',12345) WHERE kind='fx'",
  ).run();
  assert.equal(
    (await tool("ATLAS", "evidence", "cabos")).origin,
    "Sem fonte verificada",
  );
});
test("05B.12 • MERCURY compara SKU exato no retrato aprovado sem inferir identidade ou estoque", async (t) => {
  const { setupC4, tool, db, e } = setup(t);
  const { access, scopes } = await import("../src/shopify.ts");
  const env = { ...e, SHOP_DOMAIN: "isolated.myshopify.com" };
  const run = randomUUID(),
    now = Date.now();
  db.prepare(
    "INSERT INTO shop_runs(store,run,version,started,finished,watermark,stage,state,policy,pages,points) VALUES(?,?,'2026-10',?,?,0,'verify','complete',?,5,39)",
  ).run(env.SHOP_DOMAIN, run, now - 2000, now, JSON.stringify(access(scopes)));
  db.prepare("INSERT INTO shop_active VALUES(?,?)").run(env.SHOP_DOMAIN, run);
  const catalog = () =>
    handle(
      env,
      { input_policy: "live-v1", actor: "MERCURY", kind: "catalog:retrato" },
      {
        type: "function_call",
        call_id: "offline",
        name: "catalog",
        arguments: '{"subject":"retrato"}',
      },
    );
  assert.equal("exactSkuMatches" in (await catalog()), false);
  await setupC4();
  assert.equal(((await catalog()) as any).exactSkuMatches, 0);
  const rows = db.prepare("INSERT INTO shop_rows VALUES(?,?,?,?,?)");
  rows.run(
    env.SHOP_DOMAIN,
    run,
    "products",
    "P",
    JSON.stringify({ id: "P", title: "Fixture" }),
  );
  rows.run(
    env.SHOP_DOMAIN,
    run,
    "variants",
    "V",
    JSON.stringify({
      id: "V",
      product: "P",
      sku: "CJGJ1734054-Gray",
      item: "I",
      price: "1.00",
      tracked: false,
    }),
  );
  const v: any = await catalog();
  assert.equal(v.exactSkuMatches, 1);
  assert.equal(v.identityConfirmed, false);
  assert.equal(v.available, null);
  assert.equal(
    ((await tool("APOLLO", "economics", "cabos")) as any).subtotal,
    null,
  );
});

test("05B.12 • ensaio 0011 sem backfill, transação e reaplicação local", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  const script = (i: number) =>
    readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8");
  for (let i = 1; i <= 10; i++) db.exec(script(i));
  db.exec("INSERT INTO ledger(task,charge) VALUES('fixture',166); BEGIN");
  db.exec(script(11));
  db.exec("ROLLBACK");
  assert.throws(() => db.prepare("SELECT * FROM source_facts"));
  db.exec(script(11));
  db.exec(script(11));
  for (const table of [
    "source_facts",
    "source_attempts",
    "source_reviews",
    "cj_links",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()?.n, 0);
  assert.equal(db.prepare("SELECT charge FROM ledger").get()?.charge, 166);
  assert.equal(
    db.prepare("PRAGMA integrity_check").get()?.integrity_check,
    "ok",
  );
  db.close();
});

test("05B.12 • decisão inválida e diagnóstico arbitrário no banco não são projetados", async (t) => {
  const { approve, db, ok, tool } = setup(t);
  const id = await approve("fx");
  db.prepare("UPDATE source_reviews SET reason='withdraw' WHERE fact=?").run(
    id,
  );
  db.prepare(
    "INSERT INTO source_attempts(id,action,started,state,error) VALUES(?, 'fx:BR:', ?, 'failed', 'texto-injetado')",
  ).run(randomUUID(), Date.now());
  const state = await ok(null);
  assert.equal(state.warnings.length, 1);
  assert.equal(state.rows.length, 0);
  assert.doesNotMatch(JSON.stringify(state), /texto-injetado/);
  assert.equal((await tool("ATLAS", "evidence", "cabos")).date, null);
});

test("08B • C4 reprovada não vira subtotal nem revive ao retirar o parecer ou trocar de candidato", async (t) => {
  const { validationAPI } = await import("../src/validation/api.ts");
  const { e, ok, tool, approve, setupC4, db, step, run, cmd } = setup(t);
  const variant = await setupC4();
  await approve("stock", variant);
  step(2000);
  await approve("freight", variant);
  await approve("fx");
  const get = async () =>
    (await (await validationAPI(e, null, true)).json()).list[0];
  const decide = async (action: string, reason: string) => {
    const c = await get();
    assert.ok(
      (
        await validationAPI(
          e,
          {
            id: randomUUID(),
            candidate: c.id,
            snapshot: c.snapshot,
            version: c.version,
            action,
            reason,
          },
          true,
        )
      ).ok,
    );
  };
  const { report } = await import("../src/readiness/report.ts");
  const audit = async () => (await report(e, false)).areas[5].evidence;
  assert.match(await audit(), /Referência de .* revisada até/);
  const old = (await get()).id;
  assert.ok((await ok(null)).calculation);
  await decide("reject", "identity");
  assert.match(await audit(), /Variante revisada N\/D/);
  assert.equal((await ok(null)).calculation, null);
  assert.equal(
    ((await tool("TITAN", "supplier", "C4")) as any).references,
    undefined,
  );
  await decide("revoke", "withdraw");
  assert.equal((await ok(null)).calculation, null);
  assert.equal(
    ((await tool("TITAN", "supplier", "C4")) as any).references,
    undefined,
  );
  step(31 * day);
  assert.match(await audit(), /Variante revisada N\/D/);
  const next = await approve("candidate");
  assert.notEqual(next, old);
  assert.equal((await get()).id, next);
  assert.equal((await run(cmd("stock", variant))).status, 409);
  assert.equal(
    ((await tool("TITAN", "supplier", "C4")) as any).references,
    undefined,
  );
  assert.equal(
    db.prepare("SELECT count(*) n FROM candidate_checks").get()?.n,
    2,
  );
});

test("08B • um candidato mais recente sem tentativa íntegra não reativa o anterior nem a sua C4", async (t) => {
  const { e, setupC4, tool, db } = setup(t);
  await setupC4();
  assert.ok(((await tool("TITAN", "supplier", "C4")) as any).references.length);
  db.prepare(
    `INSERT INTO source_facts(id,kind,topic,parent,external_id,observed,collected,expires,body,fingerprint,digest)
 SELECT ?,kind,topic,null,null,observed,collected,expires,body,'orphan',digest FROM source_facts WHERE kind='candidate'`,
  ).run(randomUUID());
  assert.equal(
    ((await tool("TITAN", "supplier", "C4")) as any).references,
    undefined,
  );
  assert.equal(business(await records(e), "cabos", "supplier"), null);
});

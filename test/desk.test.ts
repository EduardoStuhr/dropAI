import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { desk, comparison } from "../src/desk/registry.ts";
import {
  sku,
  product,
  domain,
  seedDraft,
  observations,
  save,
  stamp,
} from "./desk-fixture.ts";
import { handle, decodePlan } from "../src/agents/tools.ts";
import { gapAnswers, answerIssue, supported } from "../src/agents/answer.ts";
import { continuation, payload } from "../src/agents/responses.ts";
let calls = 0;
globalThis.fetch = async () => {
  calls++;
  throw Error("denied");
};
test.after(() => assert.equal(calls, 0));
function setup() {
  const { env, db } = sandbox(),
    e = {
      ...env,
      AGENT_ENV: "qa",
      QA_ACCESS_AUTH_ENABLED: "true",
      SHOP_DOMAIN: domain,
    };
  const run = (b: any) => desk(e, b, true);
  const list = async () => (await (await run(null)).json()).list;
  const cmd = (version: number, op: string, props = {}) => ({
    id: randomUUID(),
    sku,
    version,
    op,
    ...props,
  });
  const approve = (share = true) =>
    run(cmd(1, "approve", { checked: true, comparable: true, share }));
  const link = () =>
    run(cmd(2, "link", { product, manual: true, created: stamp() - 60000 }));
  return { e, db, run, list, cmd, approve, link };
}
test("11 • origens canônicas, BRL, rejeição de oferta inventada e idempotência de versão", async () => {
  const { e, db, run, list, cmd, approve } = setup(),
    b = save(),
    x = b.rows[0];
  assert.deepEqual(await list(), []);
  assert.equal((await desk(e, b, false)).status, 403);
  assert.equal((await desk({ ...e, AGENT_ENV: "prod" }, b, true)).status, 403);
  for (const extra of [
    { url: x.url + "?tag=123" },
    { url: x.url + "#x" },
    { url: "https://www.amazon.com.br@localhost/dp/B0000000XX" },
    { url: "https://127.0.0.1/" },
    { currency: "USD" },
    { cents: 0 },
    { cents: 2.2 },
    { observed: Date.now() + 1000000 },
    { observed: 1 },
    { stock: 3 },
    { pii: "private" },
  ])
    assert.equal((await run({ ...b, rows: [{ ...x, ...extra }] })).status, 409);
  assert.equal((await run({ ...b, rows: [x, x] })).status, 409);
  assert.ok((await run(b)).ok);
  assert.ok((await (await run(b)).json()).replayed);
  assert.equal((await run({ ...b, sku: "ZZZ-9" })).status, 409);
  assert.equal(
    (await run(cmd(1, "approve", { share: true, comparable: false }))).status,
    409,
  );
  const result = await Promise.all([approve(), approve()]);
  assert.equal(result.filter((r) => r.ok).length, 1);
  assert.equal((await run({ ...b, id: randomUUID(), version: 2 })).status, 409);
  assert.equal((await run(cmd(2, "publish"))).status, 409);
  db.close();
});
test("11 • DRAFT comprovado, SKU exato único, retrato ativo e saída sem preço de venda ou estoque", async () => {
  const { db, run, list, approve, link, cmd } = setup();
  await run(save());
  await approve();
  assert.equal((await link()).status, 409);
  assert.equal((await list())[0].card, null);
  const f = seedDraft(db);
  for (const patch of [
    { manual: false },
    { product: "54321" },
    { created: Date.now() },
  ])
    assert.equal(
      (
        await run(
          cmd(2, "link", {
            product,
            manual: true,
            created: stamp() - 60000,
            ...patch,
          }),
        )
      ).status,
      409,
    );
  assert.ok((await link()).ok);
  const [entry] = await list();
  assert.equal(entry.card.title, "Objeto do laboratório");
  assert.doesNotMatch(
    JSON.stringify(entry),
    /999\.99|canary|InventoryItem|gid:|inventoryQuantity/,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM shop_rows").get()?.n, 2);
  db.exec(
    "UPDATE shop_rows SET body=json_set(body,'$.status','ACTIVE') WHERE kind='products'",
  );
  assert.equal((await list())[0].card, null);
  db.exec(
    "UPDATE shop_rows SET body=json_set(body,'$.status','DRAFT') WHERE kind='products'",
  );
  f.put("variants", "gid://shopify/ProductVariant/1111", {
    sku: sku.toLowerCase(),
    product: f.gid,
  });
  assert.equal((await list())[0].card, null);
  db.exec(
    "DELETE FROM shop_rows WHERE id LIKE '%1111'; UPDATE shop_runs SET started=started-86400000,finished=finished-86400000",
  );
  assert.equal((await list())[0].card, null);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  assert.equal((await run(save())).status, 409);
  assert.ok((await run(cmd(3, "revoke"))).ok);
  assert.equal((await list())[0].linked, false);
  db.close();
});
test("11 • comparativo manual limitado aos quatro perfis, sem vazamento ou veredito comercial", async () => {
  const { db, e, run, approve, cmd } = setup();
  const b = save();
  await run(b);
  assert.equal(await comparison(e), null);
  await approve();
  const actors = ["ATLAS", "MERCURY", "TITAN", "APOLLO"];
  const plan = decodePlan({
    selection: actors.map((a) => a + ":bench:mesa").join("+"),
  });
  assert.deepEqual(plan[3].after, [0, 1, 2]);
  for (const actor of actors) {
    const t = {
      kind: "bench:mesa",
      actor,
      input_policy: "live-v1",
      mode: "Assistida",
      goal: "Compare os registros de mesa",
    };
    const call = {
      type: "function_call",
      name: "bench",
      call_id: "offline",
      arguments: '{"subject":"mesa"}',
    };
    const v: any = await handle(e, t, call);
    assert.equal(v.market.spread, 50);
    assert.equal(v.market.margin, null);
    assert.equal(v.market.stock, null);
    const body = continuation(payload(t, "gpt-6-luna", 300, []), call, v, t);
    assert.doesNotMatch(JSON.stringify(body), /LAB-31|B0000000XX|shopee\.com/);
    const a = gapAnswers(t, v)![0];
    assert.equal(answerIssue(a), null);
    assert.equal(supported({ ...t, evidence: v }, a, "sem_prova"), true);
    assert.equal(
      supported({ ...t, evidence: v }, "Margem positiva.", "sem_prova"),
      false,
    );
    await assert.rejects(() => handle(e, { ...t, actor: "PIXEL" }, call));
  }
  assert.ok((await run(cmd(2, "reject"))).ok);
  assert.equal(await comparison(e), null);
  db.close();
});
test("11 • foco posterior revogado não reativa o antigo, expiração e consentimento independente", async (t) => {
  const { db, e, run, approve, cmd, list } = setup(),
    now = Date.now();
  t.mock.method(Date, "now", () => now);
  await run(save());
  await approve();
  assert.ok(await comparison(e));
  const other = "LAB-32";
  await run({ ...save(), sku: other });
  await run({
    ...cmd(1, "approve", { checked: true, comparable: true, share: true }),
    sku: other,
  });
  await run({ ...cmd(2, "revoke"), sku: other });
  assert.equal(await comparison(e), null);
  t.mock.method(Date, "now", () => now + 7 * 86400000);
  assert.equal((await list())[1].status, "Expirado");
  assert.equal(await comparison(e), null);
  db.close();
});
for (const method of ["match", "analog", "index"] as const)
  test(
    "11.1 • " +
      method +
      " • duas rodadas interceptadas e quatro agentes, revogação antes e durante a análise",
    (t) => exerciseBench(t, method),
  );

async function exerciseBench(
  t: import("node:test").TestContext,
  method: "match" | "analog" | "index",
) {
  const { engine } = await import("../src/engine.ts");
  const { quote } = await import("../src/agents/responses.ts");
  const { message } = await import("./profile-fixtures.ts");
  const { e, run, cmd, db } = setup();
  const model = "gpt-6-luna",
    prior = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prior;
  });
  let attempts = 0;
  const call = (body: any) => engine(e, body, new URLSearchParams(), true);
  const execute = async (actor: string, withdraw = false) => {
    const id = randomUUID();
    const staged = await call({
      id,
      actor,
      op: "stage",
      mode: "Assistida",
      tool: "bench",
      subject: "mesa",
      goal: "Compare as referências da mesa",
    });
    assert.equal(staged.status, 200);
    let rounds = 0;
    globalThis.fetch = async (url, opts) => {
      assert.equal(String(url), "https://api.openai.com/v1/responses");
      attempts++;
      const emit = (row: any) =>
        Response.json({
          status: "completed",
          usage: { input_tokens: 400, output_tokens: 35 },
          output: [row],
        });
      const body = JSON.parse(String(opts?.body));
      if (++rounds === 1)
        return emit({
          type: "function_call",
          status: "completed",
          name: "bench",
          call_id: "lab_bench",
          arguments: '{"subject":"mesa"}',
        });
      assert.equal(rounds, 2);
      assert.doesNotMatch(
        JSON.stringify(body),
        /LAB-31|B0000000XX|shopee\.com/,
      );
      const m = JSON.parse(body.input.at(-1).output).market;
      assert.equal(m.spread, method === "match" ? 50 : null);
      assert.doesNotMatch(
        JSON.stringify(m),
        /https|sku|variant|revision|product|LAB-31|MLB1000/i,
      );
      if (method !== "match") {
        const answer = body.text.format.schema.properties.answer.enum[0];
        assert.match(answer, /anúncio CJ/);
        assert.match(
          answer,
          method === "index"
            ? /índice não comprova preço/
            : /não tem equivalência confirmada/,
        );
        assert.equal(
          m.observations[1].announcedCents,
          method === "index" ? null : 3490,
        );
      }
      if (withdraw) assert.ok((await run(cmd(2, "revoke"))).ok);
      return emit(
        message(body.text.format.schema.properties.answer.enum[0], "sem_prova"),
      );
    };
    return call({
      id: id + ":0",
      op: "execute",
      model,
      cap: quote("Assistida", model, 800).total,
    });
  };
  assert.equal((await execute("ATLAS")).status, 409);
  assert.equal(attempts, 0);
  assert.ok((await run(method === "match" ? save() : observations(method))).ok);
  assert.ok(
    (
      await run(
        cmd(1, "approve", {
          checked: true,
          share: true,
          comparable: method === "match",
        }),
      )
    ).ok,
  );
  for (const actor of ["ATLAS", "MERCURY", "TITAN", "APOLLO"]) {
    const res = await execute(actor);
    assert.equal(res.status, 200, JSON.stringify(await res.json()));
  }
  assert.equal((await execute("TITAN", true)).status, 409);
  assert.equal((await execute("TITAN")).status, 409);
  assert.equal(attempts, 10);
  assert.equal(
    db.prepare("SELECT count(*) n FROM ledger WHERE charge IS NOT NULL").get()
      ?.n,
    10,
  );
  assert.equal(
    db.prepare("SELECT count(*) n FROM tasks WHERE state='Concluída'").get()?.n,
    4,
  );
  db.close();
}
test("11 • migração 0016 aditiva sem seed, rollback e preservação de tarefas e leituras", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  const migration = (i: number) =>
    db.exec(
      readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"),
    );
  for (let i = 1; i <= 15; i++) migration(i);
  db.prepare(
    "INSERT INTO supplier_reads(id,scope,day,points,started,state) VALUES(?,'synthetic','2001-01-01',10,1,'failed')",
  ).run(randomUUID());
  db.prepare(
    "INSERT INTO tasks(id,run,actor,mode) VALUES(?,?,'ATLAS','Local')",
  ).run(randomUUID(), randomUUID());
  db.exec("BEGIN");
  migration(16);
  db.exec("ROLLBACK");
  assert.throws(() => db.prepare("SELECT * FROM sku_journal").all());
  migration(16);
  migration(16);
  assert.equal(db.prepare("SELECT count(*) n FROM sku_journal").get()?.n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM tasks").get()?.n, 1);
  assert.equal(
    db.prepare("SELECT sum(points) n FROM supplier_reads").get()?.n,
    10,
  );
  assert.equal(
    db.prepare("PRAGMA integrity_check").get()?.integrity_check,
    "ok",
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.close();
});
for (const mode of ["analog", "index"] as const)
  test(
    "11.1 • CJ + " +
      mode +
      " • vínculo manual independente, preço Shopify padrão descartado e retirada",
    async () => {
      const { db, run, list, cmd, link, e } = setup();
      seedDraft(db);
      db.exec(
        "UPDATE shop_rows SET body=json_set(body,'$.price','0.00','$.inventoryQuantity',0) WHERE kind='variants'",
      );
      const body = observations(mode);
      assert.ok((await run(body)).ok);
      assert.ok((await (await run(body)).json()).replayed);
      assert.equal((await run({ ...body, rows: save().rows })).status, 409);
      const decision = cmd(1, "approve", {
        checked: true,
        share: true,
        comparable: false,
      });
      assert.equal((await run({ ...decision, comparable: true })).status, 409);
      assert.equal((await run({ ...decision, checked: false })).status, 409);
      assert.ok((await run(decision)).ok);
      assert.ok((await (await run(decision)).json()).replayed);
      assert.ok((await link()).ok);
      const [p] = await list();
      assert.ok(p.card);
      assert.equal(p.spread, null);
      assert.equal(p.supplier, null);
      assert.doesNotMatch(
        JSON.stringify(p.card),
        /price|inventory|0\.00|stock/i,
      );
      const m = (await comparison(e))!;
      assert.equal(m.apiVerified || m.identityVerified || m.approved, false);
      assert.deepEqual(
        m.observations.map((r) => [
          r.currency,
          r.method,
          r.equivalent,
          r.announcedCents,
        ]),
        [
          ["USD", "página", false, body.rows[0].cents],
          [
            "BRL",
            mode === "analog" ? "página" : "índice",
            false,
            mode === "analog" ? 3490 : null,
          ],
        ],
      );
      for (const v of [
        m.stock,
        m.freight,
        m.deliveredCost,
        m.margin,
        m.demand,
        m.spread,
        m.spreadCurrency,
        m.cost,
      ])
        assert.equal(v, null);
      assert.ok((await run(cmd(3, "revoke"))).ok);
      assert.equal((await list())[0].card, null);
      assert.equal(await comparison(e), null);
      db.close();
    },
  );
test("11.1 • recusa host, caminho, moeda, método e campos fabricados", async () => {
  const { db, run } = setup();
  const body = observations("analog");
  const [cj, r] = body.rows;
  for (const row of [
    { ...cj, url: cj.url.replace("https://", "http://") },
    { ...cj, url: cj.url.replace(".com/", ".com.evil/") },
    { ...cj, url: cj.url.replace("https://", "https://x@") },
    { ...cj, url: cj.url.replace("https://", "https://www.") },
    { ...cj, url: cj.url.replace("-p-", "-p-0") },
    { ...cj, mode: "match" },
    { ...cj, currency: "BRL" },
    { ...cj, cents: null },
    { ...cj, vid: "1" },
    { ...r, url: r.url + "?tag=x" },
    { ...r, url: r.url + "#x" },
    { ...r, currency: "USD" },
    { ...r, mode: "listing" },
    { ...r, mode: "index", sales: 10000 },
    { ...r, equivalent: true },
    { ...r, mode: ["match"] },
  ])
    assert.equal((await run({ ...body, rows: [row] })).status, 409);
  assert.equal(
    (await run({ ...body, rows: [cj, observations("index").rows[0]] })).status,
    409,
  );
  db.close();
});
test("11.1 • sem atestado específico ou com índice, o varejo não produz diferença. CJ fica fora mesmo com duas páginas conferidas", async () => {
  for (const kind of ["declined", "index", "analog", "listing", "legacy"]) {
    const { db, e, run, cmd, list } = setup();
    const body = save();
    const [cj, analog] = observations("analog").rows;
    const rows =
      kind === "legacy"
        ? body.rows.map(({ mode, ...r }) => r)
        : kind === "index"
          ? [body.rows[0], observations("index").rows[1]]
          : kind === "analog"
            ? [body.rows[0], analog]
            : [...body.rows, cj];
    assert.ok((await run({ ...body, rows })).ok);
    const decision = cmd(1, "approve", {
      share: true,
      comparable: true,
      ...(kind === "legacy" ? {} : { checked: true }),
    });
    if (kind === "index" || kind === "analog")
      assert.equal((await run(decision)).status, 409);
    assert.ok(
      (
        await run({
          ...decision,
          comparable: kind === "listing" || kind === "legacy",
        })
      ).ok,
    );
    const delta = kind === "listing" ? 50 : null;
    assert.equal((await list())[0].spread, delta);
    const m = (await comparison(e))!;
    assert.equal(m.spread, delta);
    if (kind === "legacy")
      assert.ok(
        m.observations.every((x) => !x.equivalent && x.announcedCents === null),
      );
    assert.ok((await run(cmd(2, "reject"))).ok);
    assert.equal((await list())[0].spread, null);
    assert.equal(await comparison(e), null);
    db.close();
  }
});

test("11.5 • leitura privada do estoque falha fechada, política e idade sem liberar vendas", async () => {
  const { db, run, list, approve, link } = setup();
  try {
    const { run: catalog } = seedDraft(db);
    assert.ok((await run(save())).ok);
    assert.ok((await approve()).ok);
    assert.ok((await link()).ok);
    let [entry] = await list();
    assert.equal(entry.stockGate.configurationObserved, true);
    assert.equal(entry.stockGate.blocked, true);
    assert.equal(entry.stockGate.release, false);
    for (const [change, reason] of [
      ["json_set(body,'$.inventoryPolicy','CONTINUE')", "Política permite"],
      ["json_set(body,'$.inventoryQuantity',0)", "não positivo"],
      ["json_set(body,'$.inventoryQuantity',-5)", "não positivo"],
      ["json_set(body,'$.inventoryQuantity',json('true'))", "não confirmado"],
      ["json_set(body,'$.tracked',json('false'))", "Rastreamento"],
      ["json_remove(body,'$.inventoryPolicy')", "não observada"],
    ]) {
      db.exec(
        "UPDATE shop_rows SET body=json_set(body,'$.inventoryPolicy','DENY','$.inventoryQuantity',42,'$.tracked',json('true')) WHERE kind='variants'",
      );
      db.exec("UPDATE shop_rows SET body=" + change + " WHERE kind='variants'");
      [entry] = await list();
      assert.equal(entry.stockGate.configurationObserved, false);
      assert.ok(
        entry.stockGate.reasons.some((x: string) => x.includes(reason)),
      );
      assert.equal(entry.stockGate.blocked, true);
      assert.ok(entry.card);
      assert.equal(entry.stockGate.checkoutVerified, false);
    }
    db.exec(
      "UPDATE shop_rows SET body=json_set(body,'$.inventoryPolicy','DENY','$.inventoryQuantity',42,'$.tracked',json('true')) WHERE kind='variants'",
    );
    db.prepare("INSERT INTO events(id,topic) VALUES(?,?)").run(
      domain + "|fixture",
      "inventory_levels/update",
    );
    [entry] = await list();
    assert.equal(entry.stockGate.configurationObserved, false);
    assert.match(entry.stockGate.reasons[0], /Mudanças/);
    db.prepare("UPDATE events SET synced=1 WHERE id=?").run(
      domain + "|fixture",
    );
    db.prepare("UPDATE shop_runs SET started=? WHERE run=?").run(
      Date.now() - 16 * 60 * 1000,
      catalog,
    );
    [entry] = await list();
    assert.equal(entry.stockGate.configurationObserved, false);
    assert.match(entry.stockGate.reasons[0], /vencido/);
    assert.equal(entry.stockGate.release, false);
    assert.equal(entry.stockGate.supplierStockVerified, false);
  } finally {
    db.close();
  }
});

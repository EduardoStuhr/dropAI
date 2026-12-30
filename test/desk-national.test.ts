import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { desk, comparison } from "../src/desk/registry.ts";
import {
  nationalFixture,
  save,
  observations,
  sku,
  domain,
  stamp,
  seedDraft,
  product,
} from "./desk-fixture.ts";
import { handle } from "../src/agents/tools.ts";
import { gapAnswers, answerIssue, supported } from "../src/agents/answer.ts";
import { payload, continuation, quote } from "../src/agents/responses.ts";
import { engine } from "../src/engine.ts";
import { reviewedMessage } from "./profile-fixtures.ts";

let network = 0;
globalThis.fetch = async () => {
  network++;
  throw Error("denied");
};
test.after(() => assert.equal(network, 0));
function setup(t: import("node:test").TestContext) {
  const { env, db } = sandbox();
  const e = {
    ...env,
    AGENT_ENV: "qa",
    QA_ACCESS_AUTH_ENABLED: "true",
    SHOP_DOMAIN: domain,
  };
  t.after(() => db.close());
  const run = (b: any) => desk(e, b, true);
  const cmd = (version: number, op: string, extra = {}) => ({
    id: randomUUID(),
    sku,
    version,
    op,
    ...extra,
  });
  const approve = (share = true) =>
    run(cmd(1, "approve", { share, checked: true, comparable: false }));
  const inspect = async () => (await (await run(null)).json()).list[0];
  return { e, db, run, cmd, approve, inspect };
}

test("11.2 • anúncios nacionais, estoque sem prova, cotação pública, preço e custo parcial em BRL", async (t) => {
  const { e, db, run, cmd, inspect, approve } = setup(t);
  const f = nationalFixture();
  assert.ok((await run(f)).ok);
  assert.ok((await (await run(f)).json()).replayed);
  assert.equal(await comparison(e), null);
  const p = await inspect();
  assert.equal(p.supplier, null);
  assert.equal(p.spread, null);
  assert.deepEqual(
    p.rows.map((r: any) => r.market),
    ["C7 Drop", "Droyp", "Magalu"],
  );
  const s = p.rows[0].nationalSummary;
  assert.equal(s.partialDeliveredCents, 2337); // 1372 + 915 + 0 + 50 only
  assert.equal(s.incomplete, true);
  assert.equal(s.shipmentVerified, false);
  assert.equal(s.stockConfirmed, false);
  assert.equal(s.approval, "NO-GO");
  assert.ok(s.missing.includes("emissão fiscal"));
  assert.ok(s.missing.includes("alocação mensal"));
  assert.ok(s.missing.includes("tributos"));
  assert.ok(s.percentageNotApplied && s.excludesSubscription);
  assert.equal(p.rows[1].nationalSummary.partialDeliveredCents, null);
  assert.equal(p.rows[1].national.stockUnits, null);
  assert.equal(
    (
      await run(
        cmd(1, "approve", { share: true, checked: true, comparable: true }),
      )
    ).status,
    409,
  );
  assert.ok((await approve()).ok);
  const m = (await comparison(e))!;
  assert.equal(m.observations[0].source, "anúncio nacional");
  assert.equal(m.observations[0].national?.partialDeliveredCents, 2337);
  assert.equal(m.observations[0].national?.identity, "EAN e NCM pendentes");
  assert.equal(m.observations[0].national?.stockUnits, 17);
  assert.equal(m.observations[0].national?.invoiceRateBps, 275);
  assert.equal(m.observations[1].national?.subscriptionCents, 1234);
  assert.ok(m.observations.every((r) => !r.equivalent));
  assert.equal(m.stock, null);
  assert.equal(m.freight, null);
  assert.equal(m.deliveredCost, null);
  assert.equal(m.cost, null);
  assert.equal(m.margin, null);
  assert.equal(m.demand, null);
  assert.equal(m.approved, false);
  assert.equal(m.identityVerified, false);
  assert.equal(m.apiVerified, false);
  assert.doesNotMatch(
    JSON.stringify(m),
    /https|\.com|LAB-31|9990000000001|objeto-laboratorio|[Cc][Pp][Ff]|\bcep\b/,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM supplier_reads").get()?.n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM ledger").get()?.n, 0);
  for (const actor of ["ATLAS", "MERCURY", "TITAN", "APOLLO"]) {
    const task = {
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
    const v = await handle(e, task, call);
    const body = continuation(
      payload(task, "gpt-6-luna", 300, []),
      call,
      v,
      task,
    );
    assert.doesNotMatch(
      JSON.stringify(body),
      /LAB-31|9990000000001|objeto-laboratorio|c7drop\.com|droyp\.com/,
    );
    const a = gapAnswers(task, v)![0];
    assert.match(a, /anúncios nacionais/);
    assert.equal(answerIssue(a), null);
    assert.equal(supported({ ...task, evidence: v }, a, "sem_prova"), true);
    assert.equal(
      supported(
        { ...task, evidence: v },
        "Estoque e margem confirmados.",
        "sem_prova",
      ),
      false,
    );
    assert.equal(supported({ ...task, evidence: v }, a, "favorável"), false);
  }
  assert.ok((await run(cmd(2, "revoke"))).ok);
  assert.equal(await comparison(e), null);
});

test("11.2 • rejeita domínios alternativos, PII, método, moeda, valores e cotação sem contexto", async (t) => {
  const { db, run } = setup(t);
  const f = nationalFixture(),
    row = f.rows[0],
    n = row.national!;
  for (const patch of [
    { url: "https://c7drop.com.br/produto/lab-x" },
    { url: "https://www.c7drop.com.br/loja" },
    { url: row.url + "?cep=00000000" },
    { url: row.url + "#fragment" },
    { url: row.url.replace(".com.br/", ".com.br.evil/") },
    { url: row.url.replace("https://", "https://x@") },
    { url: "https://www.droyp.com.br/produtos/9990000000001" },
    { url: "https://droyp.com.br/produtos/9990000000001/extra" },
    { url: "https://afiliados.droyp.com.br/produtos/9990000000001" },
    { url: row.url.replace("https", "http") },
    { mode: "listing" },
    { mode: "analog" },
    { currency: "USD" },
    { cents: -1 },
    { national: null },
    { national: { ...n, cep: "00000000" } },
    { national: { ...n, customerId: "LAB-C-1" } },
    { national: { ...n, quoteUF: "BR" } },
    { national: { ...n, quoteUF: null } },
    { national: { ...n, businessDays: 0 } },
    { national: { ...n, businessDays: 366 } },
    { national: { ...n, freightCents: -1 } },
    { national: { ...n, freightCents: 1.2 } },
    { national: { ...n, freightCents: "915" } },
    { national: { ...n, serviceFeeCents: 10000001 } },
    { national: { ...n, invoiceRateBps: 10001 } },
    { national: { ...n, stockUnits: 0 } },
    { national: { ...n, stockUnits: 1.5 } },
    { national: { ...n, availability: "confirmed" } },
    { national: { ...n, invoice: "verified" } },
    { national: { ...n, packaging: "free text" } },
    { national: { ...n, shipmentVerified: true } },
  ]) {
    // Fixture-local test quota reset isolates validation from request-cap behavior.
    db.exec("DELETE FROM quota WHERE k LIKE 'sku/write/%'");
    assert.equal(
      (await run({ ...f, rows: [{ ...row, ...patch }] })).status,
      409,
      JSON.stringify(patch),
    );
  }
  assert.equal(
    (await run({ ...f, rows: [row, { ...row, url: row.url + "-2" }] })).status,
    409,
  );
  assert.equal(
    (
      await run({
        ...f,
        rows: [
          {
            ...observations("analog").rows[0],
            mode: "national",
            currency: "BRL",
            national: n,
          },
        ],
      })
    ).status,
    409,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM sku_journal").get()?.n, 0);
});

test("11.2 • zero explícito, preço ausente, frete ausente, taxas absolutas vs percentual e método de varejo", async (t) => {
  const { e, run, inspect, cmd, approve } = setup(t);
  const f = nationalFixture(),
    row = f.rows[0],
    droyp = f.rows[1];
  const zero = {
    ...row,
    national: {
      ...row.national,
      availability: "unavailable",
      stockUnits: 0,
      freightCents: 0,
      invoiceFeeCents: 39,
      subscriptionCents: 5000,
    },
  };
  const nd = { ...droyp, cents: null };
  assert.ok((await run({ ...f, rows: [zero, nd] })).ok);
  assert.equal(
    (await inspect()).rows[0].nationalSummary.partialDeliveredCents,
    1461,
  );
  assert.equal(
    (await inspect()).rows[1].nationalSummary.partialDeliveredCents,
    null,
  );
  assert.ok((await inspect()).rows[1].nationalSummary.missing.includes("item"));
  assert.ok((await approve()).ok);
  assert.equal((await comparison(e))?.stock, null);
  // Old row can still be loaded, refreshed and revoked; reviewed price spread only from equivalent retail.
  assert.ok(
    (
      await run({
        ...save(),
        id: randomUUID(),
        version: 2,
        rows: [...save().rows, row],
      })
    ).ok,
  );
  assert.equal(await comparison(e), null);
  assert.ok(
    (
      await run(
        cmd(3, "approve", { share: true, checked: true, comparable: true }),
      )
    ).ok,
  );
  assert.equal((await comparison(e))?.spread, 50);
  assert.equal((await comparison(e))?.observations[2].equivalent, false);
  assert.ok((await run(cmd(4, "revoke"))).ok);
  assert.equal(await comparison(e), null);
});

test("11.2 • quatro agentes em duas rodadas interceptadas, retirada, pausa, DRAFT independente", async (t) => {
  const { e, db, run, cmd, inspect, approve } = setup(t);
  const prior = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prior;
  });
  const model = "gpt-6-luna";
  const f = nationalFixture();
  assert.ok((await run(f)).ok);
  assert.ok((await approve()).ok);
  seedDraft(db);
  assert.ok(
    (
      await run(
        cmd(2, "link", { product, manual: true, created: stamp() - 60000 }),
      )
    ).ok,
  );
  assert.ok((await inspect()).card);
  assert.equal((await inspect()).supplier, null);
  const call = (b: any) => engine(e, b, new URLSearchParams(), true);
  let intercepted = 0;
  for (const actor of ["ATLAS", "MERCURY", "TITAN", "APOLLO"]) {
    const id = randomUUID();
    assert.equal(
      (
        await call({
          id,
          actor,
          op: "stage",
          mode: "Assistida",
          tool: "bench",
          subject: "mesa",
          goal:
            actor === "MERCURY"
              ? "Avalie a identidade do candidato nacional de mesa, as lacunas de estoque e custo entregue e as condições de devolução."
              : "Compare as referências da mesa",
        })
      ).status,
      200,
    );
    let rounds = 0;
    globalThis.fetch = async (url, opts) => {
      assert.equal(String(url), "https://api.openai.com/v1/responses");
      intercepted++;
      const emit = (row: any) =>
        Response.json({
          status: "completed",
          usage: { input_tokens: 400, output_tokens: 35 },
          output: [row],
        });
      if (++rounds === 1)
        return emit({
          type: "function_call",
          status: "completed",
          name: "bench",
          call_id: "lab_bench",
          arguments: '{"subject":"mesa"}',
        });
      assert.equal(rounds, 2);
      const body = JSON.parse(String(opts?.body));
      assert.doesNotMatch(
        JSON.stringify(body),
        /LAB-31|9990000000001|objeto-laboratorio|c7drop\.com|droyp\.com/,
      );
      const m = JSON.parse(body.input.at(-1).output).market;
      assert.equal(m.observations[0].national.partialDeliveredCents, 2337);
      assert.equal(m.stock, null);
      assert.equal(m.margin, null);
      assert.equal(m.approved, false);
      return emit(reviewedMessage(body));
    };
    const r = await call({
      id: id + ":0",
      op: "execute",
      model,
      cap: quote("Assistida", model, 800).total,
    });
    assert.equal(r.status, 200, JSON.stringify(await r.json()));
    if (actor === "MERCURY") {
      const row = db
        .prepare("SELECT result FROM tasks WHERE id=?")
        .get(id + ":0")!;
      const result = JSON.parse(String(row.result));
      assert.equal(result.verdict, "sem_prova");
      assert.equal(result.items[0].market.stock, null);
      assert.deepEqual(
        result.analysis.checks.map((c: any) => c.topic),
        ["identidade", "estoque", "custo", "devolucao"],
      );
      assert.equal(
        db
          .prepare(
            "SELECT COUNT(*) n FROM memory WHERE body LIKE '%reservável%' OR body LIKE '%política de devolução%'",
          )
          .get()?.n,
        0,
      );
    }
  }
  assert.equal(intercepted, 8);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  assert.equal(
    (await run({ ...f, id: randomUUID(), version: 3, rows: [f.rows[1]] }))
      .status,
    409,
  );
  assert.ok((await run(cmd(3, "revoke"))).ok);
  assert.equal(await comparison(e), null);
  assert.equal((await inspect()).card, null);
});

test("11.2 • observação nacional expirada, consentimento retirado entre rodadas e foco não reativado", async (t) => {
  const { e, db, run, cmd, approve, inspect } = setup(t);
  const actual = Date.now();
  t.mock.method(Date, "now", () => actual);
  const f = nationalFixture();
  assert.ok((await run(f)).ok);
  assert.ok((await approve()).ok);
  const prior = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prior;
  });
  const id = randomUUID(),
    model = "gpt-6-luna";
  const call = (b: any) => engine(e, b, new URLSearchParams(), true);
  assert.equal(
    (
      await call({
        id,
        actor: "ATLAS",
        op: "stage",
        mode: "Assistida",
        tool: "bench",
        subject: "mesa",
        goal: "Compare as referências da mesa",
      })
    ).status,
    200,
  );
  let rounds = 0;
  globalThis.fetch = async (url, opts) => {
    assert.equal(String(url), "https://api.openai.com/v1/responses");
    const emit = (row: any) =>
      Response.json({
        status: "completed",
        usage: { input_tokens: 400, output_tokens: 35 },
        output: [row],
      });
    if (++rounds === 1)
      return emit({
        type: "function_call",
        status: "completed",
        name: "bench",
        call_id: "lab_bench",
        arguments: '{"subject":"mesa"}',
      });
    const body = JSON.parse(String(opts?.body));
    assert.ok((await run(cmd(2, "revoke"))).ok);
    return emit(reviewedMessage(body));
  };
  const res = await call({
    id: id + ":0",
    op: "execute",
    model,
    cap: quote("Assistida", model, 800).total,
  });
  assert.equal(res.status, 409);
  assert.equal(rounds, 2);
  assert.equal(await comparison(e), null);
  assert.equal(
    db.prepare("SELECT count(*) n FROM tasks WHERE state='Concluída'").get()?.n,
    0,
  );
  const refreshed = {
    ...f,
    id: randomUUID(),
    version: 3,
    rows: f.rows.map((r) => ({ ...r, observed: actual - 1 })),
  };
  assert.ok((await run(refreshed)).ok);
  assert.ok(
    (
      await run(
        cmd(4, "approve", { share: true, checked: true, comparable: false }),
      )
    ).ok,
  );
  assert.ok(await comparison(e));
  t.mock.method(Date, "now", () => actual + 7 * 86400000);
  assert.equal(await comparison(e), null);
  assert.equal((await inspect()).status, "Expirado");
});

test("Validação local · SKU, URL exata, revisão compartilhada e retrato ativo sem promoção", async (t) => {
  const { e, db, run, cmd, approve } = setup(t);
  const { researchReference } = await import("../src/desk/registry.ts");
  const f = nationalFixture(),
    url = f.rows[0].url;
  seedDraft(db);
  assert.ok((await run(f)).ok);
  assert.equal(await researchReference(e), null);
  assert.ok((await approve()).ok);
  const ref = (await researchReference(e))!;
  assert.equal(ref(sku.toLowerCase(), url), null);
  assert.equal(ref(sku, url + "?x"), null);
  assert.equal(ref(sku, url)?.draftAt, null);
  assert.equal(ref(sku, url)?.method, "national");
  assert.ok(
    (
      await run(
        cmd(2, "link", { product, created: stamp() - 60000, manual: true }),
      )
    ).ok,
  );
  const check = async () => (await researchReference(e))!(sku, url);
  const linked = await check();
  assert.ok(linked?.draftAt);
  assert.doesNotMatch(
    JSON.stringify(linked),
    /https|gid:|canary|Objeto|inventory|stock|LAB-/,
  );
  db.exec(
    "INSERT INTO events(id,topic,synced) VALUES('isolated.myshopify.com|event','inventory_levels/update',0)",
  );
  assert.equal((await check())?.draftAt, null);
  assert.ok((await run(cmd(3, "revoke"))).ok);
  assert.equal(await researchReference(e), null);
});

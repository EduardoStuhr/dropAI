import { decide } from "../src/academy/rules.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { key, gates, command, guboTransport } from "./gubo-fixture.ts";
import { operations } from "../src/operations/api.ts";
import { guboRead } from "../src/operations/gubo.ts";
function lab() {
  const { env, db } = sandbox();
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('false'),'$.scheduled',json('false')) WHERE name='control'",
  );
  return { db, e: { ...env, ...gates, GUBO_TEST_API_KEY: key() } };
}
test("Gubo sandbox via private checklist: only approved scope and one page, no commercial evidence", async () => {
  const { e, db } = lab();
  try {
    const { send, calls } = guboTransport(e.GUBO_TEST_API_KEY);
    const before = (await (
      await operations(e, null, true, send)
    ).json()) as any;
    assert.equal(before.gubo.configured, true);
    assert.equal(before.gubo.connected, false);
    assert.equal(before.orders, null);
    const cmd = command("freight_unavailable");
    const res = await operations(e, cmd, true, send);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const raw = await res.text(),
      v = JSON.parse(raw);
    assert.deepEqual(calls, [
      "/conexao",
      "/catalogo/variantes?limite=10",
      "/fretes/cotacoes",
    ]);
    assert.equal(v.verifiedTestMode, true);
    assert.deepEqual(decide("TITAN", { sandbox: v }), [
      "block",
      "freight",
      "TITAN",
    ]);
    assert.equal(v.providerCalls, 3);
    assert.equal(v.catalog.rows[0].standardSku, "LAB-PT-M");
    assert.equal(v.catalog.rows[0].referenceCents, 1234);
    assert.equal(v.catalog.stockUnits, null);
    assert.equal(v.catalog.reservationVerified, false);
    assert.equal(v.catalog.commercialEvidence, false);
    assert.deepEqual(v.quote, {
      status: "Frete indisponível · cenário documentado",
      simulated: true,
      options: 0,
    });
    for (const k of [
      "production",
      "transaction",
      "contract",
      "tax",
      "purchase",
      "supplierOrder",
      "dispatch",
      "revenue",
    ])
      assert.equal(v[k], false);
    for (const x of [
      e.GUBO_TEST_API_KEY,
      "PRIVATE_SKU",
      "PRIVATE_CANARY",
      "PRIVATE_QUOTE",
      "fixture@example.invalid",
      "00000-100",
    ])
      assert.ok(!raw.includes(x));
    assert.equal((await operations(e, cmd, true, send)).status, 429);
    assert.equal(calls.length, 3);
    for (const table of [
      "tasks",
      "ledger",
      "supplier_reads",
      "shop_runs",
      "demo_runs",
      "procedure_reviews",
      "activity",
      "approvals",
    ])
      assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()!.n, 0);
    const after = (await (await operations(e, null, true, send)).json()) as any;
    assert.equal(after.gubo.current, null);
    assert.equal(after.gubo.connected, false);
  } finally {
    db.close();
  }
});
test("Gubo rejects live keys, production, gates, scope excess, non-sandbox responses and arbitrary input", async () => {
  const cases: any[] = [
    { patch: { GUBO_SANDBOX_ENABLED: "false" } },
    { patch: { GUBO_SCOPE_CONFIRMED: "false" } },
    { patch: { AGENT_ENV: "prod" } },
    { patch: { GUBO_TEST_API_KEY: "gubo_live_" + key() } },
    { owner: false },
    { body: { cep: "12345-678" } },
    { body: { scenario: "orders" } },
    { body: { sku: "LAB-PT-M" } },
    { pause: "paused" },
    { pause: "scheduled" },
    { options: { mode: "producao" }, n: 1 },
    { options: { badHeader: "connection" }, n: 1 },
    { options: { scopes: ["catalogo:ler", "pedidos:criar"] }, n: 1 },
    { options: { scopes: ["catalogo:ler"] }, n: 1 },
    { options: { scopes: ["catalogo:ler", "catalogo:ler"] }, n: 1 },
    { options: { badHeader: "catalog" }, n: 2 },
    { options: { duplicate: true }, n: 2 },
    {
      options: { variant: (v: any) => (v.sku_padrao = "999999999-PT-M") },
      n: 2,
    },
    {
      options: { variant: (v: any) => (v.preco_unitario_centavos = -1) },
      n: 2,
    },
    { options: { badHeader: "quote" }, n: 3 },
    { options: { quote: (q: any) => (q.simulada = false) }, n: 3 },
    { options: { quote: (q: any) => (q.cep = "01310-100") }, n: 3 },
    { options: { quote: (q: any) => (q.itens[0].quantidade = 2) }, n: 3 },
    {
      options: { quote: (q: any) => (q.opcoes = [{ preco_centavos: 100 }]) },
      n: 3,
    },
    {
      options: {
        quote: (q: any) =>
          (q.valida_ate = new Date(Date.now() - 1).toISOString()),
      },
      n: 3,
    },
  ];
  for (const c of cases) {
    const { db, e } = lab();
    try {
      Object.assign(e, c.patch ?? {});
      if (c.pause)
        db.exec(
          "UPDATE records SET value=json_set(value,'$." +
            c.pause +
            "',json('true')) WHERE name='control'",
        );
      const { send, calls } = guboTransport(e.GUBO_TEST_API_KEY, c.options);
      const r = await guboRead(
        e,
        { ...command("freight_unavailable"), ...c.body },
        c.owner ?? true,
        send,
      );
      assert.ok(!r.ok);
      assert.equal(calls.length, c.n ?? 0);
      assert.ok(!(await r.text()).includes("PRIVATE"));
    } finally {
      db.close();
    }
  }
});
test("Gubo no variant, pending without polling, pause mid-flight and quota", async () => {
  for (const options of [
    { empty: true, n: 2 },
    { unavailable: true, n: 2 },
    { pending: true, location: true, n: 3 },
  ]) {
    const { db, e } = lab();
    try {
      const { send, calls } = guboTransport(e.GUBO_TEST_API_KEY, options);
      const v = (await (
        await guboRead(e, command("freight_unavailable"), true, send)
      ).json()) as any;
      assert.equal(v.quote.options, null);
      if (options.empty)
        assert.deepEqual(decide("TITAN", { sandbox: v }), [
          "check",
          "empty",
          "Titular",
        ]);
      assert.equal(v.providerCalls, options.n);
      assert.equal(calls.length, options.n);
      assert.equal(v.supplierOrder, false);
      if (options.pending) assert.match(v.quote.status, /sem polling/);
    } finally {
      db.close();
    }
  }
  const a = lab();
  try {
    const { send, calls } = guboTransport(a.e.GUBO_TEST_API_KEY, {
      afterConnection: () =>
        a.db.exec(
          "UPDATE records SET value=json_set(value,'$.paused',json('true')) WHERE name='control'",
        ),
    });
    assert.equal((await guboRead(a.e, command(), true, send)).status, 409);
    assert.equal(calls.length, 1);
  } finally {
    a.db.close();
  }
  const { db, e } = lab(),
    original = Date.now;
  let now = Date.now();
  Date.now = () => now;
  try {
    const { send, calls } = guboTransport(e.GUBO_TEST_API_KEY, {
      scopes: ["catalogo:ler"],
    });
    for (let i = 0; i < 3; i++) {
      assert.equal((await guboRead(e, command(), true, send)).status, 200);
      now += 61000;
    }
    assert.equal((await guboRead(e, command(), true, send)).status, 429);
    assert.equal(calls.length, 6);
  } finally {
    Date.now = original;
    db.close();
  }
});

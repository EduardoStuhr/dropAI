import { test } from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import {
  command,
  credentials,
  fixture,
  gates,
  transport,
} from "./order-read-fixture.ts";
import { operations } from "../src/operations/api.ts";
import { orderRead, recentOrders } from "../src/operations/orders-read.ts";
function isolated() {
  const { env, db } = sandbox();
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('false'),'$.scheduled',json('false')) WHERE name='control'",
  );
  return { db, e: { ...env, ...credentials(), ...gates } };
}
test("orders read explicitly excludes tests and treats ordinary paid as indeterminate", async () => {
  const { e, db } = isolated(),
    { send, calls, token } = transport(e);
  try {
    const state = (await (await operations(e, null, true, send)).json()) as any;
    assert.deepEqual(state.orderRead, {
      configured: true,
      current: null,
      automatic: false,
    });
    assert.equal(state.orders, null);
    const cmd = command();
    const res = await operations(e, cmd, true, send);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const serialized = await res.text(),
      data = JSON.parse(serialized);
    assert.deepEqual(calls, ["grant", "scope", "orders"]);
    assert.equal(data.verdict, "NO-GO");
    assert.equal(data.revenue, null);
    assert.equal(data.dispatch, false);
    for (const row of data.rows) {
      assert.match(row.ref, /^ord-[a-f0-9]{24}$/);
      assert.equal(row.orderTotalCents, 12345);
      for (const k of [
        "paymentVerified",
        "payoutVerified",
        "revenueEligible",
        "dispatchEligible",
      ])
        assert.equal(row[k], false);
    }
    assert.match(data.rows[0].classification, /Teste/);
    assert.match(data.rows[1].classification, /Indeterminado/);
    for (const forbidden of [
      token,
      e.SHOP_ORDERS_CLIENT_ID,
      e.SHOP_ORDERS_SECRET,
      "gid://",
      "900000",
      "800000",
    ])
      assert.ok(!serialized.includes(forbidden));
    assert.equal((await operations(e, cmd, true, send)).status, 429);
    assert.equal(calls.length, 3);
    const after = (await (await operations(e, null, true, send)).json()) as any;
    assert.equal(after.orders, null);
    assert.equal(after.orderRead.current, null);
    const dump = JSON.stringify(db.prepare("SELECT * FROM quota").all());
    for (const forbidden of ["900000", "800000", token, e.SHOP_ORDERS_SECRET])
      assert.ok(!dump.includes(forbidden));
    assert.ok(
      !/customer|email|address|phone|sku|variant|transaction|gateway|note|tag|mutation/i.test(
        recentOrders,
      ),
    );
  } finally {
    db.close();
  }
});
test("orders fail closed for gates, scope, malformed and protected responses", async () => {
  const scenarios: any[] = [
    { env: { SHOP_ORDERS_READ_ENABLED: "false" } },
    { env: { SHOP_ORDERS_PROTECTED_APPROVED: "false" } },
    { env: { AGENT_ENV: "production" } },
    { owner: false },
    { same: true },
    { cmd: { customer: "fixture" } },
    { pause: true },
    { scheduled: true },
    { opts: { grantScope: "read_orders,write_orders" }, n: 1 },
    { opts: { scopes: ["read_orders", "read_products"] }, n: 2 },
    { opts: { version: "2027-01" }, n: 3 },
    {
      opts: { extra: { errors: [{ message: "protected data redacted" }] } },
      n: 3,
    },
    ...[
      (d: any) => (d.orders.nodes[0].test = null),
      (d: any) =>
        (d.orders.nodes[0].currentTotalPriceSet.shopMoney.currencyCode = "USD"),
      (d: any) =>
        (d.orders.nodes[0].customer = { email: "synthetic@example.invalid" }),
      (d: any) => (d.orders.nodes[1].id = d.orders.nodes[0].id),
      (d: any) =>
        (d.orders.nodes[1].lineItems.nodes[0].id =
          d.orders.nodes[0].lineItems.nodes[0].id),
      (d: any) => (d.orders.nodes[0].displayFinancialStatus = "UNRECOGNIZED"),
    ].map((modify) => ({ opts: { modify }, n: 3 })),
  ];
  for (const s of scenarios) {
    const { db, e } = isolated();
    try {
      Object.assign(e, s.env ?? {});
      if (s.same) e.SHOP_ORDERS_CLIENT_ID = e.SHOP_CLIENT_ID;
      if (s.pause || s.scheduled)
        db.exec(
          "UPDATE records SET value=json_set(value,'$." +
            (s.pause ? "paused" : "scheduled") +
            "',json('true')) WHERE name='control'",
        );
      const { send, calls } = transport(e, s.opts);
      const res = await orderRead(
        e,
        { ...command(), ...s.cmd },
        s.owner ?? true,
        send,
      );
      assert.ok(!res.ok);
      assert.equal(calls.length, s.n ?? 0);
      const body = await res.text();
      assert.ok(
        !body.includes("synthetic@example.invalid") &&
          !body.includes("redacted") &&
          !body.includes("gid://"),
      );
    } finally {
      db.close();
    }
  }
});
test("pause during transport blocks the next request; daily attempt cap fails closed", async () => {
  const a = isolated();
  try {
    const { send, calls } = transport(a.e, {
      afterGrant: () =>
        a.db.exec(
          "UPDATE records SET value=json_set(value,'$.paused',json('true')) WHERE name='control'",
        ),
    });
    assert.equal((await orderRead(a.e, command(), true, send)).status, 409);
    assert.deepEqual(calls, ["grant"]);
  } finally {
    a.db.close();
  }
  const { e, db } = isolated();
  const original = Date.now;
  let now = original();
  Date.now = () => now;
  try {
    const { send, calls } = transport(e);
    for (let i = 0; i < 3; i++) {
      assert.equal((await orderRead(e, command(), true, send)).status, 200);
      now += 61000;
    }
    assert.equal((await orderRead(e, command(), true, send)).status, 429);
    assert.equal(calls.length, 9);
  } finally {
    Date.now = original;
    db.close();
  }
});

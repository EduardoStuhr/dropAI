import test from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { operations } from "../src/operations/api.ts";
import {
  fulfillmentCredentialsPresent,
  liveFulfillmentConfigured,
  readDedicatedFulfillment,
  receiveC7Tracking,
} from "../src/operations/shopify-fulfillment.ts";

const scopes = [
  "read_orders",
  "read_merchant_managed_fulfillment_orders",
  "write_merchant_managed_fulfillment_orders",
];

test("credencial dedicada lê pedidos e fulfillments no QA sem escrever", async (t) => {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e: any = {
    ...env,
    AGENT_ENV: "qa",
    QA_ACCESS_AUTH_ENABLED: "true",
    SHOP_DOMAIN: "ap0ph9-tw.myshopify.com",
    SHOP_FULFILLMENT_CLIENT_ID: "dedicated-id",
    SHOP_FULFILLMENT_CLIENT_SECRET: "dedicated-secret",
  };
  const calls: any[] = [];
  const order = {
    id: "gid://shopify/Order/1",
    name: "#1001",
    customer: { email: "privado@example.com" },
    fulfillments: [{ id: "gid://shopify/Fulfillment/1", status: "SUCCESS", trackingInfo: [] }],
    fulfillmentOrders: { nodes: [{ id: "gid://shopify/FulfillmentOrder/1", status: "CLOSED" }], pageInfo: { hasNextPage: false } },
  };
  const send = (async (url: any, init: any) => {
    calls.push({ url: String(url), body: init.body });
    if (String(url).endsWith("/admin/oauth/access_token")) {
      const form = new URLSearchParams(init.body);
      assert.equal(form.get("grant_type"), "client_credentials");
      assert.equal(form.get("client_id"), "dedicated-id");
      assert.equal(form.get("client_secret"), "dedicated-secret");
      return Response.json({ access_token: "token-dedicado" });
    }
    assert.equal(init.headers["X-Shopify-Access-Token"], "token-dedicado");
    const b = JSON.parse(init.body);
    assert.ok(b.query.startsWith("query "));
    assert.ok(!b.query.includes("mutation"));
    return Response.json({
      data: {
        currentAppInstallation: { accessScopes: scopes.map((handle) => ({ handle })) },
        ...(b.variables.id ? { order } : { orders: { nodes: [order] } }),
      },
    });
  }) as typeof fetch;

  assert.equal(fulfillmentCredentialsPresent(e), true);
  assert.equal(liveFulfillmentConfigured(e), false);
  const list = await operations(e, { op: "logisticsReadShopify" }, true, send);
  assert.equal(list.status, 200);
  const data: any = await list.json();
  assert.deepEqual(data.missing, []);
  assert.equal(data.orders.length, 1);
  assert.equal(data.orders[0].fulfillments.length, 1);
  assert.equal(data.realStoreWrite, false);
  const text = JSON.stringify(data);
  for (const secret of ["privado@example.com", "token-dedicado", "dedicated-secret", "dedicated-id"])
    assert.ok(!text.includes(secret));

  const one: any = await readDedicatedFulfillment(e, { orderId: order.id }, send);
  assert.equal(one.ok, true);
  assert.equal(one.orders[0].id, order.id);

  const before = calls.length;
  assert.equal((await operations(e, { op: "logisticsReadShopify" }, false, send)).status, 403);
  assert.equal((await readDedicatedFulfillment({ ...e, AGENT_ENV: "production" }, {}, send)).ok, false);
  assert.equal((await readDedicatedFulfillment(e, { orderId: "invalido" }, send)).ok, false);
  assert.equal((await operations(e, { op: "logisticsReadShopify", query: "mutation" }, true, send)).status, 400);
  const denied: any = await receiveC7Tracking(e, { orderId: order.id, trackingCode: "AA123456789BR", carrier: "PAC" }, send);
  assert.equal(denied.error, "ESCRITA_REAL_FULFILLMENT_DESLIGADA");
  assert.equal(calls.length, before);

  const noFallback: any = await readDedicatedFulfillment(
    { ...e, SHOP_FULFILLMENT_CLIENT_ID: undefined, SHOP_FULFILLMENT_CLIENT_SECRET: undefined, SHOP_CLIENT_ID: "catalog", SHOP_SECRET: "catalog" },
    {},
    send,
  );
  assert.equal(noFallback.error, "CREDENCIAL_DE_FULFILLMENT_AUSENTE");
  const failed: any = await readDedicatedFulfillment(e, {}, (async () => new Response("denied", { status: 400 })) as typeof fetch);
  assert.equal(failed.error, "AUTENTICACAO_SHOPIFY_FALHOU");
});

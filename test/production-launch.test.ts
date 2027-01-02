import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sandbox } from "./agent-db.ts";
import official from "../src/official.ts";
import worker from "../src/worker.ts";
import { productionPin } from "../src/agents/tavily.ts";
import {
  autonomyLevel,
} from "../src/agents/autonomy.ts";
import { runDailyCycle } from "../src/agents/activation.ts";
import { c7CheckAllowed } from "../src/operations/c7-check.ts";
import {
  liveFulfillmentConfigured,
  productionOrdersSummary,
} from "../src/operations/shopify-fulfillment.ts";
import {
  isPrelaunchOrder,
  paymentPollAllowed,
  pollPaidOrders,
  skipPaidOrder,
} from "../src/operations/c7-poll.ts";
import { operations } from "../src/operations/api.ts";
import { queueC7PaymentEmail, recordC7Payment } from "../src/operations/c7-payment-request.ts";

function prodEnv(DB: any, extra: Record<string, unknown> = {}) {
  return {
    DB,
    AGENT_ENV: "production",
    PROD_ACCESS_AUTH_ENABLED: "true",
    QA_ACCESS_AUTH_ENABLED: "false",
    SHOP_DOMAIN: "ap0ph9-tw.myshopify.com",
    SHOP_FULFILLMENT_CLIENT_ID: "id",
    SHOP_FULFILLMENT_CLIENT_SECRET: "secret",
    ...extra,
  };
}

test("produção • flags novas começam desligadas e o cron oficial existe", () => {
  const toml = readFileSync("wrangler.official.toml", "utf8");
  for (const flag of [
    "PROD_FULFILLMENT_READ_ENABLED",
    "PROD_FULFILLMENT_WRITES_ENABLED",
    "PROD_C7_PAYMENT_POLL_ENABLED",
    "PROD_C7_CHECK_ENABLED",
    "PROD_AGENT_EMAIL_ENABLED",
    "PROD_AGENT_ROUTINES_ENABLED",
    "PROD_AGENT_AI_ENABLED",
  ])
    assert.match(toml, new RegExp(flag + ' = "false"'));
  assert.match(toml, /PROD_AGENT_AUTONOMY_LEVEL = "1"/);
  assert.match(toml, /crons = \[\]/);
  assert.match(toml, /GUBO_FLOW_PAY_ENABLED = "false"/);
  assert.match(toml, /CJ_AUTH_ENABLED = "false"/);
  const officialSrc = readFileSync("src/official.ts", "utf8");
  assert.match(officialSrc, /async scheduled/);
  assert.match(officialSrc, /PROD_AGENT_EMAIL_ENABLED/);
  assert.match(officialSrc, /OPENAI_API_KEY/);
  assert.match(officialSrc, /EMAIL/);
  assert.equal(typeof official.scheduled, "function");
});

test("produção • cada fluxo exige a flag própria", () => {
  const { env, db } = sandbox();
  try {
    const base = prodEnv(env.DB);
    assert.equal(c7CheckAllowed(base), false);
    assert.equal(c7CheckAllowed({ ...base, PROD_C7_CHECK_ENABLED: "true" }), true);
    assert.equal(paymentPollAllowed(base), false);
    assert.equal(paymentPollAllowed({ ...base, PROD_C7_PAYMENT_POLL_ENABLED: "true" }), true);
    assert.equal(autonomyLevel(base), 1);
    assert.equal(
      autonomyLevel({
        ...base,
        PROD_AGENT_ROUTINES_ENABLED: "true",
        PROD_AGENT_AUTONOMY_LEVEL: "2",
      }),
      2,
    );
    assert.equal(liveFulfillmentConfigured(base), false);
    assert.equal(
      liveFulfillmentConfigured({ ...base, PROD_FULFILLMENT_WRITES_ENABLED: "true" }),
      true,
    );
  } finally {
    db.close();
  }
});

test("produção • ignora teste, cancelado, reembolso, enviado e pré-lançamento #1001", () => {
  assert.equal(isPrelaunchOrder({ name: "#1001", createdAt: "2026-12-01T00:00:00Z" }), true);
  assert.equal(skipPaidOrder({ name: "#1001", test: false, displayFinancialStatus: "PAID", displayFulfillmentStatus: "UNFULFILLED" }), "PEDIDO_PRE_LANCAMENTO");
  assert.equal(skipPaidOrder({ name: "#1002", test: true, displayFinancialStatus: "PAID", createdAt: "2027-01-02T12:00:00Z" }), "PEDIDO_DE_TESTE");
  assert.equal(skipPaidOrder({ name: "#1002", cancelledAt: "2027-01-03", displayFinancialStatus: "PAID", createdAt: "2027-01-02T12:00:00Z" }), "PEDIDO_CANCELADO");
  assert.equal(skipPaidOrder({ name: "#1002", displayFinancialStatus: "REFUNDED", createdAt: "2027-01-02T12:00:00Z" }), "PEDIDO_REEMBOLSADO");
  assert.equal(skipPaidOrder({ name: "#1002", displayFinancialStatus: "PAID", displayFulfillmentStatus: "FULFILLED", createdAt: "2027-01-02T12:00:00Z" }), "PEDIDO_JA_ENVIADO");
  assert.equal(skipPaidOrder({ name: "#1002", displayFinancialStatus: "PAID", displayFulfillmentStatus: "UNFULFILLED", createdAt: "2027-01-02T12:00:00Z" }), null);
});

test("produção • polling gera um e-mail por pedido pago e o painel registra pagamento", async (t) => {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e: any = prodEnv(env.DB, {
    PROD_C7_PAYMENT_POLL_ENABLED: "true",
    PROD_FULFILLMENT_READ_ENABLED: "true",
    PROD_AGENT_EMAIL_ENABLED: "false",
  });
  const order = {
    id: "gid://shopify/Order/2002",
    name: "#1002",
    createdAt: "2027-01-02T15:00:00Z",
    cancelledAt: null,
    test: false,
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    shippingAddress: {
      name: "Cliente Real",
      address1: "Rua das Flores, 123",
      address2: "Apto 4",
      city: "Vitória",
      provinceCode: "ES",
      zip: "29010-000",
      phone: "27999999999",
    },
    lineItems: { nodes: [{ sku: "LUM-2229-0787", quantity: 1, name: "Luminária" }], pageInfo: { hasNextPage: false } },
  };
  const send = (async (url: any) => {
    if (String(url).includes("access_token")) return Response.json({ access_token: "tok" });
    return Response.json({ data: { orders: { nodes: [order, { ...order, id: "gid://shopify/Order/1001", name: "#1001" }] } } });
  }) as typeof fetch;
  const first = await pollPaidOrders(e, send, Date.parse("2027-01-02T16:00:00Z"));
  assert.equal(first.ran, true);
  assert.deepEqual(first.queued, ["#1002"]);
  const mail: any = db.prepare("SELECT recipient, body, status FROM agent_outbox WHERE id='pagar_pedido_c7-1002'").get();
  assert.equal(mail.recipient, "eduardostuhr22@gmail.com");
  assert.match(mail.body, /LUM-2229-0787/);
  assert.match(mail.body, /NF 4%/);
  assert.match(mail.body, /Embalagem: R\$ 1,50/);
  assert.match(mail.body, /solicite a nota fiscal/);
  assert.match(mail.body, /Cliente Real/);
  const stored: any = db.prepare("SELECT value FROM records WHERE name='logistics-qa/c7-payment/1002'").get();
  assert.ok(!stored.value.includes("Cliente Real"));
  assert.ok(!stored.value.includes("Rua das Flores"));
  const second = await pollPaidOrders(e, send, Date.parse("2027-01-02T16:15:00Z"));
  assert.deepEqual(second.queued, []);
  const paid: any = await recordC7Payment(e, { shopOrder: "#1002", by: "TITULAR" });
  assert.equal(paid.ok, true);
  const listed: any = await (await operations(e, { op: "c7PaymentList" }, true)).json();
  assert.equal(listed.requests[0].status, "pago_pelo_titular");
  assert.equal((await operations(e, { op: "guboRead" }, true)).status, 403);
  assert.equal((await queueC7PaymentEmail({ ...e, PROD_C7_PAYMENT_POLL_ENABLED: "false" }, {}, Date.now())).ok, false);
});

test("produção • relatório diário usa zero e não cria compra TITAN", async (t) => {
  const { env, db } = sandbox();
  t.after(() => db.close());
  db.prepare("INSERT INTO records VALUES('release/official/v1',?)").run(productionPin);
  const e: any = prodEnv(env.DB, {
    PROD_AGENT_ROUTINES_ENABLED: "true",
    PROD_AGENT_AUTONOMY_LEVEL: "2",
    PROD_FULFILLMENT_READ_ENABLED: "true",
    PROD_AGENT_AI_ENABLED: "false",
  });
  const send = (async (url: any) => {
    if (String(url).includes("access_token")) return Response.json({ access_token: "tok" });
    return Response.json({
      data: {
        currentAppInstallation: { accessScopes: [{ handle: "read_orders" }, { handle: "read_merchant_managed_fulfillment_orders" }, { handle: "write_merchant_managed_fulfillment_orders" }] },
        orders: { nodes: [] },
      },
    });
  }) as typeof fetch;
  const summary = await productionOrdersSummary(e, send);
  assert.equal(summary.orders, 0);
  assert.equal(summary.revenueCents, 0);
  assert.match(summary.reason, /0 pedidos/);
  const cycle = await runDailyCycle(e, "cron", Date.parse("2027-01-02T10:00:00Z"), send);
  assert.equal(cycle.ran, true);
  const report: any = db.prepare("SELECT body FROM agent_outbox WHERE kind='relatorio'").get();
  assert.match(report.body, /Pedidos reais: 0/);
  assert.doesNotMatch(report.body, /N\/D/);
  assert.doesNotMatch(report.body, /Simulação/);
  assert.doesNotMatch(report.body, /sanitizad/);
  const buys = db.prepare("SELECT count(*) n FROM agent_approvals WHERE action='comprar_fornecedor'").get() as any;
  assert.equal(buys.n, 0);
});

test("produção • pausa bloqueia rastreio e despausar não liga Gubo/CJ/pagamento", async (t) => {
  const { env, db } = sandbox();
  t.after(() => db.close());
  db.exec("UPDATE records SET value=json_set(value,'$.paused',json('true')) WHERE name='control'");
  const e: any = prodEnv(env.DB, {
    PROD_FULFILLMENT_WRITES_ENABLED: "true",
    PROD_C7_PAYMENT_POLL_ENABLED: "true",
  });
  const paused = await operations(
    e,
    { op: "logisticsTracking", actor: "TITAN", orderId: "gid://shopify/Order/2", trackingCode: "AA123456789BR", carrier: "PAC" },
    true,
  );
  assert.equal(paused.status, 409);
  db.exec("UPDATE records SET value=json_set(value,'$.paused',json('false')) WHERE name='control'");
  assert.equal((await operations(e, { op: "guboFlow" }, true)).status, 403);
  const officialSrc = readFileSync("src/official.ts", "utf8");
  assert.match(officialSrc, /GUBO_FLOW_ENABLED: "false"/);
  assert.match(officialSrc, /CJ_READ_ENABLED: "false"/);
  await official.scheduled({ cron: "0 10 * * *" } as ScheduledController, {
    AGENT_ENV: "production",
    PROD_ACCESS_AUTH_ENABLED: "true",
    QA_ACCESS_AUTH_ENABLED: "false",
    TAVILY_QA_ENABLED: "false",
    ADMIN_HASH: "a".repeat(64),
    PROD_DATABASE_PIN: productionPin,
    MAX_LEVEL: 2,
    DB: env.DB,
  } as any);
  await worker.scheduled({ cron: "*/15 * * * *" } as ScheduledController, {
    AGENT_ENV: "production",
    DB: env.DB,
  } as any);
});

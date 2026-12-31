import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  chooseCarrier,
  logisticsBoard,
  noCarrierPlan,
} from "../src/operations/logistics.ts";
import {
  d1Ledger,
  fulfillmentMutation,
  fulfillmentPolicy,
  memoryLedger,
  receiveC7Tracking,
  simulateQaFulfillment,
  simulatedShopify,
  syncTracking,
} from "../src/operations/shopify-fulfillment.ts";

const qa = { AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
const event = {
  orderId: "gid://shopify/Order/1",
  trackingCode: "AA123456789BR",
  carrier: "PAC",
};
const quote = (carrier: string, cents: number, transitDays: number | null = null) => ({
  carrier, cents, transitDays, observedFor: "cotação atual",
});

test("decisão 4 · transportadora é sempre a mais barata das cotações C7", () => {
  const d = chooseCarrier({
    uf: "RJ",
    currentQuotes: [quote("SEDEX", 2400, 2), quote("JADLOG", 1100, 12), quote("PAC", 1800, 8)],
  });
  assert.equal(d.chosen?.carrier, "JADLOG");
  assert.equal(d.status, "PRAZO_ACIMA_DO_PROMETIDO");
  assert.equal(chooseCarrier({ uf: "AM", quoteKey: "MANAUS" }).chosen?.carrier, "JADLOG");
  const b = logisticsBoard([]);
  assert.equal(b.carriers.find((c) => c.uf === "BA")?.noCarrierNext, noCarrierPlan(1).next);
});

test("decisão 4 · CEP sem transportadora tenta alternativa antes de cancelar", () => {
  for (const attempt of [{ result: "not_attempted" }, { result: "error" }] as const) {
    const p = noCarrierPlan(7740, attempt);
    assert.equal(p.status, "COTAR_ALTERNATIVA_NO_C7");
    assert.equal(p.refund, null);
  }
  const alt = noCarrierPlan(7740, {
    result: "completed",
    options: [quote("SEDEX", 3000), quote("Outra transportadora C7", 2000)],
  });
  assert.equal(alt.status, "ALTERNATIVA_ESCOLHIDA");
  assert.equal(alt.chosen?.cents, 2000);
  assert.equal(alt.refund, null);
  const none = noCarrierPlan(7740, { result: "completed", options: [] });
  assert.equal(none.status, "CANCELAR_E_REEMBOLSAR_INTEGRAL");
  assert.deepEqual(none.refund, {
    amountCents: 7740,
    includesShipping: true,
    status: "AGUARDANDO_APROVACAO_HUMANA",
    gatewayCall: false,
  });
  assert.equal(none.cancelExecuted, false);
  assert.equal(none.gatewayCall, false);
});

test("decisão 4 · QA cria fulfillment com e-mail ao cliente e não duplica", async () => {
  const r: any = await simulateQaFulfillment(qa);
  assert.equal(r.ok, true);
  assert.deepEqual(r.fulfillmentPayload, {
    lineItemsByFulfillmentOrder: [{ fulfillmentOrderId: "gid://shopify/FulfillmentOrder/1" }],
    trackingInfo: {
      company: "Correios",
      number: "AA123456789BR",
      url: "https://rastreamento.correios.com.br/app/index.php?objeto=AA123456789BR",
    },
    notifyCustomer: true,
  });
  assert.equal(r.second.replayed, true);
  assert.equal(r.simulatedFulfillments, 1);
  assert.equal(r.simulatedCustomerEmails, 1);
  assert.equal(r.production.error, "FULFILLMENT_DESLIGADO");
  assert.equal(r.realStoreWrite, false);
});

test("decisão 4 · produção e ambientes desconhecidos não chamam Shopify", async () => {
  for (const env of [
    { AGENT_ENV: "production", QA_ACCESS_AUTH_ENABLED: "true" },
    { AGENT_ENV: "production" },
    { AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "false" },
    {},
  ]) {
    let calls = 0;
    const send = (async () => { calls++; throw new Error("não chamar"); }) as typeof fetch;
    const r = await syncTracking(env, event, async () => { calls++; }, memoryLedger());
    assert.equal(r.ok, false);
    const live = await receiveC7Tracking(
      { ...env, SHOP_DOMAIN: "ap0ph9-tw.myshopify.com", SHOP_FULFILLMENT_CLIENT_ID: "id", SHOP_FULFILLMENT_CLIENT_SECRET: "secret" },
      event,
      send,
    );
    assert.equal(live.ok, false);
    assert.equal(calls, 0);
    assert.equal(fulfillmentPolicy(env).enabled, false);
  }
});

test("decisão 4 · bloqueia sem permissão, pedido cancelado e rastreio divergente", async () => {
  const missing = simulatedShopify(["read_products"]);
  const m: any = await syncTracking(qa, event, missing.graphql, memoryLedger());
  assert.equal(m.error, "PERMISSAO_SHOPIFY_AUSENTE");
  assert.ok(m.missing.includes("write_merchant_managed_fulfillment_orders"));
  assert.equal(missing.mutations.length, 0);

  const cancelled = simulatedShopify();
  cancelled.order.cancelledAt = "2026-12-31T00:00:00Z";
  assert.equal(((await syncTracking(qa, event, cancelled.graphql, memoryLedger())) as any).error, "PEDIDO_CANCELADO");

  const shop = simulatedShopify();
  const ledger = memoryLedger();
  await syncTracking(qa, event, shop.graphql, ledger);
  const conflict: any = await syncTracking(qa, { ...event, trackingCode: "AA999999999BR" }, shop.graphql, ledger);
  assert.equal(conflict.error, "RASTREIO_DIVERGENTE_PARA_PEDIDO");
  assert.equal(shop.mutations.length, 1);
});

test("decisão 4 · resultado incerto não repete a mutação", async () => {
  const shop = simulatedShopify();
  const ledger = memoryLedger();
  let mutations = 0;
  const broken = async (q: string, v: Record<string, unknown>) => {
    if (q === fulfillmentMutation) {
      mutations++;
      throw new Error("timeout");
    }
    return shop.graphql(q, v);
  };
  assert.equal(((await syncTracking(qa, event, broken, ledger)) as any).error, "RESULTADO_INCERTO_CONFERIR_SHOPIFY");
  assert.equal(((await syncTracking(qa, event, broken, ledger)) as any).error, "FULFILLMENT_PENDENTE_DE_CONFERENCIA");
  assert.equal(mutations, 1);

  // Se a Shopify criou, mas a resposta se perdeu, a releitura concilia sem reenviar.
  const shop2 = simulatedShopify();
  const ledger2 = memoryLedger();
  const lost = async (q: string, v: Record<string, unknown>) => {
    const result = await shop2.graphql(q, v);
    if (q === fulfillmentMutation) throw new Error("timeout");
    return result;
  };
  await syncTracking(qa, event, lost, ledger2);
  const reconciled: any = await syncTracking(qa, event, lost, ledger2);
  assert.equal(reconciled.ok, true);
  assert.equal(reconciled.replayed, true);
  assert.equal(shop2.mutations.length, 1);
});

function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE records (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const d1 = {
    prepare(sql: string) {
      return {
        bind(...args: any[]) {
          return {
            async run() {
              const r = db.prepare(sql).run(...args);
              return { meta: { changes: Number(r.changes) } };
            },
            async first(column: string) {
              const r: any = db.prepare(sql).get(...args);
              return r ? r[column] : null;
            },
          };
        },
      };
    },
  };
  return d1 as unknown as D1Database;
}

test("decisão 4 · credencial dedicada não libera escrita real e registro persistente continua", async () => {
  const DB = fakeD1();
  let never = 0;
  const absent: any = await receiveC7Tracking({ ...qa, DB }, event, (async () => { never++; throw new Error("x"); }) as typeof fetch);
  assert.equal(absent.error, "CREDENCIAL_DE_FULFILLMENT_AUSENTE");
  assert.equal(never, 0);

  const shop = simulatedShopify();
  const urls: string[] = [];
  const send = (async (url: any, init: any) => {
    urls.push(String(url));
    if (String(url).endsWith("/admin/oauth/access_token"))
      return Response.json({ access_token: "token-simulado" });
    const body = JSON.parse(init.body);
    return Response.json({ data: await shop.graphql(body.query, body.variables) });
  }) as typeof fetch;
  const env = {
    ...qa, DB,
    SHOP_DOMAIN: "ap0ph9-tw.myshopify.com",
    SHOP_FULFILLMENT_CLIENT_ID: "id",
    SHOP_FULFILLMENT_CLIENT_SECRET: "secret",
  };
  const first: any = await receiveC7Tracking(env, event, send);
  assert.equal(first.ok, false);
  assert.equal(first.error, "ESCRITA_REAL_FULFILLMENT_DESLIGADA");
  const second: any = await receiveC7Tracking(env, event, send);
  assert.equal(second.error, "ESCRITA_REAL_FULFILLMENT_DESLIGADA");
  assert.equal(urls.length, 0);
  assert.equal(shop.mutations.length, 0);
  const ledger = d1Ledger(DB);
  assert.equal(await ledger.get("logistics-qa/fulfillment/" + event.orderId), null);
  const simulated = await syncTracking(env, event, shop.graphql, ledger);
  assert.equal(simulated.ok, true);
  const saved = await ledger.get("logistics-qa/fulfillment/" + event.orderId);
  assert.equal(JSON.parse(saved!).state, "created");
});

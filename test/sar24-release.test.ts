import test from "node:test";
import assert from "node:assert/strict";
import {
  liveFulfillmentConfigured,
  fulfillmentWritesEnabled,
  productionOrdersSummary,
  productionFulfillmentReadAllowed,
} from "../src/operations/shopify-fulfillment.ts";
import { autonomyDecision, autonomyLevel } from "../src/agents/autonomy.ts";
import { markSampleEmails, deliverOutbox } from "../src/agents/activation.ts";
import { sandbox } from "./agent-db.ts";

const qa = {
  AGENT_ENV: "qa",
  QA_ACCESS_AUTH_ENABLED: "true",
  SHOP_DOMAIN: "ap0ph9-tw.myshopify.com",
  SHOP_FULFILLMENT_CLIENT_ID: "id",
  SHOP_FULFILLMENT_CLIENT_SECRET: "secret",
};

test("escrita de fulfillment só liga com a flag explícita no QA", () => {
  const { env, db } = sandbox();
  try {
    const base = { ...qa, DB: env.DB };
    assert.equal(fulfillmentWritesEnabled(base), false);
    assert.equal(liveFulfillmentConfigured(base), false);
    assert.equal(
      liveFulfillmentConfigured({ ...base, SHOP_FULFILLMENT_WRITES_ENABLED: "true" }),
      true,
    );
    assert.equal(
      liveFulfillmentConfigured({
        ...base,
        AGENT_ENV: "production",
        SHOP_FULFILLMENT_WRITES_ENABLED: "true",
      }),
      false,
    );
    assert.equal(
      liveFulfillmentConfigured({
        ...base,
        AGENT_ENV: "production",
        PROD_ACCESS_AUTH_ENABLED: "true",
        PROD_FULFILLMENT_WRITES_ENABLED: "true",
      }),
      true,
    );
  } finally {
    db.close();
  }
});

test("nível 2 libera tarefas internas e mantém aprovação nas externas", () => {
  const l1 = { AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const l2 = { ...l1, QA_AGENT_AUTONOMY_LEVEL: "2" };
  assert.equal(autonomyLevel(l1), 1);
  assert.equal(autonomyLevel(l2), 2);
  assert.equal(autonomyDecision(l1, "NEXUS", "coordenar").mode, "aguardando_aprovacao");
  assert.equal(autonomyDecision(l2, "NEXUS", "coordenar").mode, "interno_autonomo");
  assert.equal(autonomyDecision(l2, "APOLLO", "rascunho_financeiro").mode, "interno_autonomo");
  assert.equal(autonomyDecision(l2, "NEXUS", "rascunho_relatorio_diario").mode, "interno_autonomo");
  for (const [actor, action] of [
    ["MERCURY", "escrever_shopify"],
    ["IRIS", "enviar_mensagem_cliente"],
    ["TITAN", "pagar_fornecedor"],
    ["TITAN", "comprar_fornecedor"],
    ["TITAN", "contatar_fornecedor"],
    ["ORION", "publicar_conteudo"],
    ["APOLLO", "reembolsar_cliente"],
  ] as const) {
    const d = autonomyDecision(l2, actor, action);
    assert.equal(d.mode, "aguardando_aprovacao", action);
    assert.equal(d.ownerApprovalRequired, true, action);
  }
  assert.equal(
    autonomyLevel({ AGENT_ENV: "production", QA_ACCESS_AUTH_ENABLED: "true", QA_AGENT_AUTONOMY_LEVEL: "2" }),
    1,
  );
});

test("amostras recebem [AMOSTRA] e não são enviadas", async () => {
  const { env, db } = sandbox();
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS agent_outbox (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, kind TEXT NOT NULL, recipient TEXT NOT NULL,
      subject TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, detail TEXT,
      created_at INTEGER NOT NULL, sent_at INTEGER)`);
    db.prepare(
      "INSERT INTO agent_outbox(id,day,kind,recipient,subject,body,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
    ).run("s1", "2026-12-31", "pagar_pedido_c7", "eduardostuhr22@gmail.com", "Pagar pedido C7 · amostra", "corpo", "amostra_sem_envio", 1);
    db.prepare(
      "INSERT INTO agent_outbox(id,day,kind,recipient,subject,body,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
    ).run("r1", "2026-12-31", "relatorio", "eduardostuhr22@gmail.com", "[DROP-AI QA] Relatório", "corpo", "bloqueado_configuracao", 2);
    let sends = 0;
    const e: any = {
      DB: env.DB,
      AGENT_ENV: "qa",
      QA_ACCESS_AUTH_ENABLED: "true",
      QA_AGENT_EMAIL_ENABLED: "true",
      QA_AGENT_EMAIL_FROM: "avisos@storeutilities.com.br",
      EMAIL: { send: async () => { sends++; } },
    };
    await markSampleEmails(env.DB);
    const sample = db.prepare("SELECT subject,status FROM agent_outbox WHERE id='s1'").get() as any;
    assert.equal(sample.subject.startsWith("[AMOSTRA]"), true);
    assert.equal(sample.status, "amostra_sem_envio");
    const delivery = await deliverOutbox(e, Date.now());
    assert.equal(sends, 1);
    assert.equal(delivery.length, 1);
    assert.equal(delivery[0].id, "r1");
    const again = await deliverOutbox(e, Date.now());
    assert.equal(sends, 1);
    assert.equal(again.length, 0);
  } finally {
    db.close();
  }
});

test("produção só lê pedidos com a flag de leitura e nunca por causa da flag de escrita", async () => {
  const off = await productionOrdersSummary({
    AGENT_ENV: "production",
    PROD_ACCESS_AUTH_ENABLED: "true",
  });
  assert.equal(off.orders, null);
  assert.match(off.reason, /N\/D/);
  assert.equal(
    productionFulfillmentReadAllowed({
      AGENT_ENV: "production",
      PROD_ACCESS_AUTH_ENABLED: "true",
      SHOP_FULFILLMENT_WRITES_ENABLED: "true",
    }),
    false,
  );
  assert.equal(
    productionFulfillmentReadAllowed({
      AGENT_ENV: "production",
      PROD_ACCESS_AUTH_ENABLED: "true",
      PROD_FULFILLMENT_READ_ENABLED: "true",
    }),
    true,
  );
});

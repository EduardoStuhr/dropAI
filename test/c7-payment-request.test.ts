import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sandbox } from "./agent-db.ts";
import { operations } from "../src/operations/api.ts";
import { deliverOutbox } from "../src/agents/activation.ts";
import { gates } from "../src/operations/order-pipeline.ts";
import {
  C7_PAYMENT_BY_SYSTEM,
  addBusinessDays,
  buildC7PaymentEmail,
  c7PaymentBoard,
  queueC7PaymentEmail,
  recordC7Payment,
  samplePaymentRequest,
} from "../src/operations/c7-payment-request.ts";

function fixture(t: any) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e: any = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  return { e, db };
}
const request = () => ({ ...structuredClone(samplePaymentRequest), shopOrder: "#1001", sample: false });

test("4.6 • e-mail ao titular contém tudo para pagar e fica bloqueado sem configuração", async (t) => {
  const { e, db } = fixture(t);
  const r: any = await queueC7PaymentEmail(e, {
    ...request(),
    items: [
      { sku: "LUM-2229-0787", quantity: 2 },
      { sku: "KIT-0924-3000", quantity: 1 },
    ],
  });
  assert.equal(r.ok, true);
  const row: any = db.prepare("SELECT * FROM agent_outbox WHERE id=?").get("pagar_pedido_c7-1001");
  assert.equal(row.recipient, "eduardostuhr22@gmail.com");
  assert.equal(row.kind, "pagar_pedido_c7");
  assert.equal(row.status, "bloqueado_configuracao");
  for (const text of [
    "Pedido Shopify: #1001",
    "Cliente: Cliente de Teste",
    "Rua de Teste, 100 - Apto 1",
    "Vitória - ES",
    "CEP 29010-000",
    "2x Luminária",
    "LUM-2229-0787",
    "1x Kit 4 Caixas",
    "https://www.c7drop.com.br/produto/luminaria-de-mesa-led-grampo-regulavel-360-p-leitura",
    "https://www.c7drop.com.br/produto/kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa",
    "PAC · frete cotado R$ 27,31",
    "Produtos: R$ 95,00",
    "NF 4%: R$ 3,80",
    "Embalagem: R$ 1,50",
    "Total: R$ 127,61",
    "Prazo de postagem: até 05/01/2027",
    "solicite a nota fiscal de 4%",
  ])
    assert.ok(row.body.includes(text), text);
  assert.equal(r.paymentBySystem, false);

  const record: any = db.prepare("SELECT value FROM records WHERE name='logistics-qa/c7-payment/1001'").get();
  assert.ok(!record.value.includes("Rua de Teste"));

  const sent: any[] = [];
  const configured = {
    ...e,
    QA_AGENT_EMAIL_ENABLED: "true",
    QA_AGENT_EMAIL_FROM: "qa@example.com",
    EMAIL: { send: async (m: any) => { sent.push(m); } },
  };
  await deliverOutbox(configured, Date.now());
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "eduardostuhr22@gmail.com");
  assert.equal(sent[0].text, row.body);

  const replay: any = await queueC7PaymentEmail(configured, {
    ...request(),
    items: [
      { sku: "LUM-2229-0787", quantity: 2 },
      { sku: "KIT-0924-3000", quantity: 1 },
    ],
  });
  assert.equal(replay.replayed, true);
  assert.equal(sent.length, 1);
  const different: any = await queueC7PaymentEmail(configured, request());
  assert.equal(different.error, "PEDIDO_JA_REGISTRADO_COM_OUTROS_DADOS");
});

test("4.6 • prazo desconta fim de semana e feriado; CEP sem transportadora não gera e-mail", async (t) => {
  const { e, db } = fixture(t);
  assert.equal(addBusinessDays("2026-12-31", 2), "2027-01-05");
  assert.equal(addBusinessDays("2027-03-25", 1), "2027-03-29");
  assert.equal(addBusinessDays("2027-01-11", 2), "2027-01-13");
  const req = request();
  req.uf = "BA";
  req.postalCode = "40020000";
  req.customer.uf = "BA";
  req.customer.postalCode = "40020000";
  req.quoteKey = null;
  const r: any = await queueC7PaymentEmail(e, req);
  assert.equal(r.ok, false);
  assert.equal(r.error, "SEM_TRANSPORTADORA_COTAR_ALTERNATIVA");
  assert.equal((db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='agent_outbox'").get() as any).n, 0);
});

test("4.6 • titular ou TITAN registra pagamento e o rastreio segue para fulfillment", async (t) => {
  const { e, db } = fixture(t);
  await queueC7PaymentEmail(e, request());
  const paid: any = await recordC7Payment(e, { shopOrder: "#1001", by: "TITULAR", c7Order: "C7-123" });
  assert.equal(paid.ok, true);
  assert.equal(paid.record.status, "pago_pelo_titular");
  assert.equal((db.prepare("SELECT status FROM agent_outbox WHERE id='pagar_pedido_c7-1001'").get() as any).status, "cancelado");

  const tracked: any = await recordC7Payment(e, { shopOrder: "1001", by: "TITAN", trackingCode: "AA123456789BR" });
  assert.equal(tracked.ok, true);
  assert.equal(tracked.record.status, "rastreio_registrado");
  assert.equal(tracked.record.paid.by, "TITULAR");
  assert.equal(tracked.record.fulfillment.mode, "qa-shopify-simulada");
  const again: any = await recordC7Payment(e, { shopOrder: "#1001", by: "TITAN", trackingCode: "AA123456789BR" });
  assert.equal(again.replayed, true);
  const conflict: any = await recordC7Payment(e, { shopOrder: "#1001", by: "TITAN", trackingCode: "AA999999999BR" });
  assert.equal(conflict.ok, false);
});

test("4.6 • amostra nunca é enviada; produção e leitura ficam bloqueadas", async (t) => {
  const { e, db } = fixture(t);
  const sent: any[] = [];
  e.QA_AGENT_EMAIL_ENABLED = "true";
  e.QA_AGENT_EMAIL_FROM = "qa@example.com";
  e.EMAIL = { send: async (m: any) => { sent.push(m); } };
  const sample = await operations(e, { op: "c7PaymentEmail", sample: true }, true);
  assert.equal(sample.status, 200);
  await deliverOutbox(e, Date.now());
  assert.equal(sent.length, 0);
  assert.equal((db.prepare("SELECT status FROM agent_outbox").get() as any).status, "amostra_sem_envio");

  const list: any = await (await operations(e, { op: "c7PaymentList" }, true)).json();
  assert.equal(list.requests.length, 1);
  assert.equal(list.paymentBySystem, false);
  const preview: any = await (await operations(e, { op: "c7PaymentPreview" }, true)).json();
  assert.match(preview.subject, /Pagar pedido C7/);

  assert.equal((await operations(e, { op: "c7PaymentList" }, false)).status, 403);
  const prod: any = { ...e, AGENT_ENV: "production" };
  assert.equal((await operations(prod, { op: "c7PaymentEmail", request: request() }, true)).status, 403);
  assert.equal((await queueC7PaymentEmail(prod, request())).ok, false);
  assert.equal((await recordC7Payment(prod, { shopOrder: "#1001", by: "TITULAR" })).ok, false);
  assert.equal((await c7PaymentBoard(prod)).enabled, false);
});

test("4.6 • nenhum caminho de pagamento pelo sistema", () => {
  assert.equal(C7_PAYMENT_BY_SYSTEM, false);
  assert.equal(gates.payment, false);
  const src = readFileSync("src/operations/c7-payment-request.ts", "utf8");
  assert.doesNotMatch(src, /checkout|payment_intent|c7drop\.com\.br\/api/i);
  const mail: any = buildC7PaymentEmail(samplePaymentRequest);
  assert.equal(mail.totalCents, 6001);
});

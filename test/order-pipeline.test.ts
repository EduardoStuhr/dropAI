import test from "node:test";
import assert from "node:assert/strict";
import {
  createPipeline,
  detectPaid,
  gates,
  inspectObservation,
  validateDestination,
  validateVariant,
  type Observation,
} from "../src/operations/order-pipeline.ts";

const catalog = [
  { sku: "SKU-QA-1", active: true },
  { sku: "SKU-QA-OFF", active: false },
];
const paid: Observation = {
  key: "QA-ORDER-0001",
  source: "qa-simulation",
  test: false,
  financial: "PAID",
  capturedCents: 5000,
  cancelledAtSource: false,
  sku: "SKU-QA-1",
  quantity: 1,
  country: "BR",
  postalPrefix: "01310",
};

test("4.2 • só pedido pago, não teste e com captura positiva é detectado", () => {
  assert.equal(detectPaid(paid), "PAGO_DETECTADO");
  assert.equal(detectPaid({ ...paid, test: true }), "TESTE_EXCLUIDO");
  assert.equal(detectPaid({ ...paid, test: null }), "ORIGEM_INDETERMINADA");
  assert.equal(detectPaid({ ...paid, financial: "PENDING" }), "NAO_PAGO");
  assert.equal(detectPaid({ ...paid, capturedCents: 0 }), "NAO_PAGO");
  assert.equal(detectPaid({ ...paid, cancelledAtSource: true }), "CANCELADO_NA_ORIGEM");
  assert.equal(gates.dispatch, false);
  assert.equal(gates.production, false);
});

test("4.3 • destino usa só país e prefixo postal; PII e variante inválida são recusados", () => {
  assert.equal(validateDestination(paid), "DESTINO_VALIDADO");
  assert.equal(validateDestination({ ...paid, postalPrefix: null }), "DESTINO_INCOMPLETO");
  assert.equal(validateVariant(paid, catalog), "VARIANTE_VALIDADA");
  assert.equal(validateVariant({ ...paid, sku: "SKU-QA-OFF" }, catalog), "VARIANTE_INDISPONIVEL");
  assert.equal(validateVariant({ ...paid, sku: null }, catalog), "VARIANTE_INVALIDA");
  assert.deepEqual(inspectObservation({ ...paid, email: "a@b.c" }), { error: "PII_RECUSADO" });
  assert.deepEqual(inspectObservation({ ...paid, street: "Rua A" }), { error: "PII_RECUSADO" });
  assert.equal("error" in inspectObservation({ ...paid, postalPrefix: "01310100" }), true);
});

test("4.4 • replay da mesma chave não duplica e conteúdo divergente é conflito", () => {
  const pipe = createPipeline(catalog);
  const first = pipe.apply(paid);
  const replay = pipe.apply(paid);
  const conflict = pipe.apply({ ...paid, capturedCents: 5100 });
  assert.equal(first.ok, true);
  assert.equal(first.replayed, false);
  assert.equal(first.order?.stage, "simulation_ready");
  assert.equal(first.order?.dispatchEligible, false);
  assert.equal(replay.replayed, true);
  assert.equal(replay.order?.key, first.order?.key);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error, "CHAVE_COM_OUTRO_CONTEUDO");
});

test("4.5 • simulação pronta nunca libera encaminhamento, pagamento ou produção", () => {
  const pipe = createPipeline(catalog);
  const row = pipe.apply(paid).order!;
  assert.equal(row.stage, "simulation_ready");
  assert.equal(row.reason, "SIMULACAO_PRONTA_SEM_DESPACHO");
  assert.equal(row.dispatchEligible, false);
  assert.equal(row.paymentEligible, false);
  assert.equal(row.production, false);
  const unpaid = pipe.apply({ ...paid, key: "QA-ORDER-0002", financial: "PENDING" }).order!;
  assert.equal(unpaid.stage, "rejected");
  assert.equal(unpaid.dispatchEligible, false);
});

test("4.13-4.15 • cancelamento, devolução e reembolso simulados são idempotentes e sem gateway", () => {
  const pipe = createPipeline(catalog);
  pipe.apply(paid);
  const cancelled = pipe.cancel(paid.key);
  assert.equal(cancelled.order?.stage, "cancelled");
  assert.equal(pipe.cancel(paid.key).replayed, true);
  const partial = pipe.refund(paid.key, "QA-REFUND-0001", 2000);
  assert.equal(partial.order?.refundedCents, 2000);
  assert.equal(partial.order?.stage, "cancelled");
  assert.equal(pipe.refund(paid.key, "QA-REFUND-0001", 2000).replayed, true);
  assert.equal(pipe.refund(paid.key, "QA-REFUND-0001", 1000).error, "CHAVE_COM_OUTRO_CONTEUDO");
  const rest = pipe.refund(paid.key, "QA-REFUND-0002", 3000);
  assert.equal(rest.order?.stage, "refunded");
  assert.equal(rest.order?.reason, "REEMBOLSO_SIMULADO_SEM_GATEWAY");
  assert.equal(pipe.refund(paid.key, "QA-REFUND-0003", 1).error, "REEMBOLSO_BLOQUEADO");

  const other = createPipeline(catalog);
  other.apply({ ...paid, key: "QA-ORDER-0003" });
  assert.equal(other.requestReturn("QA-ORDER-0003").order?.stage, "return_requested");
  assert.equal(other.requestReturn("QA-ORDER-0003").replayed, true);
  assert.equal(other.refund("QA-ORDER-0003", "QA-REFUND-0004", 5000).order?.stage, "refunded");
});

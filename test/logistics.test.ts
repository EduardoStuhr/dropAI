import test from "node:test";
import assert from "node:assert/strict";
import { c7LaunchMaps } from "../src/operations/c7-catalog.ts";
import {
  businessDaysBetween,
  cancellationPlan,
  chooseCarrier,
  createTrackingRegistry,
  failedDeliveryPlan,
  fulfillmentDraft,
  logisticsBoard,
  logisticsGates,
  monitorShipment,
  orderSupplierCost,
  receiptStatus,
  refundQuote,
  returnPlan,
  stockOutPlan,
  type ShipmentSnapshot,
} from "../src/operations/logistics.ts";

test("4 · gates logísticos continuam fechados", () => {
  assert.equal(logisticsGates.dispatch, false);
  assert.equal(logisticsGates.payment, false);
  assert.equal(logisticsGates.shopifyFulfillmentWrite, false);
  assert.equal(logisticsGates.customerNotify, false);
  assert.equal(logisticsGates.supplierContact, false);
});

test("4.1/4.5 · transportadora mais barata cotada e destinos sem cobertura", () => {
  const sp = chooseCarrier({ uf: "SP", quoteKey: "SP-CAPITAL" });
  assert.equal(sp.chosen?.carrier, "LOGGI");
  assert.equal(sp.freightMarginCents, 2750 - 997);
  const manaus = chooseCarrier({ uf: "AM", quoteKey: "MANAUS" });
  assert.equal(manaus.chosen?.carrier, "JADLOG");
  assert.equal(manaus.chargedCents, 3500);
  const es = chooseCarrier({ uf: "ES", quoteKey: "ES" });
  assert.equal(es.chosen?.cents, 2731);
  assert.equal(es.status, "ESCOLHIDO");
  const salvador = chooseCarrier({ uf: "BA", postalCode: "40020-000" });
  assert.equal(salvador.status, "SEM_TRANSPORTADORA");
  assert.equal(salvador.chosen, null);
  const rj = chooseCarrier({ uf: "RJ" });
  assert.equal(rj.status, "COTAR_NO_C7");
  assert.equal(chooseCarrier({ uf: "XX" }).status, "UF_INVALIDA");
});

test("4 · custo do pedido soma NF 4% sempre e embalagem R$ 1,50", () => {
  const c = orderSupplierCost("LUM-2229-0787", 1, 2286);
  assert.ok(!("error" in c));
  if ("error" in c) return;
  assert.equal(c.productCents, 3000);
  assert.equal(c.nfCents, 120);
  assert.equal(c.packCents, 150);
  assert.equal(c.supplierTotalCents, 5556);
  const semFrete = orderSupplierCost("KIT-0924-3000", 2, null);
  assert.ok(!("error" in semFrete));
  if ("error" in semFrete) return;
  assert.equal(semFrete.nfCents, 280);
  assert.equal(semFrete.complete, false);
  assert.equal(semFrete.supplierTotalCents, null);
});

test("4.8 · rastreio C7 vira rascunho de fulfillment sem escrita nem aviso", () => {
  const d = fulfillmentDraft("QA-ORDER-0001", "aa 123456789 br", "PAC");
  assert.ok(d.ok);
  if (!d.ok) return;
  assert.equal(d.draft.tracking.code, "AA123456789BR");
  assert.equal(d.draft.tracking.company, "Correios");
  assert.equal(d.draft.notifyCustomer, false);
  assert.equal(d.draft.writeEligible, false);
  assert.equal(fulfillmentDraft("QA-ORDER-0001", "12345", "PAC").ok, false);
  assert.equal(fulfillmentDraft("1001", "AA123456789BR", "PAC").ok, false);
  assert.equal(fulfillmentDraft("QA-ORDER-0001", "LG123456", "OUTRA").ok, false);
  const reg = createTrackingRegistry();
  assert.equal(reg.record("QA-ORDER-0001", "LG123456", "LOGGI").ok, true);
  const again = reg.record("QA-ORDER-0001", "LG123456", "LOGGI");
  assert.ok(again.ok && again.replayed);
  const conflict = reg.record("QA-ORDER-0001", "LG999999", "LOGGI");
  assert.equal(conflict.ok, false);
  assert.equal(reg.size(), 1);
});

test("4.10/4.12 · dias úteis e alertas de SLA locais", () => {
  // 31/12/2026 é quinta; 05/01/2027 é terça: sex, seg, ter = 3.
  assert.equal(businessDaysBetween("2026-12-31", "2027-01-05"), 3);
  assert.equal(businessDaysBetween("2027-01-05", "2026-12-31"), 0);
  const base: ShipmentSnapshot = {
    orderKey: "QA-ORDER-0002",
    uf: "SP",
    paidOn: "2026-12-28",
    dispatchedOn: null,
    deliveredOn: null,
    lastEventOn: null,
    trackingCode: null,
    carrierStatus: "none",
  };
  const late = monitorShipment(base, "2026-12-31");
  assert.equal(late[0]?.code, "ENVIO_ATRASADO");
  assert.equal(late[0]?.send, false);
  const shipped: ShipmentSnapshot = {
    ...base,
    uf: "PE",
    dispatchedOn: "2026-12-01",
    trackingCode: "AA123456789BR",
    carrierStatus: "in_transit",
    lastEventOn: "2026-12-02",
  };
  const codes = monitorShipment(shipped, "2026-12-31").map((a) => a.code);
  assert.ok(codes.includes("ENTREGA_ATRASADA"));
  assert.ok(codes.includes("SEM_MOVIMENTACAO"));
  assert.deepEqual(monitorShipment({ ...shipped, carrierStatus: "delivered", deliveredOn: "2026-12-20" }, "2026-12-31"), []);
  assert.equal(monitorShipment({ ...shipped, carrierStatus: "lost" }, "2026-12-31")[0]?.code, "EXTRAVIO");
  const fail = monitorShipment({ ...shipped, dispatchedOn: "2026-12-28", lastEventOn: "2026-12-30", carrierStatus: "delivery_failed", attempts: 3 }, "2026-12-31");
  assert.equal(fail.find((a) => a.code === "ENTREGA_NAO_REALIZADA")?.level, "critico");
});

test("4.11 · recebimento distingue transportadora e cliente", () => {
  assert.equal(receiptStatus({ carrierStatus: "in_transit", deliveredOn: null }, false).status, "NAO_ENTREGUE");
  assert.equal(receiptStatus({ carrierStatus: "delivered", deliveredOn: "2026-12-20" }, false).status, "ENTREGUE_PELA_TRANSPORTADORA");
  assert.equal(receiptStatus({ carrierStatus: "delivered", deliveredOn: "2026-12-20" }, true).status, "CONFIRMADO_PELO_CLIENTE");
});

test("4.12 · entrega malsucedida e falta de estoque não enviam mensagem", () => {
  assert.equal(failedDeliveryPlan("delivery_failed", 1).next, "AGUARDAR_NOVA_TENTATIVA_DA_TRANSPORTADORA");
  assert.equal(failedDeliveryPlan("delivery_failed", 3).next, "CONFIRMAR_ENDERECO_ANTES_DE_NOVO_ENVIO");
  assert.equal(failedDeliveryPlan("returned_to_sender", 3).next, "DECIDIR_REENVIO_OU_REEMBOLSO");
  assert.equal(failedDeliveryPlan("returned_to_sender", 3).customerMessageSent, false);
  assert.equal(stockOutPlan(false, true).status, "SEM_ESTOQUE");
  assert.equal(stockOutPlan(null, false).status, "ESTOQUE_NAO_CONFIRMADO");
  assert.equal(stockOutPlan(true, true).purchaseEligible, false);
});

test("4.13 · cancelamento depende do ponto do fluxo", () => {
  assert.equal(cancellationPlan("antes_da_compra_c7", false).allowed, true);
  assert.equal(cancellationPlan("comprado_nao_postado", true).path, "PEDIR_CANCELAMENTO_AO_C7_ANTES_DA_POSTAGEM");
  assert.equal(cancellationPlan("postado", true).allowed, false);
  assert.equal(cancellationPlan("entregue", true).refundEligible, false);
});

test("4.14/4.15 · arrependimento 7 dias x garantia C7 30 dias", () => {
  const arr = returnPlan("arrependimento", 5);
  assert.ok(!("error" in arr));
  if ("error" in arr) return;
  assert.equal(arr.withinWindow, true);
  assert.equal(arr.customerRefundIncludesShipping, true);
  assert.equal(arr.returnFreightPaidBy, "loja");
  const tarde = returnPlan("arrependimento", 10);
  assert.ok(!("error" in tarde) && tarde.withinWindow === false);
  const defeito = returnPlan("defeito", 20);
  assert.ok(!("error" in defeito) && defeito.withinWindow === true);
  assert.match(("error" in defeito ? "" : defeito.c7Path), /substitui/);
  const q = refundQuote("arrependimento", 4990, 2750);
  assert.ok(!("error" in q));
  if ("error" in q) return;
  assert.equal(q.refundCents, 7740);
  assert.equal(q.refundEligible, false);
});

test("4 · painel logístico QA não expõe pedidos reais", () => {
  const b = logisticsBoard(c7LaunchMaps);
  assert.equal(b.orders, null);
  assert.equal(b.carriers.length, 9);
  assert.equal(b.costs.length, 3);
  assert.equal(b.mode, "qa-simulacao");
});

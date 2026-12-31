import test from "node:test";
import assert from "node:assert/strict";
import {
  readMoney,
  readRate,
  unitEconomics,
  type SkuInputs,
} from "../src/unit-economics.ts";

const filled: SkuInputs = {
  sku: "SKU-TESTE-1",
  acquisitionCents: 3347,
  freightCents: 1282,
  packCents: 0,
  shopifyBps: 60,
  gatewayBps: 99,
  gatewayFixedCents: 0,
  taxRegime: "unset",
  taxBps: 0,
  cacCents: 0,
  returnReserveBps: 200,
  targetMarginBps: 2000,
  salePriceCents: null,
};

test("2.5 • campo ausente permanece N/D e zero só vale quando explícito", () => {
  const blank = unitEconomics({});
  assert.equal(blank.result, null);
  assert.ok(blank.missing.includes("sku"));
  assert.ok(blank.missing.includes("taxBps"));
  assert.equal(unitEconomics({ ...filled, acquisitionCents: null }).result, null);
  assert.equal(readMoney(""), null);
  assert.equal(readMoney("0"), 0);
  assert.equal(readRate("1,59"), 159);
  const zeroTax = unitEconomics({ ...filled, taxBps: 0 });
  assert.ok(zeroTax.result);
});

test("2.5 • cálculo por SKU é determinístico e inclui custo, frete, taxas, tributo, CAC e reserva", () => {
  const a = unitEconomics(filled).result!;
  const b = unitEconomics({ ...filled }).result!;
  assert.deepEqual(a, b);
  assert.equal(a.sku, "SKU-TESTE-1");
  assert.equal(a.landedCents, 3347 + 1282);
  assert.equal(a.taxRegime, "unset");
  assert.equal(a.persisted, false);
  assert.equal(a.commercial, false);
  assert.ok(a.proposedPriceCents && a.proposedPriceCents > a.landedCents);
  assert.equal(a.salePriceCents, a.proposedPriceCents);
  assert.equal(a.meetsTarget, true);
  assert.equal(a.decision, "NA_META");
  assert.equal(
    a.totalCostCents,
    a.landedCents + a.feesCents! + a.taxCents! + a.cacCents + a.reserveCents!,
  );
});

test("2.5 • preço informado abaixo da meta não é promovido a aprovação comercial", () => {
  const r = unitEconomics({ ...filled, salePriceCents: 4000 }).result!;
  assert.equal(r.salePriceCents, 4000);
  assert.equal(r.meetsTarget, false);
  assert.equal(r.decision, "ABAIXO_DA_META");
  assert.ok(r.marginCents < 0);
  assert.equal(r.commercial, false);
});

test("2.10 • regime fiscal não inventa alíquota e meta impossível não propõe preço", () => {
  assert.equal(
    unitEconomics({ ...filled, taxRegime: "mei", taxBps: null }).result,
    null,
  );
  const inviable = unitEconomics({
    ...filled,
    shopifyBps: 4000,
    gatewayBps: 4000,
    taxBps: 1000,
    returnReserveBps: 1000,
    targetMarginBps: 1000,
  }).result!;
  assert.equal(inviable.decision, "PRECO_INVIAVEL");
  assert.equal(inviable.proposedPriceCents, null);
  assert.equal(inviable.commercial, false);
});

test("2.5 • SKUs distintos não compartilham resultado", () => {
  const a = unitEconomics(filled).result!;
  const b = unitEconomics({
    ...filled,
    sku: "SKU-TESTE-2",
    acquisitionCents: 5000,
  }).result!;
  assert.notEqual(a.proposedPriceCents, b.proposedPriceCents);
  assert.equal(a.sku, "SKU-TESTE-1");
  assert.equal(b.sku, "SKU-TESTE-2");
});

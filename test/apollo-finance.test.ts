import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  apolloFinanceBoard,
  breakEven,
  defaultApolloFinanceConfig,
  freightGap,
  saleEconomics,
  workingCapitalCover,
  zoneForUf,
} from "../src/apollo-finance.ts";
import { c7LaunchMaps } from "../src/operations/c7-catalog.ts";

test("2.10 • taxas Pix e cartão incidem sobre preço + frete cobrado", () => {
  const map = c7LaunchMaps[0];
  const pix = saleEconomics(map, "pix", "sul_sudeste_centro_oeste");
  const card = saleEconomics(map, "card", "sul_sudeste_centro_oeste");
  assert.equal(pix.feeBaseCents, 6599 + 2750);
  assert.equal(pix.gatewayCents, 93);
  assert.equal(pix.shopifyCents, 56);
  assert.equal(card.gatewayCents, 466);
  assert.equal(pix.releasedImmediately, true);
  assert.equal(pix.nfCents, 140);
  assert.equal(pix.packCents, 150);
  assert.equal(pix.returnReserveCents, 330);
  assert.equal(pix.freightGapCents, 2750 - 2731);
  const basic = saleEconomics(map, "pix", "sul_sudeste_centro_oeste", {
    ...defaultApolloFinanceConfig,
    shopifyPlan: "basic",
  });
  assert.equal(basic.shopifyCents, 187);
  assert.ok(card.profitCents < pix.profitCents);
});

test("2.10 • zonas finais C7, preços vigentes e luminária a R$ 49,90", () => {
  assert.equal(zoneForUf("sp"), "sul_sudeste_centro_oeste");
  assert.equal(zoneForUf("DF"), "sul_sudeste_centro_oeste");
  assert.equal(zoneForUf("GO"), "sul_sudeste_centro_oeste");
  assert.equal(zoneForUf("MT"), "sul_sudeste_centro_oeste");
  assert.equal(zoneForUf("MS"), "sul_sudeste_centro_oeste");
  assert.equal(zoneForUf("BA"), "norte_nordeste");
  assert.equal(zoneForUf("AM"), "norte_nordeste");
  assert.equal(zoneForUf("PE"), "norte_nordeste");
  assert.equal(zoneForUf("XX"), null);
  assert.equal(zoneForUf("XX1"), null);
  assert.equal(c7LaunchMaps[2].salePriceCents, 4990);
  const board = apolloFinanceBoard();
  assert.equal(board.rows.length, 12);
  assert.equal(board.config.freight.sul_sudeste_centro_oeste.chargedCents, 2750);
  assert.equal(board.config.freight.sul_sudeste_centro_oeste.realCostCents, 2731);
  assert.equal(board.config.freight.sul_sudeste_centro_oeste.minBusinessDays, 5);
  assert.equal(board.config.freight.sul_sudeste_centro_oeste.maxBusinessDays, 10);
  assert.equal(board.config.freight.norte_nordeste.chargedCents, 3500);
  assert.equal(board.config.freight.norte_nordeste.realCostCents, 3426);
  assert.equal(board.config.freight.norte_nordeste.minBusinessDays, 7);
  assert.equal(board.config.freight.norte_nordeste.maxBusinessDays, 21);
  assert.equal(board.freightGaps.sul_sudeste_centro_oeste, 19);
  assert.equal(board.freightGaps.norte_nordeste, 74);
  assert.equal(freightGap({ chargedCents: 2750, realCostCents: 2731 }), 19);
  const lamp = board.rows.find(
    (r) =>
      r.sku === "LUM-2229-0787" &&
      r.payment === "pix" &&
      r.zone === "norte_nordeste",
  )!;
  assert.equal(lamp.salePriceCents, 4990);
  assert.equal(lamp.nfCents, 120);
  assert.equal(lamp.freightChargedCents, 3500);
  assert.equal(lamp.freightRealCents, 3426);
  assert.equal(lamp.revenueCents, 4990 + 3500);
});

test("2.10 • orçamento 80/20/0, capital zero após pagamento e ponto de equilíbrio", () => {
  const board = apolloFinanceBoard();
  assert.equal(board.budget.totalCents, 10000);
  assert.equal(board.budget.workingCapitalCents, 8000);
  assert.equal(board.budget.returnsCents, 2000);
  assert.equal(board.budget.adsCents, 0);
  assert.equal(board.budget.splitOk, true);
  const capital = workingCapitalCover();
  assert.equal(capital.capitalNeededCents, 0);
  assert.equal(capital.simultaneousOrders, null);
  assert.ok(capital.simultaneousOrdersIfPrepaid >= 1);
  assert.equal(breakEven().salesPerMonth, null);
  const withFixed = breakEven(c7LaunchMaps, {
    ...defaultApolloFinanceConfig,
    shopifyMonthlyCents: 0,
    meiDasEnabled: true,
  });
  assert.equal(withFixed.fixedMonthlyCents, 8815);
  assert.ok(withFixed.salesPerMonth && withFixed.salesPerMonth > 0);
});

test("2.10 • migração 0018 atualiza só o preço da luminária", () => {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i <= 17; i++)
    db.exec(readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"));
  db.exec(
    "UPDATE supplier_skus SET sale_price_cents=4699 WHERE sku='LUM-2229-0787'",
  );
  db.exec(readFileSync("migrations/0018.sql", "utf8"));
  assert.equal(
    db.prepare("SELECT sale_price_cents n FROM supplier_skus WHERE sku='LUM-2229-0787'").get()!
      .n,
    4990,
  );
  assert.equal(
    db.prepare("SELECT sale_price_cents n FROM supplier_skus WHERE sku='KIT-0924-3000'").get()!
      .n,
    6599,
  );
  db.close();
});

test("2.10 • painel oficial não publica a tabela de lucro da fase 2", () => {
  const ui = readFileSync("src/ApolloFinancePanel.tsx", "utf8");
  const main = readFileSync("src/main.tsx", "utf8");
  assert.match(ui, /if \(official\)/);
  assert.match(ui, /Produção · N\/D/);
  assert.equal(main.includes("<CalculatorPanel official={!!state.official} />"), true);
  assert.equal(main.includes("<ApolloFinancePanel official={official} />"), true);
});

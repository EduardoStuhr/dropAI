// APOLLO phase-2 financial control. Pure functions, BRL cents and basis points.
// No persistence, no gateway call, no commercial approval.
import { c7LaunchMaps, nfCents, type C7Map } from "./operations/c7-catalog.ts";

export const paymentMethods = ["pix", "card"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];
export const shopifyPlans = ["advanced", "basic"] as const;
export type ShopifyPlan = (typeof shopifyPlans)[number];
export const freightZones = [
  "sul_sudeste_centro_oeste",
  "norte_nordeste",
] as const;
export type FreightZone = (typeof freightZones)[number];

export const ZONE1_UFS = [
  "SP",
  "RJ",
  "MG",
  "ES",
  "PR",
  "SC",
  "RS",
  "DF",
  "GO",
  "MT",
  "MS",
] as const;
export const ZONE2_UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "MA",
  "PA",
  "PB",
  "PE",
  "PI",
  "RN",
  "RO",
  "RR",
  "SE",
  "TO",
] as const;

export const paymentLabels: Record<PaymentMethod, string> = {
  pix: "Pix · Mercado Pago 0,99% · liberação imediata",
  card: "Cartão à vista · 4,98% · liberação imediata",
};
export const zoneLabels: Record<FreightZone, string> = {
  sul_sudeste_centro_oeste: "Sul, Sudeste e Centro-Oeste",
  norte_nordeste: "Norte e Nordeste",
};

export type FreightZoneConfig = {
  chargedCents: number;
  realCostCents: number;
  minBusinessDays: number;
  maxBusinessDays: number;
  quoteNote: string;
};

export type ApolloFinanceConfig = {
  shopifyPlan: ShopifyPlan;
  shopifyPlanBps: Record<ShopifyPlan, number>;
  gatewayBps: Record<PaymentMethod, number>;
  returnReserveBps: number;
  freight: Record<FreightZone, FreightZoneConfig>;
  monthlyBudgetCents: number;
  workingCapitalShareCents: number;
  returnsShareCents: number;
  adsShareCents: number;
  buyAfterPaymentApproved: boolean;
  shopifyMonthlyCents: number | null;
  meiDasCents: number;
  meiDasEnabled: boolean;
};

export const defaultApolloFinanceConfig: ApolloFinanceConfig = {
  shopifyPlan: "advanced",
  shopifyPlanBps: { advanced: 60, basic: 200 },
  gatewayBps: { pix: 99, card: 498 },
  returnReserveBps: 500,
  freight: {
    sul_sudeste_centro_oeste: {
      chargedCents: 2750,
      realCostCents: 2731,
      minBusinessDays: 5,
      maxBusinessDays: 10,
      quoteNote:
        "Pior caso ES. PAC R$ 22,86 para Porto Alegre, Belo Horizonte e Brasília.",
    },
    norte_nordeste: {
      chargedCents: 3500,
      realCostCents: 3426,
      minBusinessDays: 7,
      maxBusinessDays: 21,
      quoteNote: "Pior caso Manaus. Recife R$ 28,56.",
    },
  },
  monthlyBudgetCents: 10000,
  workingCapitalShareCents: 8000,
  returnsShareCents: 2000,
  adsShareCents: 0,
  buyAfterPaymentApproved: true,
  shopifyMonthlyCents: null,
  meiDasCents: 8815,
  meiDasEnabled: false,
};

const rounded = (n: number, d: number) =>
  Number((2n * BigInt(n) + BigInt(d)) / (2n * BigInt(d)));
const pct = (cents: number, bp: number) => rounded(cents * bp, 10000);
const ceilDiv = (n: number, d: number) =>
  Number((BigInt(n) + BigInt(d) - 1n) / BigInt(d));

export function zoneForUf(uf: string): FreightZone | null {
  const key = uf.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(key)) return null;
  if ((ZONE1_UFS as readonly string[]).includes(key))
    return "sul_sudeste_centro_oeste";
  if ((ZONE2_UFS as readonly string[]).includes(key)) return "norte_nordeste";
  return null;
}

export function freightGap(zone: FreightZoneConfig) {
  return zone.chargedCents - zone.realCostCents;
}

export type SaleRow = {
  sku: string;
  title: string;
  payment: PaymentMethod;
  zone: FreightZone;
  salePriceCents: number;
  freightChargedCents: number;
  freightRealCents: number;
  freightGapCents: number;
  feeBaseCents: number;
  gatewayCents: number;
  shopifyCents: number;
  costCents: number;
  nfCents: number;
  packCents: number;
  returnReserveCents: number;
  revenueCents: number;
  totalCostCents: number;
  profitCents: number;
  releasedImmediately: true;
};

export function saleEconomics(
  map: Pick<
    C7Map,
    "sku" | "title" | "salePriceCents" | "costCents" | "packCents" | "nfBps"
  >,
  payment: PaymentMethod,
  zone: FreightZone,
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
): SaleRow {
  const freight = config.freight[zone];
  const feeBase = map.salePriceCents + freight.chargedCents;
  const gatewayCents = pct(feeBase, config.gatewayBps[payment]);
  const shopifyCents = pct(feeBase, config.shopifyPlanBps[config.shopifyPlan]);
  const nf = nfCents(map.costCents, map.nfBps);
  const returnReserveCents = pct(map.salePriceCents, config.returnReserveBps);
  const revenueCents = map.salePriceCents + freight.chargedCents;
  const totalCostCents =
    map.costCents +
    nf +
    map.packCents +
    freight.realCostCents +
    returnReserveCents +
    gatewayCents +
    shopifyCents;
  return {
    sku: map.sku,
    title: map.title,
    payment,
    zone,
    salePriceCents: map.salePriceCents,
    freightChargedCents: freight.chargedCents,
    freightRealCents: freight.realCostCents,
    freightGapCents: freightGap(freight),
    feeBaseCents: feeBase,
    gatewayCents,
    shopifyCents,
    costCents: map.costCents,
    nfCents: nf,
    packCents: map.packCents,
    returnReserveCents,
    revenueCents,
    totalCostCents,
    profitCents: revenueCents - totalCostCents,
    releasedImmediately: true,
  };
}

export function saleTable(
  maps: readonly C7Map[] = c7LaunchMaps,
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  const rows: SaleRow[] = [];
  for (const map of maps.filter((m) => m.active))
    for (const payment of paymentMethods)
      for (const zone of freightZones)
        rows.push(saleEconomics(map, payment, zone, config));
  return rows;
}

export function monthlyBudget(
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  return {
    totalCents: config.monthlyBudgetCents,
    workingCapitalCents: config.workingCapitalShareCents,
    returnsCents: config.returnsShareCents,
    adsCents: config.adsShareCents,
    splitOk:
      config.workingCapitalShareCents +
        config.returnsShareCents +
        config.adsShareCents ===
      config.monthlyBudgetCents,
  };
}

export function workingCapitalCover(
  maps: readonly C7Map[] = c7LaunchMaps,
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  const capitalNeededCents = config.buyAfterPaymentApproved ? 0 : null;
  const outlays = maps
    .filter((m) => m.active)
    .flatMap((map) =>
      freightZones.map((zone) => {
        const freight = config.freight[zone].realCostCents;
        return map.costCents + nfCents(map.costCents, map.nfBps) + map.packCents + freight;
      }),
    );
  const maxOutlay = outlays.length ? Math.max(...outlays) : 0;
  const simultaneousIfPrepaid =
    maxOutlay > 0
      ? Math.floor(config.workingCapitalShareCents / maxOutlay)
      : 0;
  return {
    rule: "Comprar no C7 somente após pagamento aprovado.",
    capitalNeededCents,
    reserveCents: config.workingCapitalShareCents,
    maxOrderOutlayCents: maxOutlay,
    simultaneousOrdersIfPrepaid: simultaneousIfPrepaid,
    simultaneousOrders:
      capitalNeededCents === 0 ? null : simultaneousIfPrepaid,
    coverageLabel:
      capitalNeededCents === 0
        ? "Capital de compra por pedido: R$ 0,00. A reserva não antecipa o C7."
        : "Cobertura da reserva sobre o maior desembolso C7.",
  };
}

export function fixedMonthlyCents(
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  if (config.shopifyMonthlyCents === null) return null;
  return (
    config.shopifyMonthlyCents +
    (config.meiDasEnabled ? config.meiDasCents : 0)
  );
}

export function breakEven(
  maps: readonly C7Map[] = c7LaunchMaps,
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  const rows = saleTable(maps, config);
  const fixed = fixedMonthlyCents(config);
  const contributions = rows.map((r) => r.profitCents);
  const minProfit = contributions.length ? Math.min(...contributions) : null;
  const sales =
    fixed === null || minProfit === null || minProfit <= 0
      ? null
      : ceilDiv(fixed, minProfit);
  return {
    shopifyMonthlyCents: config.shopifyMonthlyCents,
    meiDasCents: config.meiDasCents,
    meiDasEnabled: config.meiDasEnabled,
    fixedMonthlyCents: fixed,
    minProfitCents: minProfit,
    salesPerMonth: sales,
    reason:
      fixed === null
        ? "Informe o plano Shopify mensal para o ponto de equilíbrio."
        : minProfit !== null && minProfit <= 0
          ? "Contribuição não positiva. Sem ponto de equilíbrio."
          : "Vendas/mês para cobrir os fixos, usando a menor contribuição da tabela.",
  };
}

export function apolloFinanceBoard(
  maps: readonly C7Map[] = c7LaunchMaps,
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  return {
    config,
    rows: saleTable(maps, config),
    budget: monthlyBudget(config),
    capital: workingCapitalCover(maps, config),
    breakEven: breakEven(maps, config),
    freightGaps: {
      sul_sudeste_centro_oeste: freightGap(
        config.freight.sul_sudeste_centro_oeste,
      ),
      norte_nordeste: freightGap(config.freight.norte_nordeste),
    },
    commercial: false as const,
    persisted: false as const,
  };
}

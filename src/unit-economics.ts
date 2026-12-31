// APOLLO unit economics. BRL cents and basis points. Every commercial input is
// explicit, including genuine zeroes. Tax regime is a label only: the rate is
// never inferred. Nothing is persisted, sent to agents or treated as a quote.
export const regimes = [
  "unset",
  "mei",
  "simples",
  "presumido",
  "real",
  "custom",
] as const;
export type Regime = (typeof regimes)[number];
export const regimeLabels: Record<Regime, string> = {
  unset: "Regime não informado",
  mei: "MEI · alíquota ainda pendente",
  simples: "Simples · alíquota ainda pendente",
  presumido: "Lucro presumido · alíquota ainda pendente",
  real: "Lucro real · alíquota ainda pendente",
  custom: "Alíquota informada pelo titular",
};

export type SkuInputs = {
  sku: string;
  acquisitionCents: number | null;
  freightCents: number | null;
  packCents: number | null;
  shopifyBps: number | null;
  gatewayBps: number | null;
  gatewayFixedCents: number | null;
  taxRegime: Regime | null;
  taxBps: number | null;
  cacCents: number | null;
  returnReserveBps: number | null;
  targetMarginBps: number | null;
  salePriceCents: number | null;
};

const moneyKeys = [
  "acquisitionCents",
  "freightCents",
  "packCents",
  "gatewayFixedCents",
  "cacCents",
] as const;
const rateKeys = [
  "shopifyBps",
  "gatewayBps",
  "taxBps",
  "returnReserveBps",
  "targetMarginBps",
] as const;

const money = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 100000000;
const rate = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 10000;
const skuOk = (s: unknown): s is string =>
  typeof s === "string" &&
  s.trim() === s &&
  s.length >= 1 &&
  s.length <= 64 &&
  !/[\u0000-\u001f]/.test(s);

const rounded = (n: number, d: number) =>
  Number((2n * BigInt(n) + BigInt(d)) / (2n * BigInt(d)));
const pct = (cents: number, bp: number) => rounded(cents * bp, 10000);
const ceilDiv = (n: number, d: number) =>
  Number((BigInt(n) + BigInt(d) - 1n) / BigInt(d));

export function readMoney(raw: string) {
  const s = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  const value = Number(whole + fraction.padEnd(2, "0"));
  return money(value) ? value : null;
}
export function readRate(raw: string) {
  const s = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  const value = Number(whole + fraction.padEnd(2, "0"));
  return rate(value) ? value : null;
}

type Ready = {
  sku: string;
  acquisitionCents: number;
  freightCents: number;
  packCents: number;
  shopifyBps: number;
  gatewayBps: number;
  gatewayFixedCents: number;
  taxRegime: Regime;
  taxBps: number;
  cacCents: number;
  returnReserveBps: number;
  targetMarginBps: number;
};

function evaluate(i: Ready & { salePriceCents: number }) {
  const shopify = pct(i.salePriceCents, i.shopifyBps),
    gateway = pct(i.salePriceCents, i.gatewayBps) + i.gatewayFixedCents,
    tax = pct(i.salePriceCents, i.taxBps),
    reserve = pct(i.salePriceCents, i.returnReserveBps);
  const landed = i.acquisitionCents + i.freightCents + i.packCents;
  const fees = shopify + gateway;
  const totalCost = landed + fees + tax + i.cacCents + reserve;
  const marginCents = i.salePriceCents - totalCost;
  const marginBps =
    i.salePriceCents > 0 ? rounded(marginCents * 10000, i.salePriceCents) : null;
  return {
    shopifyCents: shopify,
    gatewayCents: gateway,
    taxCents: tax,
    reserveCents: reserve,
    landedCents: landed,
    feesCents: fees,
    totalCostCents: totalCost,
    marginCents,
    marginBps,
  };
}

function propose(i: Ready) {
  const fixed =
    i.acquisitionCents +
    i.freightCents +
    i.packCents +
    i.gatewayFixedCents +
    i.cacCents;
  const burden =
    i.shopifyBps +
    i.gatewayBps +
    i.taxBps +
    i.returnReserveBps +
    i.targetMarginBps;
  if (burden >= 10000) return null;
  let price = Math.max(1, ceilDiv(fixed * 10000, 10000 - burden));
  for (let n = 0; n < 10000 && price <= 100000000; n++, price++) {
    const row = evaluate({ ...i, taxRegime: "custom", salePriceCents: price });
    if (row.marginBps !== null && row.marginBps >= i.targetMarginBps) return price;
  }
  return null;
}

export function apolloFromC7(
  map: {
    sku: string;
    costCents: number;
    packCents: number;
    nfBps: number;
    salePriceCents: number;
  },
  extras: Partial<SkuInputs> & { includeNf?: boolean } = {},
) {
  const nf =
    extras.includeNf === false
      ? 0
      : Math.round((map.costCents * map.nfBps) / 10000);
  return unitEconomics({
    sku: map.sku,
    acquisitionCents: map.costCents + nf,
    freightCents: extras.freightCents ?? null,
    packCents: map.packCents,
    shopifyBps: extras.shopifyBps ?? null,
    gatewayBps: extras.gatewayBps ?? null,
    gatewayFixedCents: extras.gatewayFixedCents ?? null,
    taxRegime: extras.taxRegime ?? null,
    taxBps: extras.taxBps ?? null,
    cacCents: extras.cacCents ?? null,
    returnReserveBps: extras.returnReserveBps ?? null,
    targetMarginBps: extras.targetMarginBps ?? null,
    salePriceCents: extras.salePriceCents ?? map.salePriceCents,
  });
}

export function unitEconomics(input: Partial<SkuInputs>) {
  const missing: string[] = [];
  if (!skuOk(input.sku)) missing.push("sku");
  for (const k of moneyKeys) if (!money(input[k])) missing.push(k);
  for (const k of rateKeys) if (!rate(input[k])) missing.push(k);
  if (!input.taxRegime || !regimes.includes(input.taxRegime))
    missing.push("taxRegime");
  if (input.salePriceCents !== null && input.salePriceCents !== undefined) {
    if (!money(input.salePriceCents) || input.salePriceCents < 1)
      missing.push("salePriceCents");
  }
  if (missing.length) return { missing, result: null };

  const base: Ready = {
    sku: input.sku as string,
    acquisitionCents: input.acquisitionCents as number,
    freightCents: input.freightCents as number,
    packCents: input.packCents as number,
    shopifyBps: input.shopifyBps as number,
    gatewayBps: input.gatewayBps as number,
    gatewayFixedCents: input.gatewayFixedCents as number,
    taxRegime: input.taxRegime as Regime,
    taxBps: input.taxBps as number,
    cacCents: input.cacCents as number,
    returnReserveBps: input.returnReserveBps as number,
    targetMarginBps: input.targetMarginBps as number,
  };
  const proposed = propose(base);
  const price =
    input.salePriceCents == null ? proposed : (input.salePriceCents as number);
  if (price == null)
    return {
      missing: [],
      result: {
        ...base,
        proposedPriceCents: null,
        salePriceCents: null,
        decision: "PRECO_INVIAVEL" as const,
        shopifyCents: null,
        gatewayCents: null,
        taxCents: null,
        reserveCents: null,
        landedCents:
          base.acquisitionCents + base.freightCents + base.packCents,
        feesCents: null,
        totalCostCents: null,
        marginCents: null,
        marginBps: null,
        meetsTarget: false,
        persisted: false,
        commercial: false,
      },
    };
  const row = evaluate({ ...base, salePriceCents: price });
  return {
    missing: [],
    result: {
      ...base,
      ...row,
      proposedPriceCents: proposed,
      salePriceCents: price,
      decision:
        row.marginBps !== null && row.marginBps >= base.targetMarginBps
          ? ("NA_META" as const)
          : ("ABAIXO_DA_META" as const),
      meetsTarget:
        row.marginBps !== null && row.marginBps >= base.targetMarginBps,
      persisted: false,
      commercial: false,
    },
  };
}

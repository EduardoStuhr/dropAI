import type { Row } from "../core.ts";
function check(condition: unknown): asserts condition {
  if (!condition) throw Error("Observação nacional inválida");
}
function exact(x: Row, keys: string[]) {
  check(
    x &&
      typeof x === "object" &&
      !Array.isArray(x) &&
      Object.keys(x).length === keys.length &&
      keys.every((k) => Object.hasOwn(x, k)),
  );
}

// Only fixed classes and numeric observations are accepted. No personal CEP,
// supplier notes, order IDs, names, addresses, fiscal codes or credentials.
export const brazilUFs = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;
export const nationalMoney = [
  "freightCents",
  "serviceFeeCents",
  "packagingCents",
  "invoiceFeeCents",
  "subscriptionCents",
] as const;
const enumValue = (v: unknown, values: readonly string[]) =>
  typeof v === "string" && values.includes(v);
const integerOrNull = (v: unknown, max: number): v is number | null =>
  v === null ||
  (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max);

export function nationalInput(x: Row) {
  exact(x, [
    "availability",
    "stockUnits",
    "quoteUF",
    "businessDays",
    ...nationalMoney,
    "invoiceRateBps",
    "packaging",
    "invoice",
  ]);
  check(enumValue(x.availability, ["announced", "unavailable", "unknown"]));
  check(integerOrNull(x.stockUnits, 1000000));
  check(
    x.stockUnits === null ||
      x.availability === (x.stockUnits === 0 ? "unavailable" : "announced"),
  );
  check(x.quoteUF === null || enumValue(x.quoteUF, brazilUFs));
  check(integerOrNull(x.businessDays, 365));
  check(x.businessDays !== 0);
  check(nationalMoney.every((k) => integerOrNull(x[k], 10000000)));
  // A freight value/delivery time is allowed only as an estimate from a public
  // reference postal code. Only the UF is retained; the CEP itself is never stored.
  check(
    x.quoteUF !== null || (x.freightCents === null && x.businessDays === null),
  );
  check(
    x.quoteUF === null || x.freightCents !== null || x.businessDays !== null,
  );
  check(integerOrNull(x.invoiceRateBps, 10000));
  check(enumValue(x.packaging, ["neutral", "other", "unknown"]));
  check(enumValue(x.invoice, ["supplier", "merchant", "unknown"]));
  return {
    availability: x.availability as "announced" | "unavailable" | "unknown",
    stockUnits: x.stockUnits as number | null,
    quoteUF: x.quoteUF as string | null,
    businessDays: x.businessDays as number | null,
    freightCents: x.freightCents as number | null,
    serviceFeeCents: x.serviceFeeCents as number | null,
    packagingCents: x.packagingCents as number | null,
    invoiceFeeCents: x.invoiceFeeCents as number | null,
    subscriptionCents: x.subscriptionCents as number | null,
    invoiceRateBps: x.invoiceRateBps as number | null,
    packaging: x.packaging as "neutral" | "other" | "unknown",
    invoice: x.invoice as "supplier" | "merchant" | "unknown",
  };
}

// Cost fields always remain advertised / observed, not settlement or margin.
// Recurring subscription and unverified percentage base must never be included.
export function nationalSummary(
  amount: number | null,
  n: ReturnType<typeof nationalInput>,
) {
  const known = [
    n.freightCents,
    n.serviceFeeCents,
    n.packagingCents,
    n.invoiceFeeCents,
  ];
  const missing = [
    ...(amount === null ? ["item"] : []),
    ...(n.freightCents === null ? ["frete"] : []),
    ...(n.serviceFeeCents === null ? ["taxa por pedido"] : []),
    ...(n.packagingCents === null ? ["embalagem"] : []),
    ...(n.invoiceFeeCents === null ? ["emissão fiscal"] : []),
    "tributos",
    "taxas de venda",
    "devoluções",
    "alocação mensal",
    "aquisição de clientes",
  ];
  return {
    // Only a per-unit item + posted freight can form a partial delivered cost.
    // All remaining terms must still be verified separately.
    partialDeliveredCents:
      amount === null || n.freightCents === null
        ? null
        : amount + known.reduce<number>((a, b) => a + (b ?? 0), 0),
    incomplete: true,
    missing,
    excludesSubscription: true,
    percentageNotApplied: true,
    identity: "EAN e NCM pendentes",
    shipmentVerified: false,
    stockConfirmed: false,
    approval: "NO-GO",
  };
}

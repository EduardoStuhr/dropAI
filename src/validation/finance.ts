// Contract for future reconciled, non-overlapping BRL totals over one closed cohort.
// No importer or API accepts these values. Never adapt a manual price or CJ estimate.
const lines = [
  "revenue",
  "goods",
  "carriage",
  "duties",
  "fees",
  "returns",
  "processing",
  "marketing",
  "newCustomers",
] as const;
type Metric = (typeof lines)[number];
export type Line = {
  metric: Metric;
  sourceId: string;
  sku: string;
  market: string;
  currency: string;
  unit: string;
  start: number;
  end: number;
  validUntil: number;
  reviewedAt: number;
  state: string;
  method: string;
  amount: number;
};
const round = (a: bigint, b: bigint) =>
  Number((a < 0n ? -1n : 1n) * ((2n * (a < 0n ? -a : a) + b) / (2n * b)));
export function reconciled(linesIn: readonly Line[], sku: string, now: number) {
  if (
    !sku ||
    !Number.isSafeInteger(now) ||
    linesIn.length !== lines.length ||
    new Set(linesIn.map((x) => x.sourceId)).size !== lines.length
  )
    return null;
  const { start, end } = linesIn[0];
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start <= 0 ||
    start >= end ||
    end > now
  )
    return null;
  const n = {} as Record<Metric, bigint>;
  for (const key of lines) {
    const r = linesIn.find((x) => x.metric === key);
    if (
      !r ||
      typeof r.sourceId !== "string" ||
      !r.sourceId.trim() ||
      r.sku !== sku ||
      r.market !== "BR" ||
      r.currency !== "BRL" ||
      r.unit !== (key === "newCustomers" ? "customers" : "cents") ||
      r.start !== start ||
      r.end !== end ||
      r.state !== "reviewed" ||
      r.method !== "settled" ||
      !Number.isSafeInteger(r.reviewedAt) ||
      r.reviewedAt < end ||
      r.reviewedAt > now ||
      !Number.isSafeInteger(r.validUntil) ||
      r.validUntil <= now ||
      !Number.isSafeInteger(r.amount) ||
      r.amount < 0 ||
      r.amount > 1_000_000_000_000
    )
      return null;
    n[key] = BigInt(r.amount);
  }
  if (!n.revenue || !n.newCustomers) return null;
  const c =
    n.revenue -
    n.goods -
    n.carriage -
    n.duties -
    n.fees -
    n.returns -
    n.processing;
  if (
    c > BigInt(Number.MAX_SAFE_INTEGER) ||
    c < BigInt(Number.MIN_SAFE_INTEGER)
  )
    return null;
  const bps = round(c * 10000n, n.revenue);
  if (!Number.isSafeInteger(bps)) return null;
  return {
    contributionCents: Number(c),
    marginBps: bps,
    cacCents: round(n.marketing, n.newCustomers),
  };
}

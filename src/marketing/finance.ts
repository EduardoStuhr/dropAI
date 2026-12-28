import { demos } from "./scenarios.ts";
import { calculate, keys, type Inputs } from "../economics.ts";
export const budgets = [30000, 50000, 100000, 200000, 500000];
export const scenarios = ["Pessimista", "Base", "Otimista"];
export type Simulation = Omit<Inputs, "ads" | "investment" | "days"> & {
  cpm: number | null;
  ctr: number | null;
  cvr: number | null;
};
export const assumptions = (n: number): Simulation => {
  const { ads, investment, days, ...rest } = demos[scenarios[n]];
  return {
    ...rest,
    cpm: [3200, 2000, 1400][n],
    ctr: [80, 150, 200][n],
    cvr: [90, 200, 300][n],
  };
};
const divide = (a: number, b: number, mult = 1, up = false) => {
  if (!b) return null;
  const n = BigInt(a) * BigInt(mult),
    d = BigInt(b);
  return Number(up ? (n + d - 1n) / d : (2n * n + d) / (2n * d));
};
export function forecast(budget: number, s: Partial<Simulation>) {
  if (!budgets.includes(budget)) return null;
  const { cpm, ctr, cvr } = s;
  if (
    cpm == null ||
    ctr == null ||
    cvr == null ||
    ![cpm, ctr, cvr].every(Number.isSafeInteger) ||
    cpm < 100 ||
    cpm > 1000000 ||
    ctr < 0 ||
    ctr > 10000 ||
    cvr < 0 ||
    cvr > 10000
  )
    return null;
  // The 006A per-order model supplies returns, landed costs, fees and net sales.
  // Charge the whole media budget exactly once, even with no conversions.
  const unit = calculate({ ...s, ads: 0, investment: 0, days: 0 }, 1).result;
  if (!unit) return null;
  const impressions = divide(budget, cpm, 1000)!,
    clicks = divide(impressions * ctr, 10000)!,
    orders = divide(clicks * cvr, 10000)!;
  const per = unit.contribution,
    gross = s.price! * orders,
    net = unit.revenue * orders,
    contribution = per * orders;
  const after = contribution - budget,
    operating = after - s.fixed!,
    tax = divide(Math.max(0, operating), 10000, s.profitTax!)!;
  const cash = (unit.delivered + s.other!) * orders + budget + s.fixed! + tax;
  const breakEven = per > 0 ? divide(budget + s.fixed!, per, 1, true) : null;
  return {
    budget,
    day: divide(budget, 30),
    impressions,
    clicks,
    orders,
    cpm,
    ctr,
    cvr,
    cpc: divide(budget, clicks),
    cac: divide(budget + s.other! * orders, orders),
    roas: divide(net, budget, 100),
    gross,
    net,
    contribution,
    after,
    operating,
    tax,
    result: operating - tax,
    cash,
    breakEven,
    breakRoas:
      breakEven === null
        ? null
        : divide(unit.revenue, budget, 100 * breakEven, true),
    maxSpend: contribution < s.fixed! ? null : contribution - s.fixed!,
  };
}
export const costs = keys.filter(
  (k): k is Exclude<typeof k, "ads" | "days" | "investment"> =>
    !["ads", "days", "investment"].includes(k),
);
export const sources = ["Meta", "TikTok", "Google Ads", "GA4"] as const;
type Source = (typeof sources)[number];
type Metric = {
  source: Source;
  id: string;
  day: string;
  unit: "impressões" | "cliques" | "sessões" | "BRL_centavos";
  value: number;
  synthetic: true;
};
export const samples: Metric[] = sources.map((source, i) => ({
  source,
  id: "DEMO-" + i,
  day: "2026-12-01",
  unit: (["impressões", "cliques", "BRL_centavos", "sessões"] as const)[i],
  value: [1200, 52, 3999, 31][i],
  synthetic: true,
}));
// Normalized daily aggregates, never raw events or visitor identifiers.
export function normalize(rows: Metric[]) {
  const seen = new Map<string, Metric>();
  for (const r of rows) {
    if (
      Object.keys(r).sort().join() !== "day,id,source,synthetic,unit,value" ||
      !sources.includes(r.source) ||
      r.synthetic !== true ||
      typeof r.id !== "string" ||
      typeof r.day !== "string" ||
      !/^DEMO-\d{1,6}$/.test(r.id) ||
      !/^20\d\d-\d\d-\d\d$/.test(r.day) ||
      !Number.isFinite(Date.parse(r.day)) ||
      new Date(r.day).toISOString().slice(0, 10) !== r.day ||
      !(r.source === "GA4"
        ? r.unit === "sessões"
        : ["impressões", "cliques", "BRL_centavos"].includes(r.unit)) ||
      !Number.isSafeInteger(r.value) ||
      r.value < 0
    )
      throw Error("Agregado sintético inválido");
    const key = [r.source, r.day, r.id].join("/");
    const old = seen.get(key);
    if (old && (old.value !== r.value || old.unit !== r.unit))
      throw Error("Conflito de métricas");
    seen.set(key, r);
  }
  return [...seen.values()];
}

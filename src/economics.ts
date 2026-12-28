// BRL minor units, rates in basis points. Each expected per-order line is
// rounded half up once. All input is explicit, including genuine zeroes.
export const labels = {
  price: "Preço bruto",
  acquisition: "Aquisição",
  freight: "Frete de ida",
  pack: "Embalagem",
  processing: "Processamento fixo",
  duty: "Tributos de entrada",
  reverse: "Frete por retorno",
  loss: "Perda adicional por retorno",
  returns: "Pedidos reembolsados",
  salesTax: "Tributos sobre receita efetiva",
  payment: "Pagamento sobre bruto",
  platform: "Shopify sobre bruto",
  profitTax: "Tributo sobre lucro positivo",
  ads: "Mídia de aquisição por pedido",
  other: "Outros custos de aquisição de cliente por pedido",
  fixed: "Fixos mensais",
  days: "Dias de caixa",
  investment: "Aporte inicial sem giro",
};
export type Key = keyof typeof labels;
export type Inputs = Record<Key, number | null>;
export const keys = Object.keys(labels) as Key[];
export const rates: Key[] = [
  "returns",
  "salesTax",
  "payment",
  "platform",
  "profitTax",
];
export const volumes = [10, 50, 100, 500, 1000];
export const unit = (k: Key) =>
  rates.includes(k) ? "%" : k === "days" ? "dias" : "R$";
export function readValue(k: Key, raw: string) {
  const s = raw.trim().replace(",", ".");
  if (!(k === "days" ? /^\d+$/ : /^\d+(\.\d{1,2})?$/).test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  const value =
    k === "days" ? Number(whole) : Number(whole + fraction.padEnd(2, "0"));
  return valid(k, value) ? value : null;
}
function valid(k: Key, x: unknown): x is number {
  return (
    typeof x === "number" &&
    Number.isSafeInteger(x) &&
    x >= 0 &&
    x <= (rates.includes(k) ? 10000 : k === "days" ? 365 : 100000000)
  );
}
const rounded = (n: number, d: number) =>
  Number((2n * BigInt(n) + BigInt(d)) / (2n * BigInt(d)));
const pct = (c: number, bp: number) => rounded(c * bp, 10000);
const ceil = (n: number, d: number) =>
  Number((BigInt(n) + BigInt(d) - 1n) / BigInt(d));
export function calculate(inputs: Partial<Inputs>, orders: number) {
  if (!Number.isInteger(orders) || orders < 1 || orders > 1000)
    throw Error("Volume inválido");
  const missing = keys.filter((k) => !valid(k, inputs[k]));
  if (missing.length) return { missing, result: null };
  const i = inputs as Record<Key, number>;
  const refunds = pct(i.price, i.returns),
    revenue = i.price - refunds;
  const reserve = pct(i.loss, i.returns),
    reverse = pct(i.reverse, i.returns);
  const tax = pct(revenue, i.salesTax),
    payment = pct(i.price, i.payment),
    platform = pct(i.price, i.platform);
  const delivered =
    i.acquisition +
    i.freight +
    i.pack +
    i.processing +
    i.duty +
    tax +
    payment +
    platform +
    reverse +
    reserve;
  // Exactly one new customer per paid order. No repeat sales or salvage credit.
  const cac = i.ads + i.other,
    margin = revenue - delivered,
    contribution = margin - cac;
  const operating = contribution * orders - i.fixed;
  const profitTax = pct(Math.max(0, operating), i.profitTax),
    net = operating - profitTax;
  const working = ceil(((delivered + cac) * orders + i.fixed) * i.days, 30);
  return {
    missing,
    result: {
      orders,
      refunds,
      revenue,
      reserve,
      reverse,
      tax,
      payment,
      platform,
      delivered,
      cac,
      margin,
      contribution,
      operating,
      profitTax,
      net,
      working,
      gross: i.price * orders,
      effective: revenue * orders,
      monthlyContribution: contribution * orders,
      maxCac:
        margin - ceil(i.fixed, orders) >= 0
          ? margin - ceil(i.fixed, orders)
          : null,
      roas100: i.ads ? rounded(revenue * 100, i.ads) : null,
      breakEven: contribution > 0 ? ceil(i.fixed, contribution) : null,
      payback100: net > 0 ? ceil((i.investment + working) * 100, net) : null,
    },
  };
}
export function sensitivity(x: Inputs, n: number) {
  const base = calculate(x, n).result;
  if (!base) return [];
  return [...keys, "volume" as const].flatMap((k) =>
    [-1, 1].map((direction) => {
      const old = k === "volume" ? n : x[k]!;
      const value =
        old + direction * (k === "volume" ? 1 : k === "days" ? 1 : 100);
      const v = k === "volume" ? value : n;
      const r =
        v < 1 || v > 1000
          ? null
          : calculate(k === "volume" ? x : { ...x, [k]: value }, v).result;
      return { key: k, direction, value, delta: r ? r.net - base.net : null };
    }),
  );
}
// Explicit fictitious parameters, never a supplier offer or assessment input.
export const demos: Record<string, Inputs> = Object.fromEntries(
  ["Pessimista", "Base", "Otimista"].map((name, j) => [
    name,
    {
      price: 5000,
      acquisition: [2500, 1800, 1500][j],
      freight: [1500, 900, 600][j],
      pack: 200,
      processing: 100,
      duty: 0,
      reverse: 900,
      loss: 200,
      returns: [1200, 500, 200][j],
      salesTax: 600,
      payment: 350,
      platform: 100,
      profitTax: 0,
      ads: [1500, 800, 500][j],
      other: 100,
      fixed: 30000,
      days: 15,
      investment: 100000,
    },
  ]),
);

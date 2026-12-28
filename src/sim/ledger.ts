import { fixture as f } from "./fixtures.ts";
export const accounts = {
  gross: "Venda bruta",
  discount: "Desconto",
  shipping: "Frete cobrado",
  capture: "Captura",
  fees: "Taxas",
  tax: "Tributos simulados",
  processing: "Processamento",
  purchase: "Aquisição",
  freight: "Frete de saída",
  reverse: "Logística reversa",
  refund: "Reembolso",
  chargeback: "Estorno de disputa",
  loss: "Perda reclassificada",
  asset: "Ativo recuperado",
};
export type Category = keyof typeof accounts;
export type Line = {
  id: string;
  event: string;
  order: string;
  day: number;
  category: Category;
  amount: number;
  cash: number;
  profit: number;
  currency: "BRL";
};
export const rate = (base: number, bps: number) =>
  Math.floor((base * bps + 5000) / 10000);
export const tax = (net: number) => rate(net, f.taxBP);
export function summarize(lines: Line[], order = "", day = 0, category = "") {
  const list = lines.filter(
    (x) =>
      (!order || x.order === order) &&
      (!day || x.day === day) &&
      (!category || x.category === category),
  );
  const sums = Object.fromEntries(
    Object.keys(accounts).map((k) => [k, 0]),
  ) as Record<Category, number>;
  let cash = 0,
    profit = 0;
  for (const l of list) {
    sums[l.category] += l.amount;
    cash += l.cash;
    profit += l.profit;
  }
  return {
    sums,
    cash,
    profit,
    net:
      sums.gross -
      sums.discount +
      sums.shipping -
      sums.refund -
      sums.chargeback,
    list,
  };
}
export type Post = (category: Category, amount: number) => void;
export function writer(
  lines: Line[],
  event: string,
  order: string,
  day: number,
): Post {
  return (category, amount) => {
    if (!Number.isSafeInteger(amount)) throw Error("Lançamento inválido");
    if (amount === 0) return;
    const capture = category === "capture",
      sale = category === "gross" || category === "shipping",
      discount = category === "discount";
    const cash = capture
      ? amount
      : sale || discount || category === "asset" || category === "loss"
        ? 0
        : -amount;
    const profit = capture
      ? 0
      : sale
        ? amount
        : category === "asset"
          ? amount
          : category === "loss"
            ? 0
            : -amount;
    // Purchase is expensed when dispatched. Loss identifies an existing cost, recovery moves it into a non-cash asset.
    lines.push({
      id: "DEMO-L" + (lines.length + 1),
      event,
      order,
      day,
      category,
      amount,
      cash,
      profit,
      currency: "BRL",
    });
  };
}

import type { Inputs } from "../economics.ts";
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

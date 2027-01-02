// Production path: only real observations or explicit empty states.
// No demo catalog, ranking, synthetic revenue or inferred commercial totals.
export const officialPages = [0, 1, 10, 14, 15, 20] as const;

export function officialPage(page: number) {
  return (officialPages as readonly number[]).includes(page) ? page : 0;
}

export function commercialEmpty() {
  return {
    orders: null,
    revenueCents: null,
    marginCents: null,
    profitCents: null,
    empty: true as const,
    reason: "Pedidos não integrados · receita e margem N/D.",
  };
}

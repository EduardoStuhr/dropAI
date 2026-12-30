// Manual QA worksheet, one BRL settlement period, no access to financial accounts.
export const amounts = {
  captured: "Capturas liquidadas no período",
  fees: "Taxas debitadas pelo gateway",
  refunded: "Reembolsos debitados",
  disputes: "Contestações debitadas à parte",
  withheld: "Novas retenções",
  released: "Retenções anteriores liberadas",
  received: "Repasse líquido recebido",
};
type Key = keyof typeof amounts;
export function reconcile(input: Partial<Record<Key, string>>) {
  const values = {} as Record<Key, number>;
  for (const k of Object.keys(amounts) as Key[]) {
    const v = input[k];
    if (typeof v !== "string" || !/^\d{1,8}(?:[.,]\d{1,2})?$/.test(v))
      return null;
    const [whole, fraction = ""] = v.split(/[.,]/);
    values[k] = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  }
  const expected =
    values.captured +
    values.released -
    values.fees -
    values.refunded -
    values.disputes -
    values.withheld;
  return {
    expected,
    difference: values.received - expected,
    received: values.received,
    profit: null,
    approved: false,
  };
}

// QA-only manual purchase instruction for C7. Never calls Gubo or C7 checkout.
import { resolveC7Map, type C7Map } from "./c7-catalog.ts";
import { gates } from "./order-pipeline.ts";

export type Shipping = {
  name: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
  city: string;
  uf: string;
  postalCode: string;
  phone: string | null;
};

export type ManualPurchase = {
  supplier: "C7 Drop";
  mode: "manual";
  url: string;
  quantity: number;
  sku: string;
  shopProductId: string;
  shipping: Shipping;
  packCents: number;
  costCents: number;
  nfOptional: boolean;
  gubo: false;
  dispatchEligible: false;
  paymentEligible: false;
  production: false;
};

const ufOk = (v: string) => /^[A-Z]{2}$/.test(v);
const cepOk = (v: string) => /^\d{8}$/.test(v);
const textOk = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim() === v && v.length >= 1 && v.length <= max;

export function inspectShipping(raw: unknown): Shipping | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { error: "ENVIO_INVALIDO" };
  const x = raw as Record<string, unknown>;
  if (
    !textOk(x.name, 80) ||
    !textOk(x.street, 120) ||
    !textOk(x.number, 20) ||
    !(x.complement === null || textOk(x.complement, 80)) ||
    !textOk(x.district, 80) ||
    !textOk(x.city, 80) ||
    typeof x.uf !== "string" ||
    !ufOk(x.uf) ||
    typeof x.postalCode !== "string" ||
    !cepOk(x.postalCode) ||
    !(x.phone === null || textOk(x.phone, 20))
  )
    return { error: "ENVIO_INVALIDO" };
  return x as Shipping;
}

export function manualPurchaseInstruction(
  key: string,
  quantity: number,
  shippingRaw: unknown,
  maps?: readonly C7Map[],
): { ok: true; instruction: ManualPurchase } | { ok: false; error: string } {
  if (gates.production || gates.dispatch || gates.payment || gates.supplierWrite)
    return { ok: false, error: "PRODUCAO_BLOQUEADA" };
  const map = resolveC7Map(key, maps);
  if (!map) return { ok: false, error: "FORNECEDOR_NAO_RESOLVIDO" };
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100)
    return { ok: false, error: "QUANTIDADE_INVALIDA" };
  const shipping = inspectShipping(shippingRaw);
  if ("error" in shipping) return { ok: false, error: shipping.error };
  return {
    ok: true,
    instruction: {
      supplier: "C7 Drop",
      mode: "manual",
      url: map.supplierUrl,
      quantity,
      sku: map.sku,
      shopProductId: map.shopProductId,
      shipping,
      packCents: map.packCents,
      costCents: map.costCents,
      nfOptional: map.nfOptional,
      gubo: false,
      dispatchEligible: false,
      paymentEligible: false,
      production: false,
    },
  };
}

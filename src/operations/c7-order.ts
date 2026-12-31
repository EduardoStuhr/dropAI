// QA-only manual purchase instruction for C7. Never calls Gubo or C7 checkout.
import { nfCents, resolveC7Map, type C7Map } from "./c7-catalog.ts";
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

export const TITAN_C7_ACTOR = "TITAN" as const;
export const titanC7Steps = [
  "Validar endereço de entrega",
  "Validar produto e fornecedor C7",
  "Solicitar nota fiscal de 4% no pedido C7",
  "Compra e pagamento no C7 permanecem bloqueados",
] as const;

export type TitanC7Task = {
  actor: typeof TITAN_C7_ACTOR;
  owner: typeof TITAN_C7_ACTOR;
  title: string;
  sku: string;
  shopProductId: string;
  nfCents: number;
  steps: typeof titanC7Steps;
  nfStep: "Solicitar nota fiscal de 4% no pedido C7";
  status: "Bloqueado";
  dispatchEligible: false;
  paymentEligible: false;
  production: false;
  supplierWrite: false;
};

export type ManualPurchase = {
  actor: typeof TITAN_C7_ACTOR;
  owner: typeof TITAN_C7_ACTOR;
  supplier: "C7 Drop";
  mode: "manual";
  url: string;
  quantity: number;
  sku: string;
  shopProductId: string;
  shipping: Shipping;
  packCents: number;
  costCents: number;
  nfBps: number;
  nfCents: number;
  totalCents: number;
  nfOptional: false;
  nfInstruction: string;
  steps: typeof titanC7Steps;
  gubo: false;
  dispatchEligible: false;
  paymentEligible: false;
  production: false;
  supplierWrite: false;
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
  const itemNf = nfCents(map.costCents, map.nfBps);
  const nfLabel = (itemNf / 100).toFixed(2).replace(".", ",");
  return {
    ok: true,
    instruction: {
      actor: TITAN_C7_ACTOR,
      owner: TITAN_C7_ACTOR,
      supplier: "C7 Drop",
      mode: "manual",
      url: map.supplierUrl,
      quantity,
      sku: map.sku,
      shopProductId: map.shopProductId,
      shipping,
      packCents: map.packCents,
      costCents: map.costCents,
      nfBps: map.nfBps,
      nfCents: itemNf,
      totalCents: (map.costCents + itemNf) * quantity + map.packCents,
      nfOptional: false,
      nfInstruction:
        "TITAN solicita nota fiscal no pedido C7. NF obrigatória: +4% do valor do produto (R$ " +
        nfLabel +
        " por item).",
      steps: titanC7Steps,
      gubo: false,
      dispatchEligible: false,
      paymentEligible: false,
      production: false,
      supplierWrite: false,
    },
  };
}

export function titanC7Task(map: C7Map): TitanC7Task {
  return {
    actor: TITAN_C7_ACTOR,
    owner: TITAN_C7_ACTOR,
    title: "Compra C7 · " + map.sku,
    sku: map.sku,
    shopProductId: map.shopProductId,
    nfCents: nfCents(map.costCents, map.nfBps),
    steps: titanC7Steps,
    nfStep: "Solicitar nota fiscal de 4% no pedido C7",
    status: "Bloqueado",
    dispatchEligible: false,
    paymentEligible: false,
    production: false,
    supplierWrite: false,
  };
}

export function titanC7Board(maps: readonly C7Map[] = []): TitanC7Task[] {
  return maps.filter((m) => m.active).map(titanC7Task);
}

export function titanC7Log(instruction: ManualPurchase) {
  return {
    actor: TITAN_C7_ACTOR,
    task: "Compra C7 · " + instruction.sku,
    status: "Bloqueado",
    result: {
      owner: TITAN_C7_ACTOR,
      sku: instruction.sku,
      quantity: instruction.quantity,
      url: instruction.url,
      nfCents: instruction.nfCents,
      nfStep: titanC7Steps[2],
      dispatchEligible: false,
      paymentEligible: false,
      production: false,
      supplierWrite: false,
    },
  };
}

export async function recordTitanC7(
  db: D1Database,
  instruction: ManualPurchase,
) {
  const row = titanC7Log(instruction);
  await db
    .prepare(
      "INSERT INTO activity(actor,task,status,result,sources,calls,tokens) VALUES(?,?,?,?,?,?,?)",
    )
    .bind(
      row.actor,
      row.task,
      row.status,
      JSON.stringify(row.result),
      "[]",
      0,
      0,
    )
    .run();
  return row;
}

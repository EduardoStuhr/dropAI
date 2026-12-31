// QA/simulation order pipeline. No Shopify, Gubo, payment or customer contact.
// Observations are sanitized: no name, street, phone, email or full postal code.
import { c7LaunchMaps, resolveC7Map, type C7Map } from "./c7-catalog.ts";

export const gates = Object.freeze({
  production: false,
  dispatch: false,
  payment: false,
  supplierWrite: false,
});

export const financial = [
  "AUTHORIZED",
  "EXPIRED",
  "PAID",
  "PARTIALLY_PAID",
  "PARTIALLY_REFUNDED",
  "PENDING",
  "REFUNDED",
  "VOIDED",
] as const;

export type CatalogItem = { sku: string; active: boolean };
export type Observation = {
  key: string;
  source: "qa-simulation";
  test: boolean | null;
  financial: (typeof financial)[number];
  capturedCents: number;
  cancelledAtSource: boolean;
  sku: string | null;
  quantity: number;
  country: string | null;
  postalPrefix: string | null;
};
export type Stage =
  | "rejected"
  | "paid_detected"
  | "validated"
  | "simulation_ready"
  | "cancelled"
  | "return_requested"
  | "refunded";
export type OrderRecord = {
  key: string;
  fingerprint: string;
  stage: Stage;
  reason: string;
  sku: string | null;
  quantity: number;
  capturedCents: number;
  refundedCents: number;
  postalPrefix: string | null;
  dispatchEligible: false;
  paymentEligible: false;
  production: false;
  owner: "TITAN" | null;
};

const observationKeys = [
  "key",
  "source",
  "test",
  "financial",
  "capturedCents",
  "cancelledAtSource",
  "sku",
  "quantity",
  "country",
  "postalPrefix",
] as const;
const pii = /name|email|phone|street|address|cpf|document|customer|cep|zip/i;

const keyOk = (v: unknown): v is string =>
  typeof v === "string" && /^QA-[A-Z0-9-]{4,40}$/.test(v);
const skuOk = (v: unknown): v is string =>
  typeof v === "string" && v.trim() === v && v.length >= 1 && v.length <= 64;
const cents = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 100000000;

function fingerprint(x: Observation) {
  return JSON.stringify(observationKeys.map((k) => x[k]));
}

export function inspectObservation(raw: unknown): Observation | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { error: "OBSERVACAO_INVALIDA" };
  const x = raw as Record<string, unknown>;
  if (Object.keys(x).some((k) => pii.test(k))) return { error: "PII_RECUSADO" };
  if (
    Object.keys(x).length !== observationKeys.length ||
    observationKeys.some((k) => !Object.hasOwn(x, k))
  )
    return { error: "CAMPOS_INVALIDOS" };
  if (
    !keyOk(x.key) ||
    x.source !== "qa-simulation" ||
    !(x.test === true || x.test === false || x.test === null) ||
    !financial.includes(x.financial as (typeof financial)[number]) ||
    !cents(x.capturedCents) ||
    typeof x.cancelledAtSource !== "boolean" ||
    !(x.sku === null || skuOk(x.sku)) ||
    !Number.isSafeInteger(x.quantity) ||
    (x.quantity as number) < 0 ||
    (x.quantity as number) > 100 ||
    !(x.country === null || x.country === "BR") ||
    !(
      x.postalPrefix === null ||
      (typeof x.postalPrefix === "string" && /^\d{5}$/.test(x.postalPrefix))
    )
  )
    return { error: "OBSERVACAO_INVALIDA" };
  return x as Observation;
}

export function detectPaid(x: Observation) {
  if (x.test === true) return "TESTE_EXCLUIDO";
  if (x.test !== false) return "ORIGEM_INDETERMINADA";
  if (x.cancelledAtSource) return "CANCELADO_NA_ORIGEM";
  if (x.financial !== "PAID" || x.capturedCents < 1) return "NAO_PAGO";
  return "PAGO_DETECTADO";
}

export function validateDestination(x: Observation) {
  if (x.country !== "BR" || !x.postalPrefix) return "DESTINO_INCOMPLETO";
  return "DESTINO_VALIDADO";
}

export function validateVariant(x: Observation, catalog: readonly CatalogItem[]) {
  if (!x.sku || x.quantity < 1) return "VARIANTE_INVALIDA";
  const item = catalog.find((c) => c.sku === x.sku);
  if (!item || !item.active) return "VARIANTE_INDISPONIVEL";
  return "VARIANTE_VALIDADA";
}

export function c7Catalog(
  maps: readonly C7Map[] = c7LaunchMaps,
): CatalogItem[] {
  return maps.map((m) => ({ sku: m.sku, active: m.active }));
}

export function resolveOrderSupplier(
  sku: string | null,
  maps: readonly C7Map[] = c7LaunchMaps,
) {
  const map = resolveC7Map(sku, maps);
  if (!map)
    return {
      supplier: null,
      mode: null,
      url: null,
      gubo: false,
      reason: "FORNECEDOR_NAO_RESOLVIDO",
    };
  return {
    supplier: "C7 Drop" as const,
    mode: "manual" as const,
    url: map.supplierUrl,
    sku: map.sku,
    shopProductId: map.shopProductId,
    costCents: map.costCents,
    packCents: map.packCents,
    quantityHint: true,
    gubo: false as const,
    actor: "TITAN" as const,
    owner: "TITAN" as const,
    dispatchEligible: false as const,
    paymentEligible: false as const,
    production: false as const,
    supplierWrite: false as const,
    reason: "COMPRA_MANUAL_C7",
  };
}

export function createPipeline(catalog: readonly CatalogItem[]) {
  const orders = new Map<string, OrderRecord>();
  const refunds = new Map<string, { order: string; amount: number }>();

  const view = (row: OrderRecord) => ({ ...row });

  function apply(raw: unknown) {
    const parsed = inspectObservation(raw);
    if ("error" in parsed)
      return { ok: false as const, replayed: false, error: parsed.error, order: null };
    const print = fingerprint(parsed);
    const prev = orders.get(parsed.key);
    if (prev) {
      if (prev.fingerprint !== print)
        return {
          ok: false as const,
          replayed: false,
          error: "CHAVE_COM_OUTRO_CONTEUDO",
          order: view(prev),
        };
      return { ok: true as const, replayed: true, error: null, order: view(prev) };
    }
    const paid = detectPaid(parsed);
    if (paid !== "PAGO_DETECTADO") {
      const row: OrderRecord = {
        key: parsed.key,
        fingerprint: print,
        stage: "rejected",
        reason: paid,
        sku: parsed.sku,
        quantity: parsed.quantity,
        capturedCents: parsed.capturedCents,
        refundedCents: 0,
        postalPrefix: parsed.postalPrefix,
        dispatchEligible: false,
        paymentEligible: false,
        production: false,
        owner: resolveC7Map(parsed.sku) ? "TITAN" : null,
      };
      orders.set(parsed.key, row);
      return { ok: true as const, replayed: false, error: null, order: view(row) };
    }
    const dest = validateDestination(parsed);
    const variant = validateVariant(parsed, catalog);
    const ready = dest === "DESTINO_VALIDADO" && variant === "VARIANTE_VALIDADA";
    const row: OrderRecord = {
      key: parsed.key,
      fingerprint: print,
      stage: ready ? "simulation_ready" : "paid_detected",
      reason: ready
        ? "SIMULACAO_PRONTA_SEM_DESPACHO"
        : dest !== "DESTINO_VALIDADO"
          ? dest
          : variant,
      sku: parsed.sku,
      quantity: parsed.quantity,
      capturedCents: parsed.capturedCents,
      refundedCents: 0,
      postalPrefix: parsed.postalPrefix,
      dispatchEligible: false,
      paymentEligible: false,
      production: false,
      owner: resolveC7Map(parsed.sku) ? "TITAN" : null,
    };
    orders.set(parsed.key, row);
    return { ok: true as const, replayed: false, error: null, order: view(row) };
  }

  function cancel(key: string) {
    const row = orders.get(key);
    if (!row) return { ok: false as const, error: "PEDIDO_AUSENTE", order: null };
    if (row.stage === "cancelled" || row.stage === "refunded")
      return { ok: true as const, replayed: true, error: null, order: view(row) };
    if (!["paid_detected", "validated", "simulation_ready", "rejected"].includes(row.stage))
      return { ok: false as const, error: "CANCELAMENTO_BLOQUEADO", order: view(row) };
    row.stage = "cancelled";
    row.reason = "CANCELADO_EM_SIMULACAO";
    return { ok: true as const, replayed: false, error: null, order: view(row) };
  }

  function requestReturn(key: string) {
    const row = orders.get(key);
    if (!row) return { ok: false as const, error: "PEDIDO_AUSENTE", order: null };
    if (row.stage === "return_requested")
      return { ok: true as const, replayed: true, error: null, order: view(row) };
    if (row.stage !== "simulation_ready")
      return { ok: false as const, error: "DEVOLUCAO_BLOQUEADA", order: view(row) };
    row.stage = "return_requested";
    row.reason = "DEVOLUCAO_SOLICITADA_SEM_REVERSA_REAL";
    return { ok: true as const, replayed: false, error: null, order: view(row) };
  }

  function refund(key: string, refundKey: string, amount: number) {
    const row = orders.get(key);
    if (!row) return { ok: false as const, error: "PEDIDO_AUSENTE", order: null };
    if (!keyOk(refundKey) || !cents(amount) || amount < 1)
      return { ok: false as const, error: "REEMBOLSO_INVALIDO", order: view(row) };
    const prev = refunds.get(refundKey);
    if (prev) {
      if (prev.order !== key || prev.amount !== amount)
        return { ok: false as const, error: "CHAVE_COM_OUTRO_CONTEUDO", order: view(row) };
      return { ok: true as const, replayed: true, error: null, order: view(row) };
    }
    if (!["cancelled", "return_requested"].includes(row.stage))
      return { ok: false as const, error: "REEMBOLSO_BLOQUEADO", order: view(row) };
    if (row.refundedCents + amount > row.capturedCents)
      return { ok: false as const, error: "SALDO_INSUFICIENTE", order: view(row) };
    row.refundedCents += amount;
    if (row.refundedCents === row.capturedCents) {
      row.stage = "refunded";
      row.reason = "REEMBOLSO_SIMULADO_SEM_GATEWAY";
    }
    refunds.set(refundKey, { order: key, amount });
    return { ok: true as const, replayed: false, error: null, order: view(row) };
  }

  return { apply, cancel, requestReturn, refund, gates };
}

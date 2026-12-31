// Item 4.3 · preparação do teste de cancelamento e reembolso.
// Somente leitura na Shopify e registro manual no painel. Este módulo não cancela,
// não reembolsa e não chama nenhuma mutation. O cancelamento e o reembolso são
// feitos pelo titular no admin da Shopify; o reembolso do Pix volta pelo Mercado Pago.

import {
  readDedicatedFulfillment,
  type LiveFulfillmentEnv,
} from "./shopify-fulfillment.ts";

export type CancellationEnv = LiveFulfillmentEnv & { DB?: D1Database };

const gid = (v: unknown) =>
  typeof v === "string" && /^gid:\/\/shopify\/Order\/[1-9][0-9]{0,19}$/.test(v);

export const cancellationProcedure = Object.freeze([
  "1. O titular faz o pedido real de teste (luminária, Pix) e informa o número do pedido.",
  "2. No painel do QA, ler o pedido com a credencial dedicada e conferir pago, não cancelado e sem envio.",
  "3. No admin da Shopify, abrir o pedido, escolher Cancelar pedido, marcar reembolso e avisar o cliente se desejar. Não repor estoque de fornecedor.",
  "4. Conferir no Mercado Pago (app Pix) que o valor voltou ao pagador. O reembolso do Pix é processado pelo Mercado Pago.",
  "5. Registrar no painel o cancelamento e o reembolso observados, com o valor. O registro é só log; não altera a Shopify.",
  "6. Ler o pedido de novo e confirmar cancelledAt preenchido e situação financeira reembolsada.",
]);

function key(orderId: string) {
  return "qa/cancel-refund/" + orderId;
}

export async function readCancellationState(
  e: CancellationEnv,
  orderId: unknown,
  send: typeof fetch = fetch,
) {
  if (!gid(orderId))
    return { ok: false as const, error: "PEDIDO_INVALIDO", realStoreWrite: false as const };
  const read = await readDedicatedFulfillment(e, { orderId }, send);
  if (!read.ok) return read;
  const order = read.orders[0];
  const log = e.DB
    ? await e.DB.prepare("SELECT value FROM records WHERE name=?")
        .bind(key(String(orderId)))
        .first<string>("value")
    : null;
  let recorded: unknown = null;
  try {
    recorded = log ? JSON.parse(log) : null;
  } catch {
    recorded = null;
  }
  const financial = String(order?.displayFinancialStatus ?? "");
  return {
    ok: true as const,
    realStoreWrite: false as const,
    mode: "qa-cancelamento-somente-leitura" as const,
    order,
    observed: {
      cancelled: !!order?.cancelledAt,
      refunded: financial === "REFUNDED" || financial === "PARTIALLY_REFUNDED",
      financialStatus: order?.displayFinancialStatus ?? null,
      fulfillmentStatus: order?.displayFulfillmentStatus ?? null,
      test: order?.test ?? null,
    },
    recorded,
    procedure: cancellationProcedure,
    systemCancels: false as const,
    systemRefunds: false as const,
  };
}

export async function recordCancellationObservation(
  e: CancellationEnv,
  input: {
    orderId?: unknown;
    cancelled?: unknown;
    refunded?: unknown;
    refundAmountCents?: unknown;
    note?: unknown;
  },
  now = Date.now(),
) {
  if (!e.DB) return { ok: false as const, error: "BANCO_INDISPONIVEL" };
  if (!gid(input.orderId)) return { ok: false as const, error: "PEDIDO_INVALIDO" };
  if (typeof input.cancelled !== "boolean" || typeof input.refunded !== "boolean")
    return { ok: false as const, error: "OBSERVACAO_INVALIDA" };
  let amount: number | null = null;
  if (input.refundAmountCents !== undefined && input.refundAmountCents !== null) {
    if (
      typeof input.refundAmountCents !== "number" ||
      !Number.isInteger(input.refundAmountCents) ||
      input.refundAmountCents < 0 ||
      input.refundAmountCents > 10_000_000
    )
      return { ok: false as const, error: "VALOR_INVALIDO" };
    amount = input.refundAmountCents;
  }
  const note =
    typeof input.note === "string" ? input.note.slice(0, 300) : "";
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(note) || /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(note))
    return { ok: false as const, error: "NOTA_COM_DADO_PESSOAL" };
  const value = {
    orderId: input.orderId,
    cancelled: input.cancelled,
    refunded: input.refunded,
    refundAmountCents: amount,
    note,
    recordedBy: "titular",
    at: now,
    shopifyWrite: false,
    refundChannel: "Mercado Pago Pix, feito pelo titular",
  };
  await e.DB.prepare(
    "INSERT INTO records(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value",
  )
    .bind(key(String(input.orderId)), JSON.stringify(value))
    .run();
  return { ok: true as const, recorded: value, realStoreWrite: false as const };
}

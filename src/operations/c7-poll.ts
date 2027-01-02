// Polling de pedidos pagos da Shopify para o e-mail "Pagar pedido C7".
// Sem webhook: o painel fica atrás do Cloudflare Access. Sem migração D1.
// PII do cliente só entra no corpo do e-mail; records e logs não copiam nome nem endereço.
import {
  OWNER_EMAIL,
  deliverOutbox,
  ensureActivationSchema,
  prodOnly,
  type ActivationEnv,
} from "../agents/activation.ts";
import { clock } from "../team.ts";
import {
  C7_NF_BPS,
  C7_PACK_CENTS,
  c7LaunchMaps,
  nfCents,
  resolveC7Map,
  type C7Map,
} from "./c7-catalog.ts";
import { inspectShipping, type Shipping } from "./c7-order.ts";
import {
  C7_PAYMENT_KIND,
  addBusinessDays,
  C7_DISPATCH_BUSINESS_DAYS,
  normalizeShopOrder,
  queueC7PaymentEmail,
  type C7PaymentRequest,
} from "./c7-payment-request.ts";
import { chooseCarrier } from "./logistics.ts";
import { VERSION } from "../shopify.ts";
import { shopifyRequest, type LiveFulfillmentEnv } from "./shopify-fulfillment.ts";

export const PROD_C7_PAYMENT_POLL_FLAG = "PROD_C7_PAYMENT_POLL_ENABLED";
export const PRELAUNCH_MAX_ORDER = 1001;
export const LAUNCH_DAY = "2027-01-02";

export type PollEnv = ActivationEnv &
  LiveFulfillmentEnv & {
    PROD_C7_PAYMENT_POLL_ENABLED?: string;
    PROD_FULFILLMENT_READ_ENABLED?: string;
  };

export const paidOrderPollQuery =
  "query PaidOrderPoll{orders(first:20,sortKey:CREATED_AT,reverse:true){nodes{id name createdAt cancelledAt test displayFinancialStatus displayFulfillmentStatus currentTotalPriceSet{shopMoney{amount currencyCode}} shippingAddress{name address1 address2 city provinceCode zip phone} lineItems(first:20){nodes{sku quantity name} pageInfo{hasNextPage}}}}}";

export function paymentPollAllowed(e: PollEnv) {
  return prodOnly(e) && e.PROD_C7_PAYMENT_POLL_ENABLED === "true";
}

export function orderNumber(name: unknown): number | null {
  if (typeof name !== "string") return null;
  const m = name.trim().match(/^#?(\d{1,10})$/);
  if (!m) return null;
  return Number(m[1]);
}

export function isPrelaunchOrder(order: {
  name?: unknown;
  createdAt?: unknown;
}) {
  const n = orderNumber(order.name);
  if (n !== null && n <= PRELAUNCH_MAX_ORDER) return true;
  if (typeof order.createdAt === "string" && order.createdAt.slice(0, 10) < LAUNCH_DAY)
    return true;
  return false;
}

export function skipPaidOrder(order: {
  name?: unknown;
  createdAt?: unknown;
  cancelledAt?: unknown;
  test?: unknown;
  displayFinancialStatus?: unknown;
  displayFulfillmentStatus?: unknown;
}) {
  if (order.test === true) return "PEDIDO_DE_TESTE";
  if (order.cancelledAt) return "PEDIDO_CANCELADO";
  if (isPrelaunchOrder(order)) return "PEDIDO_PRE_LANCAMENTO";
  const financial = String(order.displayFinancialStatus ?? "");
  if (financial === "REFUNDED" || financial === "VOIDED") return "PEDIDO_REEMBOLSADO";
  if (financial !== "PAID") return "PEDIDO_NAO_PAGO";
  const fulfillment = String(order.displayFulfillmentStatus ?? "");
  if (fulfillment === "FULFILLED") return "PEDIDO_JA_ENVIADO";
  return null;
}

export function quoteKeyForDestination(uf: string, postalCode: string) {
  const cep = postalCode.replace(/\D/g, "");
  if (cep === "40020000") return null;
  if (uf === "ES") return "ES";
  if (uf === "DF") return "BRASILIA";
  if (uf === "RS") return "POA";
  if (uf === "MG") return "BH";
  if (uf === "PE") return "RECIFE";
  if (uf === "AM") return "MANAUS";
  if (uf === "SP" && /^0[1-5]/.test(cep)) return "SP-CAPITAL";
  return null;
}

function clip(v: unknown, max: number) {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, max);
}

export function shippingFromShopify(raw: unknown): Shipping | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "ENVIO_INVALIDO" };
  const a = raw as Record<string, unknown>;
  const address1 = clip(a.address1, 120);
  const address2 = clip(a.address2, 80);
  const city = clip(a.city, 80);
  const uf = clip(a.provinceCode, 2).toUpperCase();
  const postalCode = clip(a.zip, 16).replace(/\D/g, "");
  const name = clip(a.name, 80) || "Conferir no pedido Shopify";
  const phoneRaw = clip(a.phone, 20);
  const numberMatch = address1.match(/,?\s*(\d+[A-Za-z]?)\s*$/);
  const number = (numberMatch?.[1] ?? "s/n").slice(0, 20);
  const street = (numberMatch ? address1.slice(0, numberMatch.index).replace(/,\s*$/, "") : address1) || "Conferir endereço";
  const shipping = {
    name,
    street: street.slice(0, 120),
    number,
    complement: address2 || null,
    district: address2 || city || "Não informado",
    city: city || "Não informado",
    uf,
    postalCode,
    phone: phoneRaw || null,
  };
  return inspectShipping(shipping);
}

function paidOn(createdAt: unknown, now: number) {
  if (typeof createdAt === "string" && createdAt.length >= 10) return createdAt.slice(0, 10);
  return clock(now).slice(0, 10);
}

async function shopifyToken(e: PollEnv, send: typeof fetch) {
  const grant = await send("https://" + e.SHOP_DOMAIN + "/admin/oauth/access_token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: e.SHOP_FULFILLMENT_CLIENT_ID!,
      client_secret: e.SHOP_FULFILLMENT_CLIENT_SECRET!,
    }).toString(),
  });
  if (!grant.ok) throw new Error("GRANT");
  const body: any = await grant.json();
  if (typeof body?.access_token !== "string" || !body.access_token) throw new Error("GRANT");
  return body.access_token as string;
}

export async function pollPaidOrders(
  e: PollEnv,
  send: typeof fetch = fetch,
  now = Date.now(),
  maps: readonly C7Map[] = c7LaunchMaps,
) {
  if (!paymentPollAllowed(e))
    return { ran: false as const, reason: "Polling de pedidos C7 desligado." };
  if (
    e.SHOP_DOMAIN !== "ap0ph9-tw.myshopify.com" ||
    !e.SHOP_FULFILLMENT_CLIENT_ID ||
    !e.SHOP_FULFILLMENT_CLIENT_SECRET ||
    !e.DB
  )
    return { ran: false as const, reason: "Credencial dedicada ausente." };
  await ensureActivationSchema(e.DB);
  let nodes: any[] = [];
  try {
    const token = await shopifyToken(e, send);
    const req = shopifyRequest(e.SHOP_DOMAIN!, paidOrderPollQuery, {});
    const response = await send(req.url, {
      method: req.method,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token,
      },
      body: req.body,
    });
    if (!response.ok) throw new Error("HTTP");
    const body: any = await response.json();
    nodes = body?.data?.orders?.nodes;
    if (!Array.isArray(nodes)) throw new Error("DATA");
  } catch {
    return { ran: false as const, reason: "Leitura de pedidos falhou." };
  }

  const queued: string[] = [];
  const skipped: { order: string; reason: string }[] = [];
  for (const order of nodes) {
    const shopOrder = normalizeShopOrder(order?.name);
    if (!shopOrder) {
      skipped.push({ order: String(order?.name ?? ""), reason: "PEDIDO_INVALIDO" });
      continue;
    }
    const skip = skipPaidOrder(order);
    if (skip) {
      skipped.push({ order: shopOrder, reason: skip });
      continue;
    }
    const items: { sku: string; quantity: number }[] = [];
    const lines = Array.isArray(order?.lineItems?.nodes) ? order.lineItems.nodes : [];
    for (const line of lines) {
      const map = resolveC7Map(String(line?.sku ?? ""), maps);
      const qty = Number(line?.quantity);
      if (!map || !Number.isSafeInteger(qty) || qty < 1) continue;
      items.push({ sku: map.sku, quantity: qty });
    }
    if (!items.length) {
      skipped.push({ order: shopOrder, reason: "SKU_FORA_DO_MAPA_C7" });
      continue;
    }
    const shipping = shippingFromShopify(order?.shippingAddress);
    if ("error" in shipping) {
      skipped.push({ order: shopOrder, reason: "ENDERECO_INCOMPLETO" });
      continue;
    }
    const req: C7PaymentRequest = {
      shopOrder,
      paidOn: paidOn(order?.createdAt, now),
      customer: shipping,
      items,
      uf: shipping.uf,
      postalCode: shipping.postalCode,
      quoteKey: quoteKeyForDestination(shipping.uf, shipping.postalCode),
      sample: false,
      shopOrderId: typeof order?.id === "string" ? order.id : undefined,
    };
    const result = await queueC7PaymentEmail(e, req, now, maps, {
      allowUnquotedFreight: true,
      production: true,
    });
    if (result.ok && !result.replayed) queued.push(shopOrder);
    else if (result.ok && result.replayed) skipped.push({ order: shopOrder, reason: "JA_NOTIFICADO" });
    else
      skipped.push({
        order: shopOrder,
        reason: "error" in result && result.error ? result.error : "FALHA",
      });
  }
  await deliverOutbox(e, now);
  return {
    ran: true as const,
    queued,
    skipped: skipped.map((s) => ({ order: s.order, reason: s.reason })),
    recipient: OWNER_EMAIL,
  };
}

export function estimateC7Cost(
  items: { sku: string; quantity: number }[],
  freightCents: number | null,
  maps: readonly C7Map[] = c7LaunchMaps,
) {
  let products = 0;
  let nf = 0;
  for (const it of items) {
    const map = resolveC7Map(it.sku, maps);
    if (!map) continue;
    products += map.costCents * it.quantity;
    nf += nfCents(map.costCents, map.nfBps || C7_NF_BPS) * it.quantity;
  }
  const pack = C7_PACK_CENTS;
  const freight = freightCents ?? 0;
  return {
    products,
    nf,
    pack,
    freight: freightCents,
    total: products + nf + pack + freight,
  };
}

export function quotedFreightCents(uf: string, postalCode: string) {
  const decision = chooseCarrier({
    uf,
    postalCode,
    quoteKey: quoteKeyForDestination(uf, postalCode),
  });
  return decision.chosen?.cents ?? null;
}

export { C7_PAYMENT_KIND, addBusinessDays, C7_DISPATCH_BUSINESS_DAYS };

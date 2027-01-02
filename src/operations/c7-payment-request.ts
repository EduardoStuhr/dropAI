// 4.6 · Decisão do titular em 31/12/2026 15:07: o TITAN nunca paga o C7.
// O Eduardo paga cada pedido C7. Quando um pedido precisa ser comprado no C7,
// o sistema coloca um e-mail para ele na caixa de saída da fase 5 (agent_outbox).
// Não existe caminho de pagamento no código. Somente QA.
import {
  OWNER_EMAIL,
  deliverOutbox,
  ensureActivationSchema,
  prodOnly,
  qaOnly,
  type ActivationEnv,
} from "../agents/activation.ts";
import { clock } from "../team.ts";
import {
  liveFulfillmentConfigured,
  receiveC7Tracking,
  simulateQaFulfillment,
  type LiveFulfillmentEnv,
} from "./shopify-fulfillment.ts";
import { trackingInfo } from "./logistics.ts";
import {
  C7_MAP_SQL,
  C7_NF_BPS,
  c7LaunchMaps,
  mapFromRow,
  C7_PACK_CENTS,
  nfCents,
  resolveC7Map,
  type C7Map,
} from "./c7-catalog.ts";
import { inspectShipping, type Shipping } from "./c7-order.ts";
import {
  CARRIER_RULE,
  chooseCarrier,
  type CurrentQuote,
} from "./logistics.ts";

// Trava permanente: nenhum código paga o C7, em nenhum ambiente.
export const C7_PAYMENT_BY_SYSTEM = false as const;
export const C7_PAYER = "TITULAR" as const;
export const C7_PAYMENT_KIND = "pagar_pedido_c7";
export const C7_DISPATCH_BUSINESS_DAYS = 2;

export type C7PaymentItem = { sku: string; quantity: number };

export type C7PaymentRequest = {
  shopOrder: string;
  paidOn: string;
  customer: Shipping;
  items: C7PaymentItem[];
  uf: string;
  postalCode: string;
  quoteKey?: string | null;
  currentQuotes?: CurrentQuote[];
  sample: boolean;
  shopOrderId?: string;
};

export type C7PaymentLine = {
  sku: string;
  title: string;
  quantity: number;
  url: string;
  unitCostCents: number;
  productCents: number;
  nfCents: number;
};

export type C7PaymentEmail = {
  id: string;
  kind: typeof C7_PAYMENT_KIND;
  recipient: typeof OWNER_EMAIL;
  subject: string;
  body: string;
  deadline: string;
  carrier: string;
  freightCents: number;
  totalCents: number;
  lines: C7PaymentLine[];
};

const brl = (cents: number) =>
  "R$ " + (cents / 100).toFixed(2).replace(".", ",");
const brDate = (day: string) => day.split("-").reverse().join("/");
const dayRe = /^\d{4}-\d{2}-\d{2}$/;
const orderRe = /^#?[A-Za-z0-9-]{1,30}$/;

function validDay(day: unknown): day is string {
  if (typeof day !== "string" || !dayRe.test(day)) return false;
  const t = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === day;
}

// Feriados nacionais fixos no Brasil.
const fixedHolidays = new Set([
  "01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25",
]);

function goodFriday(year: number): string {
  // Domingo de Páscoa (algoritmo de Meeus), menos dois dias.
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day) - 2 * 86400000).toISOString().slice(0, 10);
}

export function addBusinessDays(day: string, n: number): string {
  let t = Date.parse(day + "T00:00:00Z");
  let left = n;
  while (left > 0) {
    t += 86400000;
    const date = new Date(t);
    const iso = date.toISOString().slice(0, 10);
    const d = date.getUTCDay();
    if (d === 0 || d === 6 || fixedHolidays.has(iso.slice(5)) || iso === goodFriday(date.getUTCFullYear()))
      continue;
    left--;
  }
  return new Date(t).toISOString().slice(0, 10);
}

export function normalizeShopOrder(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!orderRe.test(v)) return null;
  return v.startsWith("#") ? v : "#" + v;
}

const requestKeys = [
  "shopOrder",
  "paidOn",
  "customer",
  "items",
  "uf",
  "postalCode",
  "quoteKey",
  "currentQuotes",
  "sample",
  "shopOrderId",
];

export function inspectPaymentRequest(
  raw: unknown,
  maps?: readonly C7Map[],
): C7PaymentRequest | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { error: "PEDIDO_INVALIDO" };
  const x = raw as Record<string, unknown>;
  if (Object.keys(x).some((k) => !requestKeys.includes(k)))
    return { error: "CAMPOS_INVALIDOS" };
  const shopOrder = normalizeShopOrder(x.shopOrder);
  if (!shopOrder) return { error: "PEDIDO_SHOPIFY_INVALIDO" };
  if (!validDay(x.paidOn)) return { error: "DATA_PAGAMENTO_INVALIDA" };
  const customer = inspectShipping(x.customer);
  if ("error" in customer) return { error: customer.error };
  if (!Array.isArray(x.items) || x.items.length < 1 || x.items.length > 20)
    return { error: "ITENS_INVALIDOS" };
  const items: C7PaymentItem[] = [];
  for (const it of x.items as Record<string, unknown>[]) {
    if (
      !it ||
      typeof it !== "object" ||
      typeof it.sku !== "string" ||
      !Number.isSafeInteger(it.quantity) ||
      (it.quantity as number) < 1 ||
      (it.quantity as number) > 100
    )
      return { error: "ITENS_INVALIDOS" };
    const map = maps ? resolveC7Map(it.sku, maps) : resolveC7Map(it.sku);
    if (!map) return { error: "FORNECEDOR_NAO_RESOLVIDO" };
    items.push({ sku: map.sku, quantity: it.quantity as number });
  }
  if (typeof x.uf !== "string" || !/^[A-Z]{2}$/.test(x.uf) || x.uf !== customer.uf)
    return { error: "UF_INVALIDA" };
  if (typeof x.postalCode !== "string" || x.postalCode.replace(/\D/g, "") !== customer.postalCode)
    return { error: "CEP_INVALIDO" };
  if (!(x.quoteKey === undefined || x.quoteKey === null || typeof x.quoteKey === "string"))
    return { error: "COTACAO_INVALIDA" };
  if (!(x.currentQuotes === undefined || Array.isArray(x.currentQuotes)))
    return { error: "COTACAO_INVALIDA" };
  if (typeof x.sample !== "boolean") return { error: "AMOSTRA_INVALIDA" };
  if (
    x.shopOrderId !== undefined &&
    !(typeof x.shopOrderId === "string" && /^gid:\/\/shopify\/Order\/[1-9][0-9]{0,19}$/.test(x.shopOrderId))
  )
    return { error: "PEDIDO_SHOPIFY_INVALIDO" };
  return {
    shopOrder,
    paidOn: x.paidOn,
    customer,
    items,
    uf: x.uf,
    postalCode: customer.postalCode,
    quoteKey: (x.quoteKey as string | null | undefined) ?? null,
    currentQuotes: x.currentQuotes as CurrentQuote[] | undefined,
    sample: x.sample,
    ...(typeof x.shopOrderId === "string" ? { shopOrderId: x.shopOrderId } : {}),
  };
}

export function buildC7PaymentEmail(
  req: C7PaymentRequest,
  maps?: readonly C7Map[],
  options: { allowUnquotedFreight?: boolean; production?: boolean } = {},
): C7PaymentEmail | { error: string } {
  const decision = chooseCarrier({
    uf: req.uf,
    postalCode: req.postalCode,
    quoteKey: req.quoteKey ?? null,
    ...(req.currentQuotes ? { currentQuotes: req.currentQuotes } : {}),
  });
  if (!decision.chosen && !options.allowUnquotedFreight)
    return {
      error:
        decision.status === "SEM_TRANSPORTADORA"
          ? "SEM_TRANSPORTADORA_COTAR_ALTERNATIVA"
          : decision.status,
    };
  const lines: C7PaymentLine[] = [];
  for (const it of req.items) {
    const map = maps ? resolveC7Map(it.sku, maps) : resolveC7Map(it.sku);
    if (!map) return { error: "FORNECEDOR_NAO_RESOLVIDO" };
    lines.push({
      sku: map.sku,
      title: map.title,
      quantity: it.quantity,
      url: map.supplierUrl,
      unitCostCents: map.costCents,
      productCents: map.costCents * it.quantity,
      nfCents: nfCents(map.costCents, map.nfBps || C7_NF_BPS) * it.quantity,
    });
  }
  const productCents = lines.reduce((s, l) => s + l.productCents, 0);
  const nf = lines.reduce((s, l) => s + l.nfCents, 0);
  const freightCents = decision.chosen?.cents ?? 0;
  const freightQuoted = !!decision.chosen;
  const totalCents = productCents + nf + C7_PACK_CENTS + freightCents;
  const linha = lines.some((l) => l.sku === "LINHA-MULTIFILAMENTO-DYNEEMA");
  const deadline = addBusinessDays(req.paidOn, C7_DISPATCH_BUSINESS_DAYS);
  const c = req.customer;
  const address = [
    c.street + ", " + c.number + (c.complement ? " - " + c.complement : ""),
    c.district,
    c.city + " - " + c.uf,
    "CEP " + c.postalCode.slice(0, 5) + "-" + c.postalCode.slice(5),
    ...(c.phone ? ["Telefone: " + c.phone] : []),
  ];
  const body = [
    ...(req.sample ? ["[AMOSTRA DE TESTE DO QA - NÃO É UM PEDIDO REAL]", ""] : []),
    "Olá, Eduardo.",
    "",
    "Um pedido pago precisa ser comprado no C7 Drop. O pagamento é sempre feito por você; o sistema e o TITAN nunca pagam o C7.",
    "",
    "Pedido Shopify: " + req.shopOrder,
    "Pagamento do cliente confirmado em: " + brDate(req.paidOn),
    "Prazo de postagem: até " + brDate(deadline) + " (2 dias úteis após o pagamento do cliente).",
    "",
    "Cliente: " + c.name,
    "Endereço de entrega:",
    ...address.map((l) => "  " + l),
    "",
    "Produtos:",
    ...lines.map(
      (l) =>
        "  - " + l.quantity + "x " + l.title + " (SKU " + l.sku + ") · " + brl(l.unitCostCents) + " cada\n    Link C7: " + l.url,
    ),
    "",
    freightQuoted
      ? "Transportadora escolhida: " + decision.chosen!.carrier + " · frete cotado " + brl(freightCents)
      : "Frete: cotar no C7. Sem cotação observada para este destino, o total abaixo ainda não inclui o frete.",
    "Regra: " + CARRIER_RULE,
    ...(decision.status === "PRAZO_ACIMA_DO_PROMETIDO"
      ? ["Atenção: o prazo cotado passa do prazo prometido ao cliente."]
      : []),
    ...(decision.status === "ESCOLHIDO_COM_PREJUIZO_NO_FRETE"
      ? ["Atenção: o frete cotado é maior que o frete cobrado na loja."]
      : []),
    "",
    "Custo total no C7:",
    "  Produtos: " + brl(productCents),
    "  NF 4%: " + brl(nf),
    "  Embalagem: " + brl(C7_PACK_CENTS),
    "  Frete: " + (freightQuoted ? brl(freightCents) : "cotar no C7"),
    "  Total: " + brl(totalCents) + (freightQuoted ? "" : " + frete a cotar no C7"),
    "",
    "Lembrete: solicite a nota fiscal de 4% no pedido C7.",
    ...(linha
      ? [
          "Atenção: o C7 não controla o estoque da linha multifilamento. Confirme a disponibilidade antes de pagar.",
        ]
      : []),
    "",
    options.production
      ? "Depois de pagar, registre o pagamento no painel de Operações. Com o rastreio, o fluxo segue para o fulfillment na Shopify."
      : "Depois de pagar, registre o pagamento no painel de Operações do QA (ou peça ao TITAN para registrar quando você informar o pedido C7 ou o rastreio). Com o rastreio, o fluxo segue para o fulfillment na Shopify.",
    "",
    options.production ? "DROP-AI" : "DROP-AI · QA",
  ].join("\n");
  return {
    id: C7_PAYMENT_KIND + "-" + req.shopOrder.replace("#", ""),
    kind: C7_PAYMENT_KIND,
    recipient: OWNER_EMAIL,
    subject: (req.sample ? "[AMOSTRA] " : "") + "Pagar pedido C7 · Shopify " + req.shopOrder,
    body,
    deadline,
    carrier: decision.chosen?.carrier ?? "COTAR_NO_C7",
    freightCents,
    totalCents,
    lines,
  };
}

type PaymentRecord = {
  shopOrder: string;
  shopOrderId?: string;
  status: "aguardando_pagamento_titular" | "pago_pelo_titular" | "rastreio_registrado";
  outboxId: string;
  emailStatus: string | null;
  deadline: string;
  totalCents: number;
  carrier: string;
  sample: boolean;
  createdAt: number;
  paid?: { by: "TITULAR" | "TITAN"; c7Order: string | null; trackingCode: string | null; at: number };
  fulfillment?: { mode: string; fulfillmentId: string | null; trackingCode: string; at: number };
};

type PaymentEnv = ActivationEnv &
  LiveFulfillmentEnv & { PROD_C7_PAYMENT_POLL_ENABLED?: string };

export function paymentFlowAllowed(e: ActivationEnv & { PROD_C7_PAYMENT_POLL_ENABLED?: string }) {
  return qaOnly(e) || (prodOnly(e) && e.PROD_C7_PAYMENT_POLL_ENABLED === "true");
}

const recordKey = (shopOrder: string) =>
  "logistics-qa/c7-payment/" + shopOrder.replace("#", "");

export const samplePaymentRequest: C7PaymentRequest = {
  shopOrder: "#QA-AMOSTRA-1",
  paidOn: "2026-12-31",
  customer: {
    name: "Cliente de Teste",
    street: "Rua de Teste",
    number: "100",
    complement: "Apto 1",
    district: "Centro",
    city: "Vitória",
    uf: "ES",
    postalCode: "29010000",
    phone: null,
  },
  items: [{ sku: "LUM-2229-0787", quantity: 1 }],
  uf: "ES",
  postalCode: "29010000",
  quoteKey: "ES",
  sample: true,
};

async function readRecord(db: D1Database, shopOrder: string) {
  const raw = await db
    .prepare("SELECT value FROM records WHERE name=?")
    .bind(recordKey(shopOrder))
    .first<string>("value");
  return raw ? (JSON.parse(raw) as PaymentRecord) : null;
}

export async function queueC7PaymentEmail(
  e: ActivationEnv & { PROD_C7_PAYMENT_POLL_ENABLED?: string },
  raw: unknown,
  now = Date.now(),
  maps?: readonly C7Map[],
  options: { allowUnquotedFreight?: boolean; production?: boolean } = {},
) {
  if (!paymentFlowAllowed(e)) return { ok: false as const, error: "FLUXO_C7_DESLIGADO" };
  const req = inspectPaymentRequest(raw, maps);
  if ("error" in req) return { ok: false as const, error: req.error };
  const mail = buildC7PaymentEmail(req, maps, {
    ...options,
    production: options.production ?? prodOnly(e),
  });
  if ("error" in mail) return { ok: false as const, error: mail.error };
  await ensureActivationSchema(e.DB);
  const prior = await readRecord(e.DB, req.shopOrder);
  const existingMail = await e.DB.prepare(
    "SELECT body,status FROM agent_outbox WHERE id=?",
  )
    .bind(mail.id)
    .first<{ body: string; status: string }>();
  if (existingMail && existingMail.body !== mail.body)
    return { ok: false as const, error: "PEDIDO_JA_REGISTRADO_COM_OUTROS_DADOS" };
  if (prior)
    return {
      ok: true as const,
      replayed: true,
      record: { ...prior, emailStatus: existingMail?.status ?? prior.emailStatus },
      email: mail,
      paymentBySystem: C7_PAYMENT_BY_SYSTEM,
    };
  const day = clock(now).slice(0, 10);
  const record: PaymentRecord = {
    shopOrder: req.shopOrder,
    ...(req.shopOrderId ? { shopOrderId: req.shopOrderId } : {}),
    status: "aguardando_pagamento_titular",
    outboxId: mail.id,
    emailStatus: null,
    deadline: mail.deadline,
    totalCents: mail.totalCents,
    carrier: mail.carrier,
    sample: req.sample,
    createdAt: now,
  };
  const saved = await e.DB.prepare(
    "INSERT OR IGNORE INTO records(name,value) VALUES(?,?)",
  )
    .bind(recordKey(req.shopOrder), JSON.stringify(record))
    .run();
  if (saved.meta.changes !== 1)
    return { ok: false as const, error: "PEDIDO_EM_PROCESSAMENTO" };
  // Amostra fica guardada na caixa de saída, mas nunca é enviada.
  await e.DB.prepare(
    "INSERT OR IGNORE INTO agent_outbox(id,day,kind,recipient,subject,body,status,detail,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
  )
    .bind(
      mail.id,
      day,
      mail.kind,
      mail.recipient,
      mail.subject.slice(0, 200),
      mail.body.slice(0, 20000),
      req.sample ? "amostra_sem_envio" : "pendente",
      req.sample ? "Amostra do QA; não enviada." : null,
      now,
    )
    .run();
  if (!req.sample) await deliverOutbox(e, now);
  const out = await e.DB.prepare("SELECT status FROM agent_outbox WHERE id=?")
    .bind(mail.id)
    .first<{ status: string }>();
  record.emailStatus = out?.status ?? null;
  await e.DB.prepare("UPDATE records SET value=? WHERE name=? AND value=?")
    .bind(JSON.stringify(record), recordKey(req.shopOrder), JSON.stringify({ ...record, emailStatus: null }))
    .run();
  return {
    ok: true as const,
    replayed: false,
    record,
    email: mail,
    paymentBySystem: C7_PAYMENT_BY_SYSTEM,
  };
}

async function saveRecord(db: D1Database, before: PaymentRecord, after: PaymentRecord) {
  const r = await db
    .prepare("UPDATE records SET value=? WHERE name=?")
    .bind(JSON.stringify(after), recordKey(before.shopOrder))
    .run();
  return r.meta.changes === 1;
}

// Registra que o titular pagou (ou que o TITAN informou o pedido C7/rastreio).
// Somente registra; nenhum pagamento é executado aqui.
export async function recordC7Payment(
  e: PaymentEnv,
  raw: {
    shopOrder?: unknown;
    by?: unknown;
    c7Order?: unknown;
    trackingCode?: unknown;
    carrier?: unknown;
    shopOrderId?: unknown;
  },
  now = Date.now(),
  send: typeof fetch = fetch,
) {
  if (!paymentFlowAllowed(e)) return { ok: false as const, error: "FLUXO_C7_DESLIGADO" };
  const shopOrder = normalizeShopOrder(raw.shopOrder);
  if (!shopOrder) return { ok: false as const, error: "PEDIDO_SHOPIFY_INVALIDO" };
  if (raw.by !== "TITULAR" && raw.by !== "TITAN")
    return { ok: false as const, error: "REGISTRO_INVALIDO" };
  const empty = (v: unknown) => v === undefined || v === null || v === "";
  let c7Order: string | null = null;
  if (!empty(raw.c7Order)) {
    if (typeof raw.c7Order !== "string" || !/^[A-Za-z0-9-]{1,40}$/.test(raw.c7Order))
      return { ok: false as const, error: "REFERENCIA_INVALIDA" };
    c7Order = raw.c7Order;
  }
  const prior = await readRecord(e.DB, shopOrder);
  if (!prior) return { ok: false as const, error: "PEDIDO_SEM_EMAIL_DE_PAGAMENTO" };

  const carrier = empty(raw.carrier) ? prior.carrier : raw.carrier;
  let tracking: string | null = null;
  if (!empty(raw.trackingCode)) {
    const info = trackingInfo(raw.trackingCode, carrier);
    if ("error" in info) return { ok: false as const, error: info.error };
    tracking = info.code;
  } else if (prior.paid?.trackingCode) {
    tracking = prior.paid.trackingCode;
  }
  let shopOrderId = prior.shopOrderId;
  if (!empty(raw.shopOrderId)) {
    if (typeof raw.shopOrderId !== "string" || !/^gid:\/\/shopify\/Order\/[1-9][0-9]{0,19}$/.test(raw.shopOrderId))
      return { ok: false as const, error: "PEDIDO_SHOPIFY_INVALIDO" };
    if (shopOrderId && shopOrderId !== raw.shopOrderId)
      return { ok: false as const, error: "PEDIDO_SHOPIFY_DIVERGENTE" };
    shopOrderId = raw.shopOrderId;
  }
  if (prior.paid?.c7Order && c7Order && prior.paid.c7Order !== c7Order)
    return { ok: false as const, error: "PEDIDO_C7_DIVERGENTE" };
  if (prior.paid?.trackingCode && tracking && prior.paid.trackingCode !== tracking)
    return { ok: false as const, error: "RASTREIO_DIVERGENTE_PARA_PEDIDO" };
  if (prior.status === "rastreio_registrado")
    return { ok: true as const, replayed: true, record: prior, next: "Fulfillment já registrado." };

  const record: PaymentRecord = {
    ...prior,
    ...(shopOrderId ? { shopOrderId } : {}),
    status: "pago_pelo_titular",
    paid: {
      by: prior.paid?.by ?? raw.by,
      c7Order: c7Order ?? prior.paid?.c7Order ?? null,
      trackingCode: tracking,
      at: prior.paid?.at ?? now,
    },
  };
  await saveRecord(e.DB, prior, record);

  // Se o titular já pagou, não envia depois um pedido de pagamento antigo.
  await ensureActivationSchema(e.DB);
  if (!prior.paid)
    await e.DB.prepare(
      "UPDATE agent_outbox SET status='cancelado', detail='Pagamento do titular já registrado.' WHERE id=? AND status IN ('pendente','bloqueado_configuracao','falhou')",
    )
      .bind(prior.outboxId)
      .run();

  if (!tracking)
    return {
      ok: true as const,
      replayed: !!prior.paid,
      record,
      next: "Aguardar o rastreio do C7 para seguir para o fulfillment na Shopify.",
    };

  let fulfillment: any;
  if (record.sample || (qaOnly(e) && !liveFulfillmentConfigured(e))) {
    fulfillment = await simulateQaFulfillment(e, { trackingCode: tracking, carrier });
    if (!fulfillment.ok)
      return { ok: false as const, error: "FULFILLMENT_NAO_REGISTRADO", record, fulfillment };
    record.fulfillment = {
      mode: "qa-shopify-simulada",
      fulfillmentId: fulfillment.first?.ok ? fulfillment.first.fulfillmentId : null,
      trackingCode: tracking,
      at: now,
    };
  } else if (!liveFulfillmentConfigured(e)) {
    record.paid = { ...record.paid!, trackingCode: tracking };
    await saveRecord(e.DB, prior, record);
    return {
      ok: true as const,
      replayed: false,
      record,
      next: "Rastreio registrado. A escrita de fulfillment na Shopify continua desligada até a flag própria.",
    };
  } else {
    const controlRaw = await e.DB.prepare("SELECT value FROM records WHERE name='control'").first<string>("value");
    let control: any = null;
    try {
      control = controlRaw ? JSON.parse(controlRaw) : null;
    } catch {
      control = null;
    }
    if (!control || control.paused !== false)
      return {
        ok: false as const,
        error: "PAGAMENTO_REGISTRADO_FULFILLMENT_PAUSADO",
        record,
      };
    if (!record.shopOrderId)
      return {
        ok: false as const,
        error: "PAGAMENTO_REGISTRADO_FALTA_ID_SHOPIFY",
        record,
      };
    fulfillment = await receiveC7Tracking(
      e,
      { orderId: record.shopOrderId, trackingCode: tracking, carrier: String(carrier) },
      send,
    );
    if (!fulfillment.ok)
      return { ok: false as const, error: "PAGAMENTO_REGISTRADO_FULFILLMENT_PENDENTE", record, fulfillment };
    record.fulfillment = {
      mode: prodOnly(e) ? "producao-shopify-real" : "qa-shopify-real",
      fulfillmentId: "fulfillmentId" in fulfillment ? (fulfillment.fulfillmentId as string) : null,
      trackingCode: tracking,
      at: now,
    };
  }
  record.status = "rastreio_registrado";
  await saveRecord(e.DB, prior, record);
  return {
    ok: true as const,
    replayed: false,
    record,
    next: "Rastreio registrado e fulfillment criado (" + record.fulfillment!.mode + ").",
  };
}

export async function c7PaymentBoard(
  e: ActivationEnv & { PROD_C7_PAYMENT_POLL_ENABLED?: string },
) {
  const base = {
    payer: C7_PAYER,
    paymentBySystem: C7_PAYMENT_BY_SYSTEM,
    recipient: OWNER_EMAIL,
    rule: "O TITAN nunca paga o C7. Cada pedido a comprar gera um e-mail para o titular pela caixa de saída dos agentes.",
  };
  if (!paymentFlowAllowed(e)) return { ...base, enabled: false, requests: [], sampleEmail: null };
  let requests: (PaymentRecord & { outboxStatus: string | null })[] = [];
  try {
    const rows = (
      await e.DB.prepare(
        "SELECT value FROM records WHERE name LIKE 'logistics-qa/c7-payment/%' ORDER BY name LIMIT 50",
      ).all<{ value: string }>()
    ).results ?? [];
    for (const r of rows) {
      const rec = JSON.parse(r.value) as PaymentRecord;
      let outboxStatus: string | null = null;
      try {
        outboxStatus =
          (await e.DB.prepare("SELECT status FROM agent_outbox WHERE id=?")
            .bind(rec.outboxId)
            .first<string>("status")) ?? null;
      } catch {
        outboxStatus = null;
      }
      requests.push({ ...rec, outboxStatus });
    }
  } catch {
    requests = [];
  }
  return {
    ...base,
    enabled: true,
    requests: requests.sort((a, b) => b.createdAt - a.createdAt),
    sampleEmail: null,
  };
}

// Rotas do titular no QA, chamadas por /api/procedures.
export async function c7PaymentApi(
  e: PaymentEnv,
  b: Record<string, any>,
  send: typeof fetch = fetch,
): Promise<{ status: number; body: Record<string, any> }> {
  if (!paymentFlowAllowed(e)) return { status: 403, body: { error: "FLUXO_C7_DESLIGADO" } };
  const allowed =
    b.op === "c7PaymentEmail"
      ? ["op", "request", "sample"]
      : b.op === "c7PaymentPaid"
        ? ["op", "shopOrder", "by", "c7Order", "trackingCode", "carrier", "shopOrderId"]
        : b.op === "c7PaymentPreview"
          ? ["op"]
          : [];
  if (!allowed.length || Object.keys(b).some((k) => !allowed.includes(k)))
    return { status: 400, body: { error: "Solicitação inválida." } };
  try {
    if (b.op === "c7PaymentPreview") {
      if (prodOnly(e))
        return { status: 403, body: { error: "Prévia de amostra só no QA." } };
      const mail = buildC7PaymentEmail(samplePaymentRequest);
      return {
        status: 200,
        body: "error" in mail ? { error: mail.error } : { subject: mail.subject, body: mail.body },
      };
    }
    if (b.op === "c7PaymentEmail") {
      if (prodOnly(e))
        return { status: 403, body: { error: "Em produção o e-mail sai só pelo polling automático." } };
      if ((b.sample === true) === (b.request !== undefined))
        return { status: 400, body: { error: "Solicitação inválida." } };
      let maps: readonly C7Map[] = c7LaunchMaps;
      try {
        const rows = (await e.DB.prepare(C7_MAP_SQL).all<Record<string, unknown>>()).results;
        if (rows?.length) maps = rows.map(mapFromRow);
      } catch {
        maps = c7LaunchMaps;
      }
      const result = await queueC7PaymentEmail(
        e,
        b.sample === true ? samplePaymentRequest : b.request,
        Date.now(),
        maps,
      );
      return { status: result.ok ? 200 : 422, body: result };
    }
    const result = await recordC7Payment(
      e,
      {
        shopOrder: b.shopOrder,
        by: b.by,
        c7Order: b.c7Order,
        trackingCode: b.trackingCode,
        carrier: b.carrier,
        shopOrderId: b.shopOrderId,
      },
      Date.now(),
      send,
    );
    return { status: result.ok ? 200 : 422, body: result };
  } catch {
    return { status: 409, body: { error: "Não foi possível registrar o pedido C7." } };
  }
}

export async function c7PaymentList(e: PaymentEnv) {
  return c7PaymentBoard(e);
}

export type C7PaymentEnv = PaymentEnv;

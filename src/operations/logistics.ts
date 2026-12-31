// Fase 4 · Logística C7 em QA/simulação.
// Funções puras: não chamam Shopify, C7, transportadora nem cliente.
// Não gravam fulfillment, não enviam notificação e não pagam fornecedor.
import { C7_NF_BPS, C7_PACK_CENTS, nfCents, resolveC7Map, type C7Map } from "./c7-catalog.ts";
import { gates } from "./order-pipeline.ts";

export const logisticsGates = Object.freeze({
  ...gates,
  shopifyFulfillmentWrite: false,
  customerNotify: false,
  supplierContact: false,
});

// ---------- Regiões e frete cobrado na loja ----------

export type Region = "SUL" | "SUDESTE" | "CENTRO_OESTE" | "NORDESTE" | "NORTE";
export type Zone = "SUL_SUDESTE_CENTRO_OESTE" | "NORTE_NORDESTE";

const ufRegion: Record<string, Region> = {
  PR: "SUL", SC: "SUL", RS: "SUL",
  SP: "SUDESTE", RJ: "SUDESTE", MG: "SUDESTE", ES: "SUDESTE",
  DF: "CENTRO_OESTE", GO: "CENTRO_OESTE", MT: "CENTRO_OESTE", MS: "CENTRO_OESTE",
  AL: "NORDESTE", BA: "NORDESTE", CE: "NORDESTE", MA: "NORDESTE", PB: "NORDESTE",
  PE: "NORDESTE", PI: "NORDESTE", RN: "NORDESTE", SE: "NORDESTE",
  AC: "NORTE", AP: "NORTE", AM: "NORTE", PA: "NORTE", RO: "NORTE", RR: "NORTE", TO: "NORTE",
};

export const zonePolicy: Record<Zone, { chargedCents: number; minDays: number; maxDays: number }> = {
  SUL_SUDESTE_CENTRO_OESTE: { chargedCents: 2750, minDays: 5, maxDays: 10 },
  NORTE_NORDESTE: { chargedCents: 3500, minDays: 7, maxDays: 21 },
};

export const DISPATCH_SLA_BUSINESS_DAYS = 2;

export function regionOf(uf: unknown): Region | null {
  if (typeof uf !== "string") return null;
  return ufRegion[uf.toUpperCase()] ?? null;
}

export function zoneOf(region: Region): Zone {
  return region === "NORTE" || region === "NORDESTE" ? "NORTE_NORDESTE" : "SUL_SUDESTE_CENTRO_OESTE";
}

// ---------- Cotações reais C7 (PAC, 1 kit) e alternativas ----------

export type Carrier = "PAC" | "SEDEX" | "LOGGI" | "JADLOG";
export type Quote = {
  carrier: Carrier;
  cents: number;
  transitDays: number | null;
  observedFor: string;
};

// Somente valores observados no checkout C7. Onde não há cotação, a lista fica vazia
// e o TITAN precisa cotar no C7 antes de comprar. Nada é estimado aqui.
export const observedQuotes: Record<string, readonly Quote[]> = {
  "SP-CAPITAL": [
    { carrier: "LOGGI", cents: 997, transitDays: null, observedFor: "SP capital" },
    { carrier: "SEDEX", cents: 1237, transitDays: null, observedFor: "SP capital" },
  ],
  POA: [{ carrier: "PAC", cents: 2286, transitDays: null, observedFor: "Porto Alegre" }],
  BH: [{ carrier: "PAC", cents: 2286, transitDays: null, observedFor: "Belo Horizonte" }],
  BRASILIA: [{ carrier: "PAC", cents: 2286, transitDays: null, observedFor: "Brasília" }],
  ES: [{ carrier: "PAC", cents: 2731, transitDays: null, observedFor: "Espírito Santo" }],
  RECIFE: [{ carrier: "PAC", cents: 2856, transitDays: null, observedFor: "Recife" }],
  MANAUS: [
    { carrier: "JADLOG", cents: 2425, transitDays: null, observedFor: "Manaus" },
    { carrier: "PAC", cents: 3426, transitDays: 21, observedFor: "Manaus" },
  ],
  "SALVADOR-40020-000": [],
};

export type Destination = {
  uf: string;
  postalCode?: string | null;
  quoteKey?: string | null;
};

export type CarrierDecision = {
  region: Region | null;
  zone: Zone | null;
  chargedCents: number | null;
  promisedMaxDays: number | null;
  quotes: readonly Quote[];
  chosen: Quote | null;
  freightMarginCents: number | null;
  status:
    | "UF_INVALIDA"
    | "SEM_TRANSPORTADORA"
    | "COTAR_NO_C7"
    | "ESCOLHIDO"
    | "ESCOLHIDO_COM_PREJUIZO_NO_FRETE"
    | "PRAZO_ACIMA_DO_PROMETIDO";
  owner: "TITAN";
  purchaseEligible: false;
};

export function chooseCarrier(dest: Destination): CarrierDecision {
  const region = regionOf(dest.uf);
  const base = {
    owner: "TITAN" as const,
    purchaseEligible: false as const,
  };
  if (!region)
    return { ...base, region: null, zone: null, chargedCents: null, promisedMaxDays: null, quotes: [], chosen: null, freightMarginCents: null, status: "UF_INVALIDA" };
  const zone = zoneOf(region);
  const policy = zonePolicy[zone];
  const cep = typeof dest.postalCode === "string" ? dest.postalCode.replace(/\D/g, "") : "";
  const key = cep === "40020000" ? "SALVADOR-40020-000" : dest.quoteKey ?? null;
  const quotes = key && Object.hasOwn(observedQuotes, key) ? observedQuotes[key] : null;
  const common = {
    ...base,
    region,
    zone,
    chargedCents: policy.chargedCents,
    promisedMaxDays: policy.maxDays,
  };
  if (quotes && quotes.length === 0)
    return { ...common, quotes: [], chosen: null, freightMarginCents: null, status: "SEM_TRANSPORTADORA" };
  if (!quotes)
    return { ...common, quotes: [], chosen: null, freightMarginCents: null, status: "COTAR_NO_C7" };
  const within = quotes.filter((q) => q.transitDays === null || q.transitDays <= policy.maxDays);
  const pool = within.length ? within : quotes;
  const chosen = [...pool].sort((a, b) => a.cents - b.cents)[0];
  const freightMarginCents = policy.chargedCents - chosen.cents;
  const status =
    chosen.transitDays !== null && chosen.transitDays > policy.maxDays
      ? "PRAZO_ACIMA_DO_PROMETIDO"
      : freightMarginCents < 0
        ? "ESCOLHIDO_COM_PREJUIZO_NO_FRETE"
        : "ESCOLHIDO";
  return { ...common, quotes, chosen, freightMarginCents, status };
}

// ---------- Custo do pedido no fornecedor ----------

export type OrderCost = {
  sku: string;
  quantity: number;
  productCents: number;
  nfCents: number;
  packCents: number;
  freightCents: number | null;
  supplierTotalCents: number | null;
  nfAlways: true;
  complete: boolean;
};

export function orderSupplierCost(
  sku: string,
  quantity: number,
  freightCents: number | null,
  maps?: readonly C7Map[],
): OrderCost | { error: string } {
  const map = maps ? resolveC7Map(sku, maps) : resolveC7Map(sku);
  if (!map) return { error: "FORNECEDOR_NAO_RESOLVIDO" };
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100)
    return { error: "QUANTIDADE_INVALIDA" };
  if (!(freightCents === null || (Number.isSafeInteger(freightCents) && freightCents >= 0)))
    return { error: "FRETE_INVALIDO" };
  const productCents = map.costCents * quantity;
  const nf = nfCents(map.costCents, map.nfBps || C7_NF_BPS) * quantity;
  const packCents = map.packCents ?? C7_PACK_CENTS;
  return {
    sku: map.sku,
    quantity,
    productCents,
    nfCents: nf,
    packCents,
    freightCents,
    supplierTotalCents: freightCents === null ? null : productCents + nf + packCents + freightCents,
    nfAlways: true,
    complete: freightCents !== null,
  };
}

// ---------- Rastreio: C7 -> Shopify (rascunho, sem escrita) ----------

export type TrackingInfo = {
  code: string;
  carrier: Carrier;
  company: string;
  url: string;
};

const carrierCompany: Record<Carrier, string> = {
  PAC: "Correios",
  SEDEX: "Correios",
  LOGGI: "Loggi",
  JADLOG: "Jadlog",
};

export function normalizeTracking(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/\s+/g, "").toUpperCase();
  return /^[A-Z0-9]{6,30}$/.test(code) ? code : null;
}

export function trackingInfo(raw: unknown, carrier: unknown): TrackingInfo | { error: string } {
  const code = normalizeTracking(raw);
  if (!code) return { error: "RASTREIO_INVALIDO" };
  if (typeof carrier !== "string" || !Object.hasOwn(carrierCompany, carrier))
    return { error: "TRANSPORTADORA_INVALIDA" };
  const c = carrier as Carrier;
  if ((c === "PAC" || c === "SEDEX") && !/^[A-Z]{2}\d{9}BR$/.test(code))
    return { error: "RASTREIO_CORREIOS_INVALIDO" };
  const url =
    c === "PAC" || c === "SEDEX"
      ? "https://rastreamento.correios.com.br/app/index.php?objeto=" + code
      : c === "JADLOG"
        ? "https://www.jadlog.com.br/jadlog/tracking?cte=" + code
        : "https://www.loggi.com/rastreador/" + code;
  return { code, carrier: c, company: carrierCompany[c], url };
}

export type FulfillmentDraft = {
  kind: "shopify_fulfillment_draft";
  orderKey: string;
  tracking: TrackingInfo;
  notifyCustomer: false;
  writeEligible: false;
  status: "RASCUNHO_SEM_ESCRITA";
};

export function fulfillmentDraft(
  orderKey: unknown,
  trackingRaw: unknown,
  carrier: unknown,
): { ok: true; draft: FulfillmentDraft; replayed: boolean } | { ok: false; error: string } {
  if (typeof orderKey !== "string" || !/^QA-[A-Z0-9-]{4,40}$/.test(orderKey))
    return { ok: false, error: "PEDIDO_INVALIDO" };
  const info = trackingInfo(trackingRaw, carrier);
  if ("error" in info) return { ok: false, error: info.error };
  return {
    ok: true,
    replayed: false,
    draft: {
      kind: "shopify_fulfillment_draft",
      orderKey,
      tracking: info,
      notifyCustomer: false,
      writeEligible: false,
      status: "RASCUNHO_SEM_ESCRITA",
    },
  };
}

// Registro idempotente de rastreio por pedido (memória, QA).
export function createTrackingRegistry() {
  const byOrder = new Map<string, FulfillmentDraft>();
  function record(orderKey: unknown, trackingRaw: unknown, carrier: unknown) {
    const built = fulfillmentDraft(orderKey, trackingRaw, carrier);
    if (!built.ok) return built;
    const prev = byOrder.get(built.draft.orderKey);
    if (prev) {
      if (prev.tracking.code !== built.draft.tracking.code || prev.tracking.carrier !== built.draft.tracking.carrier)
        return { ok: false as const, error: "RASTREIO_DIVERGENTE_PARA_PEDIDO" };
      return { ok: true as const, draft: prev, replayed: true };
    }
    byOrder.set(built.draft.orderKey, built.draft);
    return built;
  }
  return { record, size: () => byOrder.size };
}

// ---------- Dias úteis e SLA ----------

const dayMs = 86400000;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

function toUtc(day: string): number | null {
  if (!isoDay.test(day)) return null;
  const t = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(t) ? t : null;
}

// Dias úteis (seg–sex) estritamente depois de "from" até "to" inclusive.
// Feriados nacionais não são descontados: a contagem é conservadora (pode antecipar alerta).
export function businessDaysBetween(from: string, to: string): number | null {
  const a = toUtc(from);
  const b = toUtc(to);
  if (a === null || b === null) return null;
  if (b <= a) return 0;
  let n = 0;
  for (let t = a + dayMs; t <= b; t += dayMs) {
    const d = new Date(t).getUTCDay();
    if (d !== 0 && d !== 6) n++;
  }
  return n;
}

export type ShipmentSnapshot = {
  orderKey: string;
  uf: string;
  paidOn: string;
  dispatchedOn: string | null;
  deliveredOn: string | null;
  lastEventOn: string | null;
  trackingCode: string | null;
  carrierStatus:
    | "none"
    | "posted"
    | "in_transit"
    | "out_for_delivery"
    | "delivery_failed"
    | "awaiting_pickup"
    | "returned_to_sender"
    | "delivered"
    | "lost";
  attempts?: number;
};

export type SlaAlert = {
  orderKey: string;
  level: "info" | "atencao" | "critico";
  code: string;
  owner: "TITAN" | "IRIS";
  action: string;
  send: false;
};

export function monitorShipment(s: ShipmentSnapshot, today: string): SlaAlert[] {
  const alerts: SlaAlert[] = [];
  const add = (level: SlaAlert["level"], code: string, owner: SlaAlert["owner"], action: string) =>
    alerts.push({ orderKey: s.orderKey, level, code, owner, action, send: false });
  const region = regionOf(s.uf);
  if (!region) {
    add("atencao", "UF_INVALIDA", "TITAN", "Conferir UF do pedido antes de acompanhar prazo.");
    return alerts;
  }
  const policy = zonePolicy[zoneOf(region)];
  if (s.carrierStatus === "delivered" || s.deliveredOn) return alerts;
  if (s.carrierStatus === "lost") {
    add("critico", "EXTRAVIO", "IRIS", "Abrir caso de extravio: cliente escolhe reenvio ou reembolso (CDC art. 35). TITAN aciona C7.");
    return alerts;
  }
  if (!s.dispatchedOn) {
    const d = businessDaysBetween(s.paidOn, today);
    if (d !== null && d > DISPATCH_SLA_BUSINESS_DAYS)
      add("critico", "ENVIO_ATRASADO", "TITAN", "Passou de 2 dias úteis sem postagem. Conferir compra no C7.");
    else if (d === DISPATCH_SLA_BUSINESS_DAYS)
      add("atencao", "ENVIO_NO_LIMITE", "TITAN", "Último dia útil do prazo de postagem.");
    return alerts;
  }
  if (!s.trackingCode)
    add("atencao", "SEM_RASTREIO", "TITAN", "Pedido postado sem código de rastreio registrado.");
  const transit = businessDaysBetween(s.dispatchedOn, today) ?? 0;
  if (transit > policy.maxDays)
    add("critico", "ENTREGA_ATRASADA", "IRIS", "Prazo prometido de " + policy.maxDays + " dias úteis após envio estourou. Preparar alternativas do CDC; nada é enviado automaticamente.");
  else if (transit >= policy.maxDays - 2)
    add("atencao", "ENTREGA_PERTO_DO_PRAZO", "TITAN", "Faltam até 2 dias úteis para o prazo prometido.");
  if (s.lastEventOn) {
    const idle = businessDaysBetween(s.lastEventOn, today) ?? 0;
    if (idle >= 5)
      add("atencao", "SEM_MOVIMENTACAO", "TITAN", "Sem atualização de rastreio há " + idle + " dias úteis. Verificar possível extravio.");
  }
  if (s.carrierStatus === "delivery_failed") {
    const n = s.attempts ?? 1;
    add(n >= 3 ? "critico" : "atencao", "ENTREGA_NAO_REALIZADA", "IRIS", "Tentativa " + n + " falhou. Preparar contato para confirmar endereço; envio depende de autorização.");
  }
  if (s.carrierStatus === "awaiting_pickup")
    add("atencao", "AGUARDANDO_RETIRADA", "IRIS", "Objeto aguardando retirada. Preparar aviso ao cliente; envio depende de autorização.");
  if (s.carrierStatus === "returned_to_sender")
    add("critico", "DEVOLVIDO_AO_REMETENTE", "TITAN", "Voltou ao C7. Decidir reenvio (novo frete) ou cancelamento com reembolso.");
  return alerts;
}

// ---------- Entrega malsucedida ----------

export function failedDeliveryPlan(status: ShipmentSnapshot["carrierStatus"], attempts: number) {
  if (status === "returned_to_sender")
    return { owner: "TITAN" as const, next: "DECIDIR_REENVIO_OU_REEMBOLSO", customerMessageSent: false as const, chargeEligible: false as const };
  if (status === "awaiting_pickup")
    return { owner: "IRIS" as const, next: "AVISAR_RETIRADA_APOS_AUTORIZACAO", customerMessageSent: false as const, chargeEligible: false as const };
  if (status === "delivery_failed" && attempts >= 3)
    return { owner: "IRIS" as const, next: "CONFIRMAR_ENDERECO_ANTES_DE_NOVO_ENVIO", customerMessageSent: false as const, chargeEligible: false as const };
  if (status === "delivery_failed")
    return { owner: "TITAN" as const, next: "AGUARDAR_NOVA_TENTATIVA_DA_TRANSPORTADORA", customerMessageSent: false as const, chargeEligible: false as const };
  return { owner: "TITAN" as const, next: "SEM_ACAO", customerMessageSent: false as const, chargeEligible: false as const };
}

// ---------- Falta de estoque ----------

export function stockOutPlan(inStock: boolean | null, parseOk: boolean) {
  if (!parseOk || inStock === null)
    return { status: "ESTOQUE_NAO_CONFIRMADO" as const, owner: "TITAN" as const, next: "Conferir página C7 manualmente antes de comprar.", purchaseEligible: false as const, customerMessageSent: false as const };
  if (inStock)
    return { status: "EM_ESTOQUE" as const, owner: "TITAN" as const, next: "Seguir fluxo de compra manual bloqueado por gates.", purchaseEligible: false as const, customerMessageSent: false as const };
  return {
    status: "SEM_ESTOQUE" as const,
    owner: "TITAN" as const,
    next: "Não comprar. Sinalizar produto para pausa na loja (decisão do titular) e preparar opções ao cliente: aguardar reposição ou cancelar com reembolso integral.",
    purchaseEligible: false as const,
    customerMessageSent: false as const,
  };
}

// ---------- Cancelamento ----------

export type CancelPoint = "antes_da_compra_c7" | "comprado_nao_postado" | "postado" | "entregue";

export function cancellationPlan(point: CancelPoint, supplierAlreadyPaid: boolean) {
  if (point === "antes_da_compra_c7")
    return { allowed: true, path: "CANCELAR_E_REEMBOLSAR_CLIENTE", supplierCostLost: false, owner: "TITAN" as const, refundEligible: false as const };
  if (point === "comprado_nao_postado")
    return { allowed: true, path: "PEDIR_CANCELAMENTO_AO_C7_ANTES_DA_POSTAGEM", supplierCostLost: supplierAlreadyPaid, owner: "TITAN" as const, refundEligible: false as const };
  if (point === "postado")
    return { allowed: false, path: "TRATAR_COMO_RECUSA_OU_DEVOLUCAO_APOS_ENTREGA", supplierCostLost: true, owner: "IRIS" as const, refundEligible: false as const };
  return { allowed: false, path: "TRATAR_COMO_ARREPENDIMENTO_OU_DEFEITO", supplierCostLost: true, owner: "IRIS" as const, refundEligible: false as const };
}

// ---------- Trocas e devoluções ----------

export type ReturnReason = "arrependimento" | "defeito" | "produto_errado" | "avaria_transporte";

export type ReturnPlan = {
  reason: ReturnReason;
  withinWindow: boolean;
  customerRight: string;
  customerRefundIncludesShipping: boolean;
  returnFreightPaidBy: "loja" | "nenhum";
  c7Path: string;
  c7Outcome: string;
  owner: "IRIS";
  supplierOwner: "TITAN";
  refundEligible: false;
  supplierContact: false;
};

export function returnPlan(reason: ReturnReason, daysSinceDelivery: number): ReturnPlan | { error: string } {
  if (!Number.isSafeInteger(daysSinceDelivery) || daysSinceDelivery < 0)
    return { error: "PRAZO_INVALIDO" };
  const base = { reason, owner: "IRIS" as const, supplierOwner: "TITAN" as const, refundEligible: false as const, supplierContact: false as const };
  if (reason === "arrependimento") {
    const ok = daysSinceDelivery <= 7;
    return {
      ...base,
      withinWindow: ok,
      customerRight: ok
        ? "CDC art. 49: devolução do valor pago, inclusive frete, em até 7 dias corridos do recebimento."
        : "Fora dos 7 dias: arrependimento não é obrigatório; defeito ainda pode ser alegado.",
      customerRefundIncludesShipping: ok,
      returnFreightPaidBy: ok ? "loja" : "nenhum",
      c7Path: "Devolução sem defeito: produto volta para a C7 e vira crédito em mercadoria.",
      c7Outcome: "Crédito em mercadoria para próxima venda; custo do frete reverso fica com a loja.",
    };
  }
  if (reason === "defeito") {
    const ok = daysSinceDelivery <= 30;
    return {
      ...base,
      withinWindow: ok,
      customerRight: ok
        ? "Garantia de 30 dias do fornecedor; CDC dá 30 dias para reclamar de vício em produto não durável, sem reduzir direitos de vício oculto."
        : "Após 30 dias ainda pode haver vício oculto (prazo conta da descoberta). Analisar caso a caso.",
      customerRefundIncludesShipping: true,
      returnFreightPaidBy: "loja",
      c7Path: "Defeito de fabricação: C7 substitui por produto funcional sem custo adicional.",
      c7Outcome: "Troca pela C7; se o cliente preferir, reembolso pela loja.",
    };
  }
  if (reason === "produto_errado")
    return {
      ...base,
      withinWindow: true,
      customerRight: "Produto diferente do anunciado: cliente escolhe correção, troca ou reembolso.",
      customerRefundIncludesShipping: true,
      returnFreightPaidBy: "loja",
      c7Path: "Produto errado enviado pela C7: correção do envio, reembolso integral ou saldo de 100%.",
      c7Outcome: "C7 cobre; TITAN registra a ocorrência.",
    };
  return {
    ...base,
    withinWindow: true,
    customerRight: "Avaria no transporte: troca ou reembolso ao cliente.",
    customerRefundIncludesShipping: true,
    returnFreightPaidBy: "loja",
    c7Path: "Registrar fotos e acionar C7/transportadora; regra de avaria da C7 ainda não confirmada por e-mail.",
    c7Outcome: "Pendente de confirmação da C7.",
  };
}

// ---------- Reembolso (cálculo, sem gateway) ----------

export function refundQuote(reason: ReturnReason, productPaidCents: number, shippingPaidCents: number) {
  for (const v of [productPaidCents, shippingPaidCents])
    if (!Number.isSafeInteger(v) || v < 0) return { error: "VALOR_INVALIDO" };
  return {
    reason,
    refundCents: productPaidCents + shippingPaidCents,
    includesShipping: true,
    gateway: "mercado_pago",
    method: "mesmo meio de pagamento",
    refundEligible: false as const,
    note: "Cálculo apenas. Reembolso real exige autorização do titular.",
  };
}

// ---------- Confirmação de recebimento ----------

export function receiptStatus(s: Pick<ShipmentSnapshot, "carrierStatus" | "deliveredOn">, customerConfirmed: boolean) {
  const carrierDelivered = s.carrierStatus === "delivered" || !!s.deliveredOn;
  if (customerConfirmed) return { status: "CONFIRMADO_PELO_CLIENTE" as const, deliveredOn: s.deliveredOn, source: "cliente" as const };
  if (carrierDelivered) return { status: "ENTREGUE_PELA_TRANSPORTADORA" as const, deliveredOn: s.deliveredOn, source: "transportadora" as const };
  return { status: "NAO_ENTREGUE" as const, deliveredOn: null, source: null };
}

// ---------- Painel logístico (QA) ----------

export function logisticsBoard(maps: readonly C7Map[]) {
  const examples: Destination[] = [
    { uf: "SP", quoteKey: "SP-CAPITAL" },
    { uf: "RS", quoteKey: "POA" },
    { uf: "MG", quoteKey: "BH" },
    { uf: "DF", quoteKey: "BRASILIA" },
    { uf: "ES", quoteKey: "ES" },
    { uf: "PE", quoteKey: "RECIFE" },
    { uf: "AM", quoteKey: "MANAUS" },
    { uf: "BA", postalCode: "40020000" },
    { uf: "RJ" },
  ];
  return {
    mode: "qa-simulacao" as const,
    gates: logisticsGates,
    orders: null,
    dispatchSlaBusinessDays: DISPATCH_SLA_BUSINESS_DAYS,
    zones: zonePolicy,
    carriers: examples.map((d) => ({ uf: d.uf, quoteKey: d.quoteKey ?? d.postalCode ?? null, ...chooseCarrier(d) })),
    costs: maps.filter((m) => m.active).map((m) => orderSupplierCost(m.sku, 1, null, maps)),
    returns: (["arrependimento", "defeito", "produto_errado", "avaria_transporte"] as ReturnReason[]).map((r) => returnPlan(r, r === "arrependimento" ? 5 : 20)),
    rules: [
      "Postagem em até 2 dias úteis após pagamento.",
      "Sul/Sudeste/Centro-Oeste: frete cobrado R$ 27,50, 5 a 10 dias úteis após envio.",
      "Norte/Nordeste: frete cobrado R$ 35,00, 7 a 21 dias úteis após envio.",
      "Escolher a transportadora mais barata cotada no C7 que cumpra o prazo; sem cotação, TITAN cota antes de comprar.",
      "NF de 4% sempre somada; embalagem R$ 1,50 por pedido.",
      "Rastreio do C7 vira rascunho de fulfillment Shopify com notifyCustomer=false; escrita bloqueada.",
      "Nenhuma mensagem ao cliente ou ao fornecedor sai automaticamente.",
    ],
  };
}

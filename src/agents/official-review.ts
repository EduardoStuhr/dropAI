// Pure read model. Input is the same validated projections as the private GET,
// never request data, previous tasks, account settings or an inference.
import type { Row } from "../core.ts";
import { regions, sku as quotedSku } from "../operations/gubo-contract.ts";
import { fields } from "./monitor.ts";
import { excluded } from "./primary-policy.ts";
import { discards } from "./index-evidence.ts";

const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
function atlas(s: Row, now: number) {
  const pages = new Set<string>(),
    excludedPages = new Set<string>();
  const filtered = [];
  let until = Infinity;
  for (const h of s.history) {
    if (h.phase !== "CONCLUIDO" || h.credits !== 1) continue;
    if (h.reason === "FILTERED") {
      filtered.push({
        batch: h.batch,
        receipt: h.request_id,
        at: h.at,
        reasons: discards
          .filter((k) => h.rejected[k] > 0)
          .map((code) => ({ code, count: h.rejected[code] })),
      });
    }
    if (h.reason !== "OK" || h.until <= now) continue;
    until = Math.min(until, h.until);
    for (const source of h.sources) {
      const url = source.evidence.url;
      pages.add(url);
      if (excluded(source.triage)) excludedPages.add(url);
    }
  }
  // Never modify the approved query on the wire. Only suggest an unused topic.
  const next =
    s.options.find((o: Row) => o.actor === "MERCURY") ??
    s.options.find((o: Row) => o.actor === "ATLAS");
  return {
    pages: pages.size,
    excluded: excludedPages.size,
    filtered,
    until: Number.isFinite(until) ? until : null,
    next: next?.id ?? null,
    demand: null,
  };
}
function matched(shop: Row, m: Row | null, now: number) {
  if (
    !m?.variant ||
    !positive(m.at) ||
    !positive(m.until) ||
    shop.phase !== "CONCLUÍDO" ||
    shop.scopesVerified !== true ||
    !positive(shop.revision) ||
    shop.until <= now ||
    shop.until !== m.until ||
    shop.observed !== m.at ||
    m.at > now ||
    !Number.isSafeInteger(m.quantity) ||
    m.quantity < 0
  )
    return null;
  const d = shop.drafts.filter(
    (x: Row) => x.variant === m.variant && x.tracked === true,
  );
  if (d.length !== 1) return null;
  return {
    revision: shop.revision,
    at: m.at,
    until: m.until,
    variant: m.variant,
    units: m.quantity,
  };
}
function quote(c: Row, v: Row, now: number) {
  const q = c.freight,
    r = q?.result;
  if (
    !r ||
    q.phase !== "PRONTA" ||
    q.sameCatalog !== true ||
    q.referenceAt !== c.at ||
    !v.available ||
    q.sku !== quotedSku ||
    v.sku !== q.sku ||
    q.units !== 1 ||
    q.cep !== regions.SE ||
    !positive(q.revision) ||
    q.revision <= c.catalogRevision ||
    q.revision > c.revision ||
    !positive(q.at) ||
    q.at < c.at ||
    q.at > now ||
    !positive(r.expires) ||
    r.expires <= now ||
    !positive(r.cents) ||
    !positive(r.days) ||
    r.days !== r.productionDays + r.transitDays
  )
    return null;
  return {
    revision: q.revision,
    at: q.at,
    until: r.expires,
    cep: q.cep,
    units: 1,
    service: r.service,
    productionDays: r.productionDays,
    transitDays: r.transitDays,
    cents: r.cents,
  };
}
function reviewVariant(c: Row, v: Row, shop: Row, now: number) {
  const draft = matched(shop, v.mapping, now),
    freight = quote(c, v, now);
  // Neither price reference nor a shipment estimate is settled evidence.
  // No official receipt currently supplies the cohort required by validation/finance.ts.
  const APOLLO = {
    currency: "BRL",
    referenceCents: v.cents,
    quotedFreightCents: freight?.cents ?? null,
    acquisitionCents: null,
    paidFreightCents: null,
    processingCents: null,
    feesCents: null,
    dutiesCents: null,
    returnsCents: null,
    cacCents: null,
    saleCents: null,
    landedCents: null,
    marginBps: null,
  };
  const MERCURY = { sku: v.sku, boundSku: v.boundSku, draft };
  const TITAN = {
    podAvailable: v.available,
    capacity: null,
    reservedUnits: null,
    nationalDispatch: null,
    freight,
  };
  // Reuse the existing fifteen criteria. Only catalog identity and the
  // destination-specific quote can be observed in this release.
  const missing = Object.entries(fields)
    .filter(([key]) => {
      if (key === "sku") return !v.sku;
      if (key === "freight" || key === "delivery") return !freight;
      if (key === "availability") return !v.available;
      return true;
    })
    .map(([, title]) => title);
  const blockers = [
    ...missing,
    ...(!draft ? ["Vínculo único com o SKU do DRAFT"] : []),
    ...(!v.available ? ["POD indisponível"] : []),
    "Capacidade ou estoque reservado",
    "Origem nacional do despacho",
    "Taxas, tributos e processamento",
    "Custo de devolução",
    "CAC",
    "Compatibilidade do frete por mercado",
  ];
  return {
    until: Math.min(
      c.until,
      draft?.until ?? Infinity,
      freight?.until ?? Infinity,
    ),
    MERCURY,
    TITAN,
    APOLLO,
    NEXUS: {
      blockers,
      shortlisted: blockers.length === 0,
      finalist: false,
      approved: false,
    },
  };
}
export function officialReview(
  s: Row | null,
  c: Row,
  shop: Row,
  now = Date.now(),
) {
  const IRIS = {
    origin: "Shopify Admin · Apps",
    reported: "2026-12-30",
    method: "Relato do operador",
    marketShipping: "BLOQUEADO",
    checkout: "BLOQUEADO",
    returnPolicyApproved: false,
  };
  if (s?.readers !== true || s.status === "CONCILIAR")
    return { status: "REVISÃO INDISPONÍVEL", IRIS, approved: false };
  const fresh =
    c.phase === "LIDO" &&
    c.more === false &&
    positive(c.catalogRevision) &&
    c.catalogRevision <= c.revision &&
    positive(c.at) &&
    c.at <= now &&
    c.until === c.at + 300000 &&
    c.until > now;
  const cards = fresh
    ? c.variants.map((v: Row) => reviewVariant(c, v, shop, now))
    : [];
  return {
    status: "NO-GO",
    IRIS,
    ATLAS: atlas(s, now),
    approved: false,
    catalog: fresh
      ? {
          source: "Gubo · catálogo oficial",
          revision: c.catalogRevision,
          at: c.at,
          until: c.until,
        }
      : null,
    cards,
    NEXUS: {
      shortlist: cards
        .filter((x: Row) => x.NEXUS.shortlisted)
        .map((x: Row) => x.MERCURY.sku),
      finalists: cards
        .filter((x: Row) => x.NEXUS.finalist)
        .map((x: Row) => x.MERCURY.sku),
    },
  };
}

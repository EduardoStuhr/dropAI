// Periodic C7 stock/price check. Fetches mapped product pages, stores the
// result and raises local alerts. Production cron stays off.
import {
  C7_MAP_SQL,
  c7ApiUrl,
  C7_PRODUCT_URL,
  mapFromRow,
  type C7Map,
} from "./c7-catalog.ts";
import { parseC7Html, parseC7Json, type C7Offer } from "./c7-parse.ts";
import { c7Slug } from "./c7-catalog.ts";
import type { Alert } from "./daily-report.ts";

export const C7_CHECK_FLAG = "C7_CHECK_ENABLED";
const PAGE_CAP = 512_000;
const JSON_CAP = 128_000;
const TIMEOUT_MS = 8000;

export type CheckEnv = {
  DB: D1Database;
  AGENT_ENV?: string;
  C7_CHECK_ENABLED?: string;
  PROD_ACCESS_AUTH_ENABLED?: string;
  PROD_C7_CHECK_ENABLED?: string;
};

export type CheckRow = {
  mapId: string;
  sku: string;
  offer: C7Offer;
  alerts: Alert[];
};

export function c7CheckAllowed(e: {
  AGENT_ENV?: string;
  C7_CHECK_ENABLED?: string;
  PROD_ACCESS_AUTH_ENABLED?: string;
  PROD_C7_CHECK_ENABLED?: string;
}) {
  if (e.AGENT_ENV === "production")
    return (
      e.PROD_ACCESS_AUTH_ENABLED === "true" && e.PROD_C7_CHECK_ENABLED === "true"
    );
  return e.AGENT_ENV !== "production" && e.C7_CHECK_ENABLED === "true";
}

export function costRose(mappedCents: number, observedCents: number) {
  return observedCents * 100 > mappedCents * 105;
}

export function alertsForOffer(map: C7Map, offer: C7Offer): Alert[] {
  const alerts: Alert[] = [];
  if (!offer.parseOk) {
    alerts.push({
      code: "C7_PARSE",
      actor: "SENTINEL",
      text:
        "Falha ao ler a página C7 de " +
        map.sku +
        " (" +
        offer.reason +
        "). Conferir HTML e margem manualmente.",
    });
    return alerts;
  }
  if (offer.inStock === false)
    alerts.push({
      code: "C7_SEM_ESTOQUE",
      actor: "SENTINEL",
      text: "C7 sem estoque para " + map.sku + ". Suspender oferta até repor.",
    });
  const observed = offer.dropshipPriceCents ?? offer.priceCents;
  if (observed !== null && observed !== map.costCents)
    alerts.push({
      code: "C7_PRECO_MUDOU",
      actor: "APOLLO",
      text:
        "Preço C7 de " +
        map.sku +
        " mudou: cadastrado " +
        money(map.costCents) +
        ", lido " +
        money(observed) +
        ". Recalcular margem APOLLO.",
    });
  if (observed !== null && costRose(map.costCents, observed))
    alerts.push({
      code: "C7_CUSTO_SUBIU",
      actor: "APOLLO",
      text:
        "Custo C7 de " +
        map.sku +
        " subiu mais de 5%. Recalcular margem APOLLO.",
    });
  if (offer.stockControlled === false)
    alerts.push({
      code: "C7_ESTOQUE_NAO_CONTROLADO",
      actor: "SENTINEL",
      text:
        "C7 não controla a quantidade de " +
        map.sku +
        ". Disponível enquanto ativo; conferir antes de comprar.",
    });
  return alerts;
}

function money(cents: number) {
  return "R$ " + (cents / 100).toFixed(2).replace(".", ",");
}

async function readBody(res: Response, cap: number) {
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > cap) throw Error("CORPO_EXCESSIVO");
  return new TextDecoder().decode(buf);
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

class C7ReadError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export function describeFetchError(err: unknown): string {
  if (err instanceof C7ReadError) return err.code;
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err);
  if (name === "TimeoutError" || name === "AbortError" || /timed? ?out|aborted/i.test(msg))
    return "TIMEOUT";
  if (/redirect/i.test(msg)) return "REDIRECT_RECUSADO";
  if (/CORPO_EXCESSIVO|HOST_RECUSADO/.test(msg)) return msg;
  return "ERRO_REDE";
}

async function fetchC7(
  url: string,
  send: typeof fetch,
  cap: number,
  browserUa: boolean,
) {
  const target = new URL(url);
  if (target.protocol !== "https:" || target.hostname !== "www.c7drop.com.br")
    throw new C7ReadError("HOST_RECUSADO");
  let res: Response;
  try {
    res = await send(url, {
      method: "GET",
      redirect: "error",
      headers: {
        Accept: "text/html,application/json",
        ...(browserUa ? { "User-Agent": BROWSER_UA } : {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new C7ReadError(describeFetchError(err));
  }
  if (!res.ok) throw new C7ReadError("HTTP_" + res.status);
  try {
    return await readBody(res, cap);
  } catch (err) {
    throw new C7ReadError(describeFetchError(err));
  }
}

function failedOffer(map: C7Map, reason: string): C7Offer {
  return {
    parseOk: false,
    source: "none",
    slug: null,
    sku: map.sku,
    priceCents: null,
    dropshipPriceCents: null,
    inStock: null,
    stockUnits: null,
    stockControlled: null,
    reason: reason.slice(0, 180),
  };
}

// The C7 storefront answers 403 "Acesso não permitido" to the product HTML
// when the request has no browser User-Agent (Workers send none), and that
// HTML is only a Next.js shell. The public JSON the page itself loads is not
// blocked, so it is read first. HTML stays as a fallback, sent with a browser
// User-Agent. Every failure keeps its cause (HTTP status, timeout, redirect,
// network, size) in the stored detail.
export async function observeC7(
  map: C7Map,
  send: typeof fetch = fetch,
): Promise<C7Offer> {
  if (!C7_PRODUCT_URL.test(map.supplierUrl))
    return failedOffer(map, "URL_RECUSADA");
  const notes: string[] = [];
  const api = c7ApiUrl(map.supplierUrl);
  if (api) {
    try {
      const raw = await fetchC7(api, send, JSON_CAP, false);
      let parsed: C7Offer;
      try {
        parsed = parseC7Json(JSON.parse(raw), c7Slug(map.supplierUrl));
      } catch {
        parsed = parseC7Json(null, c7Slug(map.supplierUrl));
      }
      if (parsed.parseOk) return parsed;
      notes.push("JSON_" + parsed.reason);
    } catch (err) {
      notes.push("JSON_" + describeFetchError(err));
    }
  }
  try {
    const html = await fetchC7(map.supplierUrl, send, PAGE_CAP, true);
    const fromHtml = parseC7Html(html, map.supplierUrl);
    if (fromHtml.parseOk) return fromHtml;
    notes.push("HTML_" + fromHtml.reason);
  } catch (err) {
    notes.push("HTML_" + describeFetchError(err));
  }
  return failedOffer(map, "FALHA_LEITURA:" + (notes.join(";") || "SEM_FONTE"));
}

const CHECK_SQL =
  "INSERT OR REPLACE INTO supplier_checks(id,map_id,checked_at,parse_ok,in_stock,price_cents,stock_units,alert,detail) VALUES(?,?,?,?,?,?,?,?,?)";
const LATEST_SQL = `SELECT s.sku, c.parse_ok, c.in_stock, c.price_cents, c.alert
         FROM supplier_checks c
         JOIN supplier_skus s ON s.id=c.map_id
         WHERE c.checked_at=(SELECT max(checked_at) FROM supplier_checks x WHERE x.map_id=c.map_id)`;

export function checkValues(
  map: C7Map,
  offer: C7Offer,
  alerts: Alert[],
  now: number,
) {
  return [
    map.id + "/" + now,
    map.id,
    now,
    offer.parseOk ? 1 : 0,
    offer.inStock === null ? null : offer.inStock ? 1 : 0,
    offer.dropshipPriceCents ?? offer.priceCents,
    offer.stockUnits,
    alerts.map((a) => a.code).join(",") || null,
    offer.reason,
  ] as const;
}

export function alertsFromRows(rows: Record<string, unknown>[]): Alert[] {
  const alerts: Alert[] = [];
  for (const r of rows) {
    if (Number(r.parse_ok) !== 1)
      alerts.push({
        code: "C7_PARSE",
        actor: "SENTINEL",
        text: "Falha ao ler a página C7 de " + r.sku + ".",
      });
    else if (r.in_stock === 0 || r.in_stock === false)
      alerts.push({
        code: "C7_SEM_ESTOQUE",
        actor: "SENTINEL",
        text: "C7 sem estoque para " + r.sku + ".",
      });
    if (String(r.alert ?? "").split(",").includes("C7_CUSTO_SUBIU"))
      alerts.push({
        code: "C7_CUSTO_SUBIU",
        actor: "APOLLO",
        text: "Custo C7 de " + r.sku + " subiu mais de 5%. Recalcular margem.",
      });
  }
  return alerts;
}

export async function runC7Checks(
  e: CheckEnv,
  send: typeof fetch = fetch,
  now = Date.now(),
) {
  if (!c7CheckAllowed(e))
    return {
      ran: false as const,
      cron: false,
      production: e.AGENT_ENV === "production",
      checks: [] as CheckRow[],
    };
  const listed = await e.DB.prepare(C7_MAP_SQL).all<Record<string, unknown>>();
  const maps = (listed.results ?? []).map(mapFromRow);
  const checks: CheckRow[] = [];
  for (const map of maps.filter((m) => m.active)) {
    try {
      const offer = await observeC7(map, send);
      const alerts = alertsForOffer(map, offer);
      await e.DB.prepare(CHECK_SQL)
        .bind(...checkValues(map, offer, alerts, now))
        .run();
      checks.push({ mapId: map.id, sku: map.sku, offer, alerts });
    } catch {
      const offer = failedOffer(map, "FALHA_LEITURA:ERRO_INTERNO");
      const alerts = alertsForOffer(map, offer);
      try {
        await e.DB.prepare(CHECK_SQL)
          .bind(...checkValues(map, offer, alerts, now))
          .run();
      } catch {
        /* keep going: one SKU must not abort the rest */
      }
      checks.push({ mapId: map.id, sku: map.sku, offer, alerts });
    }
  }
  return {
    ran: true as const,
    cron: false,
    production: e.AGENT_ENV === "production",
    checks,
    alerts: checks.flatMap((c) => c.alerts),
  };
}

export function readLatestC7Alerts(db: D1Database): Promise<Alert[]>;
export function readLatestC7Alerts(
  db: D1Database,
  strict: true,
): Promise<Alert[]>;
export async function readLatestC7Alerts(
  db: D1Database,
  strict = false,
): Promise<Alert[]> {
  try {
    const rows = await db.prepare(LATEST_SQL).all<Record<string, unknown>>();
    return alertsFromRows(rows.results ?? []);
  } catch (err) {
    if (strict) throw err;
    return [];
  }
}

export { CHECK_SQL, LATEST_SQL };

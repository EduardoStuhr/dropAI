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
import type { Alert } from "./daily-report.ts";

export const C7_CHECK_FLAG = "C7_CHECK_ENABLED";
const PAGE_CAP = 512_000;
const JSON_CAP = 128_000;
const TIMEOUT_MS = 8000;

export type CheckEnv = {
  DB: D1Database;
  AGENT_ENV?: string;
  C7_CHECK_ENABLED?: string;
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
}) {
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
        ". Conferir HTML e margem manualmente.",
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
  if (observed !== null && costRose(map.costCents, observed))
    alerts.push({
      code: "C7_CUSTO_SUBIU",
      actor: "APOLLO",
      text:
        "Custo C7 de " +
        map.sku +
        " subiu mais de 5%. Recalcular margem APOLLO.",
    });
  return alerts;
}

async function readBody(res: Response, cap: number) {
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > cap) throw Error("CORPO_EXCESSIVO");
  return new TextDecoder().decode(buf);
}

async function fetchC7(url: string, send: typeof fetch, cap: number) {
  const target = new URL(url);
  if (target.protocol !== "https:" || target.hostname !== "www.c7drop.com.br")
    throw Error("HOST_RECUSADO");
  const res = await send(url, {
    method: "GET",
    redirect: "error",
    headers: { Accept: "text/html,application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw Error("HTTP_" + res.status);
  return readBody(res, cap);
}

export async function observeC7(
  map: C7Map,
  send: typeof fetch = fetch,
): Promise<C7Offer> {
  if (!C7_PRODUCT_URL.test(map.supplierUrl))
    return parseC7Html("", map.supplierUrl);
  try {
    const html = await fetchC7(map.supplierUrl, send, PAGE_CAP);
    const fromHtml = parseC7Html(html, map.supplierUrl);
    if (fromHtml.parseOk) return fromHtml;
    const api = c7ApiUrl(map.supplierUrl);
    if (!api) return fromHtml;
    const raw = await fetchC7(api, send, JSON_CAP);
    try {
      return parseC7Json(JSON.parse(raw), fromHtml.slug);
    } catch {
      return parseC7Json(null, fromHtml.slug);
    }
  } catch {
    return {
      parseOk: false,
      source: "none",
      slug: null,
      sku: map.sku,
      priceCents: null,
      dropshipPriceCents: null,
      inStock: null,
      stockUnits: null,
      reason: "FALHA_LEITURA",
    };
  }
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
      const offer = parseC7Json(null, null);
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
    production: false,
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

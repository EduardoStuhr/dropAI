import { repo } from "./db.ts";
import type { Row } from "./core.ts";

// One pre-approved PUBLIC reference from research.ts. No arbitrary search or destinations.
const sku = "CJGJ1734054-Gray";
export const root = "https://developers.cjdropshipping.com/api2.0/v1/";
export interface CJ {
  CJ_ACCESS_TOKEN?: string;
  CJ_TOKEN_EXPIRES_AT?: string;
  CJ_READ_ENABLED?: string;
  CJ_ROTATED?: string;
  CJ_DAILY_POINTS?: string;
  CJ_REQUEST_POINTS?: string;
}
type Env = CJ & { DB: D1Database };
export const points = {
  list: 50,
  detail: 10,
  variant: 10,
  stock: 10,
  freight: 10,
} as const;
type Kind = keyof typeof points;
export function cjPolicy(e: CJ) {
  const cap = (s: string | undefined, m: number) =>
    Number.isSafeInteger(Number(s)) && Number(s) > 0
      ? Math.min(Number(s), m)
      : 0;
  const present = !!e.CJ_ACCESS_TOKEN,
    rotated = e.CJ_ROTATED === "true",
    daily = cap(e.CJ_DAILY_POINTS, 500),
    single = cap(e.CJ_REQUEST_POINTS, 50);
  return {
    present,
    rotated,
    daily,
    single,
    ready:
      present &&
      rotated &&
      e.CJ_READ_ENABLED === "true" &&
      Date.parse(e.CJ_TOKEN_EXPIRES_AT || "") > Date.now() + 60000 &&
      daily >= 10 &&
      single >= 10,
  };
}
export class CJError extends Error {}
export async function cjJSON(response: Response, max: number) {
  if (response.status === 429)
    throw new CJError("Limite de frequência ou pontos CJ");
  if ([401, 403].includes(response.status))
    throw new CJError("Acesso CJ recusado");
  if (
    !response.ok ||
    response.redirected ||
    !response.body ||
    Number(response.headers.get("content-length") || 0) > max
  )
    return invalid();
  const reader = response.body.getReader(),
    data = new Uint8Array(max);
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (n + value.length > max) return invalid();
      data.set(value, n);
      n += value.length;
    }
    const json = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(0, n)),
    );
    if (json?.code === 1600014)
      throw new CJError("CJ suspensa • reativação manual");
    if (json?.code === 429) throw new CJError("Limite de pontos CJ");
    if (json?.code !== 200 || json.result !== true || json.success === false)
      return invalid();
    return json.data;
  } catch (err) {
    if (err instanceof CJError) throw err;
    return invalid();
  } finally {
    await reader.cancel().catch(() => {});
  }
}
const invalid = (): never => {
  throw new CJError("Resposta CJ incompatível");
};
const money = (v: unknown) => {
  if (
    (typeof v !== "string" && typeof v !== "number") ||
    !/^\d{1,7}(\.\d{1,2})?$/.test(String(v))
  )
    return invalid();
  const [whole, part = ""] = String(v).split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
};
const scope = (k: Kind) => "C4:CN-BR:1:" + k;
const scopeLive =
  "(SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')";
export async function cachedCJ(e: Env, k: Kind) {
  const row = await repo(e)
    .stmt(
      "SELECT summary FROM supplier_reads WHERE scope=? AND state='complete' AND started>? ORDER BY started DESC LIMIT 1",
      scope(k),
      Date.now() - 900000,
    )
    .first<string>("summary");
  return row ? JSON.parse(row) : null;
}
function normalize(k: Kind, data: any, vid?: string) {
  switch (k) {
    case "list": {
      if (
        !Array.isArray(data?.content) ||
        data.content.some((x: Row) => !Array.isArray(x?.productList))
      )
        return invalid();
      const rows = data.content
        .flatMap((x: Row) => x.productList)
        .filter((v: Row) => v.sku === sku.split("-")[0]);
      return {
        matches: rows.length,
        price: rows.length === 1 ? money(rows[0].sellPrice) : null,
      };
    }
    case "detail":
      if (
        !Array.isArray(data?.variants) ||
        !data.variants.some((x: Row) => x.variantSku === sku)
      )
        return invalid();
      return {
        variants: data.variants.length,
        price: /^\d+(\.\d{1,2})?$/.test(data.sellPrice)
          ? money(data.sellPrice)
          : null,
      };
    case "variant": {
      const rows = Array.isArray(data)
        ? data.filter((x: Row) => x.variantSku === sku)
        : [];
      if (
        rows.length !== 1 ||
        typeof rows[0].vid !== "string" ||
        !/^[\w-]{1,64}$/.test(rows[0].vid)
      )
        return invalid();
      const x = rows[0];
      if (!Number.isFinite(x.variantWeight) || x.variantWeight <= 0)
        return invalid();
      return {
        vid: x.vid,
        price: money(x.variantSellPrice),
        grams: x.variantWeight,
      };
    }
    case "stock":
      if (
        !Array.isArray(data) ||
        data.length > 80 ||
        !vid ||
        data.some(
          (x) =>
            x.vid !== vid ||
            typeof x.countryCode !== "string" ||
            !/^[A-Z]{2}$/.test(x.countryCode) ||
            !Number.isSafeInteger(x.totalInventoryNum) ||
            x.totalInventoryNum < 0,
        )
      )
        return invalid();
      return {
        warehouses: data.map((x) => ({
          country: x.countryCode,
          units: x.totalInventoryNum,
        })),
      };
    case "freight":
      if (!Array.isArray(data) || !vid || data.length > 100) return invalid();
      return {
        route: "CN-BR",
        qty: 1,
        zip: null,
        options: data.slice(0, 10).map((x) => ({
          freight: money(x.logisticPrice),
          days:
            typeof x.logisticAging === "string" &&
            /^[0-9 -]{1,16}$/.test(x.logisticAging)
              ? x.logisticAging
              : null,
        })),
      };
  }
}
export function publicCJ(v: Row | null) {
  if (!v) return null;
  const { vid, ...safe } = v;
  return safe;
}
export async function readCJ(
  e: Env,
  k: Kind,
  id: string,
  send: typeof fetch = fetch,
  variantOnly = false,
) {
  const policy = cjPolicy(e),
    { stmt } = repo(e);
  if (
    (variantOnly && k !== "variant") ||
    !Object.hasOwn(points, k) ||
    !policy.ready ||
    points[k] > policy.single ||
    !/^[a-f0-9-]{36}$/.test(id)
  )
    throw new CJError("CJ bloqueada por configuração ou teto");
  if (!(await stmt("SELECT 1 WHERE " + scopeLive).first()))
    throw new CJError("Pausa ativa");
  const existing = await stmt(
    "SELECT scope,state,summary,started FROM supplier_reads WHERE id=?",
    id,
  ).first<Row>();
  if (existing) {
    if (
      existing.scope !== scope(k) ||
      existing.state !== "complete" ||
      existing.started <= Date.now() - 900000
    )
      throw new CJError("Pedido já registrado ou pendente");
    return { cached: true, ...publicCJ(JSON.parse(existing.summary)) };
  }
  const hit = await cachedCJ(e, k);
  if (hit) return { cached: true, ...publicCJ(hit) };
  const vid = (await cachedCJ(e, "variant"))?.vid;
  if ((k === "stock" || k === "freight") && !vid)
    throw new CJError("Leia a variante C4 primeiro");
  const path = {
    list: "product/listV2?page=1&size=10&keyWord=" + sku.split("-")[0],
    detail: "product/query?variantSku=" + sku,
    variant: "product/variant/query?variantSku=" + sku,
    stock: "product/stock/queryByVid?vid=" + encodeURIComponent(vid),
    freight: "logistic/freightCalculate",
  }[k];
  const now = Date.now(),
    day = new Date(now).toISOString().slice(0, 10);
  const claim = await stmt(
    `INSERT OR IGNORE INTO supplier_reads(id,scope,day,points,started,state)
 SELECT ?,?,?,?,?,'pending' WHERE ${scopeLive}
 ${variantOnly ? "AND NOT EXISTS(SELECT 1 FROM cj_auth WHERE state='pending' OR started>? OR finished>?)" : ""}
 AND ?+(SELECT coalesce(sum(points),0) FROM supplier_reads WHERE day=?)<=?
 AND NOT EXISTS(SELECT 1 FROM supplier_reads WHERE started>? OR (scope=? AND ((state='pending' AND started>?) OR (state='complete' AND started>?))))`,
    id,
    scope(k),
    day,
    points[k],
    now,
    ...(variantOnly ? [now - 1100, now - 1100] : []),
    points[k],
    day,
    policy.daily,
    now - 1100,
    scope(k),
    now - 20000,
    now - 900000,
  ).run();
  if (!claim.meta.changes)
    throw new CJError("Pausa, intervalo, repetição ou teto diário CJ");
  try {
    if (!(await stmt("SELECT 1 WHERE " + scopeLive).first()))
      throw new CJError("Pausa ativa");
    const response = await send(root + path, {
      method: k === "freight" ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "CJ-Access-Token": e.CJ_ACCESS_TOKEN!,
        "Content-Type": "application/json",
      },
      body:
        k === "freight"
          ? JSON.stringify({
              startCountryCode: "CN",
              endCountryCode: "BR",
              products: [{ vid, quantity: 1 }],
            })
          : undefined,
    });
    const payload = await cjJSON(response, 131072);
    if (variantOnly && (!Array.isArray(payload) || payload.length !== 1))
      return invalid();
    const data = {
      source: "CJ API 2.0",
      reference: "C4",
      kind: k,
      observed: now,
      unit: "centavos USD",
      status: "Referência sem cotação ou aprovação",
      ...normalize(k, payload, vid),
    };
    const saved = await stmt(
      "UPDATE supplier_reads SET state='complete',summary=? WHERE id=? AND state='pending' AND " +
        scopeLive,
      JSON.stringify(variantOnly ? publicCJ(data) : data),
      id,
    ).run();
    if (!saved.meta.changes) throw new CJError("Pausa ativa");
    return { cached: false, ...publicCJ(data) };
  } catch (err) {
    await stmt("UPDATE supplier_reads SET state='failed' WHERE id=?", id).run();
    throw err instanceof CJError
      ? err
      : new CJError("Falha ou tempo esgotado CJ");
  }
}

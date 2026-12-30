import { matchDrafts } from "./variant-stock.ts";
// Only the two official GETs below. No inherited order, wallet, quote or sandbox transport.
import { catalog, guboBody } from "./gubo.ts";
import { condition, type PilotEnv } from "../agents/tavily.ts";
import { repo } from "../db.ts";
import { exact } from "../agents/contracts.ts";
import { check, uuid } from "../sources/readers.ts";
import type { Row } from "../core.ts";
export type CatalogEnv = PilotEnv & {
  PROD_SNAPSHOT_DOMAIN?: string;
  PROD_GUBO_FREIGHT_ENABLED?: string;
  PROD_GUBO_FREIGHT_KEY?: string;
  PROD_GUBO_FREIGHT_CONFIRMED?: string;
  PROD_PRIMARY_READ_ENABLED?: string;
  PROD_GUBO_CATALOG_ENABLED?: string;
  PROD_GUBO_CATALOG_KEY?: string;
  PROD_GUBO_READ_CONFIRMED?: string;
};
export const slot = "production/gubo/catalog-v1";
const root = "https://api.gubo.com.br/v1";
export const active = (e: CatalogEnv) =>
  e.AGENT_ENV === "production" &&
  e.PROD_ACCESS_AUTH_ENABLED === "true" &&
  Number(e.MAX_LEVEL) === 2 &&
  e.PROD_GUBO_CATALOG_ENABLED === "true" &&
  e.PROD_GUBO_READ_CONFIRMED === "LIVE_CATALOG_ONLY_ZERO_COST" &&
  /^gubo_live_[A-Za-z0-9_-]{16,256}$/.test(e.PROD_GUBO_CATALOG_KEY ?? "");
const reject = () =>
  Response.json(
    { error: "Leitura oficial retida. Sem repetição automática." },
    { status: 409 },
  );
export function verifyConnection(
  c: Row,
  token: string,
  scope: "catalogo:ler" | "fretes:cotar",
) {
  const k = c.chave;
  check(
    c.objeto === "conexao" &&
      c.modo === "producao" &&
      c.situacao === "ativa" &&
      c.pagamento === "aguardar" &&
      Array.isArray(k?.escopos) &&
      k.escopos.length === 1 &&
      k.escopos[0] === scope &&
      typeof k.prefixo === "string" &&
      /^gubo_live_[A-Za-z0-9_-]+$/.test(k.prefixo) &&
      token.startsWith(k.prefixo) &&
      (k.expira_em === null ||
        (typeof k.expira_em === "string" &&
          Date.parse(k.expira_em) > Date.now() + 30000)),
  );
}
export function page(v: Row) {
  const rows = catalog(v);
  const skus = new Map<string, string>();
  for (const row of rows)
    for (const id of [row.boundSku, row.standardSku]) {
      const key = id.toUpperCase();
      check(!skus.has(key) || skus.get(key) === row.standardSku);
      skus.set(key, row.standardSku);
    }
  return rows;
}
// Retained for offline regression of v1. No longer routed by the release worker.
export async function officialCatalog(
  e: CatalogEnv,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  const { stmt } = repo(e);
  if (
    !owner ||
    !active(e) ||
    !exact(b, ["op", "id", "confirmation"]) ||
    b.op !== "officialCatalog" ||
    typeof b.id !== "string" ||
    !uuid.test(b.id) ||
    b.confirmation !== "ONE_LIVE_CATALOG_READ"
  )
    return reject();
  const started = Date.now(),
    guardSQL = condition(e),
    token = e.PROD_GUBO_CATALOG_KEY!;
  const start = JSON.stringify({ at: started, phase: "RESERVADO", id: b.id });
  const signal = AbortSignal.timeout(12000);
  const guard = async () => {
    check(
      active(e) &&
        !signal.aborted &&
        Date.now() - started < 12000 &&
        (await stmt(
          "SELECT 1 FROM records WHERE name=? AND value=? AND " + guardSQL,
          slot,
          start,
        ).first()),
    );
  };
  async function read(path: "/conexao" | "/catalogo/variantes?limite=10") {
    await guard();
    const url = root + path;
    const r = await send(url, {
      method: "GET",
      signal,
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    });
    check(
      r.status === 200 &&
        !r.headers.has("Location") &&
        (!r.url || r.url === url),
    );
    const v = await guboBody(r, "producao");
    check(!v.erro);
    await guard();
    return v;
  }
  try {
    const reservation = await stmt(
      "INSERT OR IGNORE INTO records(name,value) SELECT ?,? WHERE " + guardSQL,
      slot,
      start,
    ).run();
    if (reservation.meta.changes !== 1) return reject();
    verifyConnection(await read("/conexao"), token, "catalogo:ler");
    const v = await read("/catalogo/variantes?limite=10");
    const rows = page(v);
    const value = JSON.stringify({
      at: started,
      phase: "LIDO",
      more: v.tem_mais,
      direct:
        rows.length > 0 &&
        !v.tem_mais &&
        rows.every((x: Row) => x.standardSku === x.boundSku),
      variants: rows.map((x: Row) => ({
        sku: x.standardSku,
        available: x.available,
        cents: x.referenceCents,
      })),
    });
    await guard();
    const saved = await stmt(
      "UPDATE records SET value=? WHERE name=? AND value=? AND " + guardSQL,
      value,
      slot,
      start,
    ).run();
    if (saved.meta.changes === 1) return Response.json({ ok: true });
  } catch {
    // No provider exception or content leaves this boundary.
  }
  await stmt(
    "UPDATE records SET value=? WHERE name=? AND value=?",
    JSON.stringify({ at: started, phase: "INCERTO" }),
    slot,
    start,
  ).run();
  return reject();
}
export async function officialCatalogStatus(e: CatalogEnv) {
  const { get, stmt } = repo(e),
    v = await get(slot);
  if (v === null)
    return {
      phase: active(e) ? "AGUARDANDO" : "DESLIGADO",
      enabled:
        active(e) && !!(await stmt("SELECT 1 WHERE " + condition(e)).first()),
    };
  if (v.phase !== "LIDO" || !Number.isSafeInteger(v.at) || Date.now() < v.at)
    return { phase: "RESERVADO OU INCERTO" };
  const until = v.at + 300000;
  if (Date.now() >= until) return { phase: "EXPIRADO", at: v.at };
  check(
    Array.isArray(v.variants) &&
      v.variants.length <= 10 &&
      typeof v.more === "boolean",
  );
  // No inferred aliases, partial pages or outbound Shopify requests.
  const mapping =
    e.AGENT_ENV === "production" &&
    e.PROD_ACCESS_AUTH_ENABLED === "true" &&
    e.PROD_SNAPSHOT_DOMAIN &&
    /^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/.test(e.PROD_SNAPSHOT_DOMAIN) &&
    v.direct === true &&
    !v.more &&
    v.variants.every((x: Row) => typeof x.sku === "string")
      ? await matchDrafts(
          { DB: e.DB, SHOP_DOMAIN: e.PROD_SNAPSHOT_DOMAIN },
          v.variants.map((x: Row) => ({ standardSku: x.sku, boundSku: x.sku })),
        )
      : [];
  return {
    phase: "LIDO",
    at: v.at,
    until: Math.min(
      until,
      ...mapping.map((m) => ("until" in m ? Number(m.until) : until)),
    ),
    more: v.more,
    variants: v.variants.map((x: Row, i: number) => {
      check(
        typeof x.sku === "string" &&
          /^[A-Za-z0-9_Ú-]{1,64}$/.test(x.sku) &&
          !/\d{7}|gubo_|sk-|ghp_/i.test(x.sku) &&
          typeof x.available === "boolean" &&
          (x.cents === null || (Number.isSafeInteger(x.cents) && x.cents > 0)),
      );
      return {
        sku: x.sku,
        available: x.available,
        cents: x.cents,
        mapping: mapping[i] ?? null,
        stock: null,
        margin: null,
        approved: false,
      };
    }),
  };
}

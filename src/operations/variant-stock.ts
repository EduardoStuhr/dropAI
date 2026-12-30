// Compare a single Gubo page to the already promoted Shopify snapshot.
// Never look up an address, call Shopify, expose the merchant alias or write stock.
import { repo } from "../db.ts";
import type { Row } from "../core.ts";
import { shopStatus } from "../shop-store.ts";

import {
  fingerprint,
  fold,
  receipt,
  store as fixedStore,
  ttl,
} from "./shop-snapshot.ts";
type Env = {
  DB: D1Database;
  SHOP_DOMAIN?: string;
  requireShopReceipt?: boolean;
};
const empty = (reason: string) => ({ reason, quantity: null, at: null });
export async function matchDrafts(e: Env, entries: Row[], now = Date.now()) {
  const unavailable = () =>
    entries.map(() => empty("Sem retrato Shopify completo e vigente"));
  if (!e.SHOP_DOMAIN) return unavailable();
  const store = e.SHOP_DOMAIN;
  const { stmt } = repo(e);
  const s: Row | null = await shopStatus({ DB: e.DB, SHOP_DOMAIN: store });
  if (
    !s?.run ||
    s.last?.run !== s.run ||
    s.origin !== "sincronizado" ||
    s.last.state !== "complete" ||
    !s.policy?.locations ||
    s.policy.extra?.length ||
    !s.totals ||
    s.totals.variants > 2000 ||
    !Number.isSafeInteger(s.last.started) ||
    s.last.started + ttl <= now ||
    s.at > now
  )
    return unavailable();
  const rows = (
    await stmt(
      `SELECT v.id, json_extract(v.body,'$.sku') sku, json_extract(v.body,'$.item') item,
 json_extract(p.body,'$.status') status,json_type(v.body,'$.tracked') tracked,
 json_extract(v.body,'$.inventoryPolicy') policy,
 CASE WHEN json_type(v.body,'$.inventoryQuantity')='integer' THEN json_extract(v.body,'$.inventoryQuantity') END units
 FROM shop_rows v JOIN shop_rows p ON p.store=v.store AND p.run=v.run
 AND p.kind='products' AND p.id=json_extract(v.body,'$.product')
 WHERE v.store=? AND v.run=? AND v.kind='variants' LIMIT 2001`,
      store,
      s.run,
    ).all<Row>()
  ).results;
  const proof = e.requireShopReceipt
    ? await repo(e).get(receipt + s.run)
    : null;

  if (
    e.requireShopReceipt &&
    (store !== fixedStore ||
      proof?.confirmation !== "ONE_OFFICIAL_STOCK_SNAPSHOT" ||
      proof.at !== s.last.started ||
      proof.finished !== s.at ||
      !proof.codes ||
      Object.keys(s.totals).some((k) => proof.totals?.[k] !== s.totals[k]))
  )
    return unavailable();
  const active = await stmt(
    `SELECT 1 FROM shop_active a WHERE a.store=? AND a.run=?
 AND a.run=(SELECT run FROM shop_runs WHERE store=a.store ORDER BY rowid DESC LIMIT 1)
 AND NOT EXISTS(SELECT 1 FROM events WHERE synced=0 AND id GLOB ? AND topic IN
 ('products/create','products/update','products/delete','inventory_levels/update'))`,
    store,
    s.run,
    store + "|*",
  ).first();
  if (!active || rows.length !== s.totals.variants) return unavailable();
  return Promise.all(
    entries.map(async (v) => {
      const keys = [fold(v.standardSku), fold(v.boundSku)];
      const digests = proof
        ? await Promise.all(keys.map((k) => fingerprint(s.run, k)))
        : [];
      const hits = rows.filter((r) =>
        proof
          ? digests.includes(proof.codes[r.id]?.folded)
          : typeof r.sku === "string" && keys.includes(fold(r.sku)),
      );

      if (!hits.length) return empty("SKU sem correspondência no retrato");
      if (hits.length !== 1) return empty("Vínculo ambíguo");
      const r = hits[0];
      if (
        proof &&
        proof.codes[r.id]?.exact !== (await fingerprint(s.run, v.boundSku))
      )
        return empty("SKU divergente do código vinculado");
      if (
        (!proof && r.sku !== v.boundSku) ||
        r.status !== "DRAFT" ||
        r.tracked !== "true" ||
        r.policy !== "DENY" ||
        !/^gid:\/\/shopify\/ProductVariant\/[1-9]\d{0,19}$/.test(r.id) ||
        !/^gid:\/\/shopify\/InventoryItem\/[1-9]\d{0,19}$/.test(r.item) ||
        rows.filter((x) => x.item === r.item).length !== 1 ||
        !Number.isSafeInteger(r.units) ||
        r.units < 0
      )
        return empty("Identidade ou proteção de estoque pendente");
      return {
        reason: "SKU exato no rascunho · conferência técnica",
        quantity: r.units,
        ...(proof ? { variant: r.id.split("/").pop() } : {}),
        at: s.at,
        until: s.last.started + ttl,
      };
    }),
  );
}

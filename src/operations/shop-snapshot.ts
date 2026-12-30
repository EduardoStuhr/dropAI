import { repo } from "../db.ts";
// Official projection. Neither titles nor location names, addresses or SKU text enter storage.
import { check } from "../sources/readers.ts";
import type { Row } from "../core.ts";

export const store = "ap0ph9-tw.myshopify.com";
export const receipt = "production/shopify/read-v1/";
export const ttl = 15 * 60000;
const scopesField = "currentAppInstallation { accessScopes { handle } }";
export const grantsQuery = "query Permissions { " + scopesField + " }";
// No variables, IDs, search filters or cursors from the browser.
export const stockQuery = `query StockSnapshot {
  ${scopesField}
  locations(first:5, includeInactive:true, includeLegacy:true) {
    pageInfo { hasNextPage }
    nodes { id isActive }
  }
  productVariants(first:20) {
    pageInfo { hasNextPage }
    nodes { id sku inventoryPolicy inventoryQuantity product { id status }
      inventoryItem { id tracked inventoryLevels(first:5) {
        pageInfo { hasNextPage }
        nodes { id updatedAt location { id }
          quantities(names:["available","committed"]) { name quantity }
        }
      } }
    }
  }
}`;
export async function fingerprint(run: string, value: string) {
  const data = new TextEncoder().encode(run + "\0" + value);
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
export const fold = (s: string) => s.trim().normalize("NFC").toUpperCase();
function page(connection: Row, max: number): Row[] {
  check(
    connection?.pageInfo?.hasNextPage === false &&
      Array.isArray(connection.nodes) &&
      connection.nodes.length <= max,
  );
  return connection.nodes;
}
function gid(id: unknown, kind: string): string {
  check(
    typeof id === "string" &&
      new RegExp("^gid://shopify/" + kind + "/[1-9][0-9]{0,19}$").test(id),
  );
  return id;
}
const units = (x: unknown) =>
  Number.isSafeInteger(x) && Math.abs(Number(x)) <= 2147483647;
export async function project(d: Row, run: string) {
  const locations = new Map<string, Row>(),
    products = new Map<string, Row>();
  const variants: Row[] = [],
    levels: Row[] = [],
    codes: Record<string, Row> = {};
  const ids = new Set<string>(),
    items = new Set<string>();
  for (const l of page(d.locations, 5)) {
    const id = gid(l.id, "Location");
    check(!locations.has(id) && typeof l.isActive === "boolean");
    locations.set(id, { id, isActive: l.isActive });
  }
  for (const v of page(d.productVariants, 20)) {
    const id = gid(v.id, "ProductVariant"),
      p = v.product,
      product = gid(p.id, "Product"),
      i = v.inventoryItem,
      item = gid(i.id, "InventoryItem");
    check(
      !ids.has(id) &&
        !items.has(item) &&
        typeof i.tracked === "boolean" &&
        ["ACTIVE", "DRAFT", "ARCHIVED", "UNLISTED"].includes(p.status) &&
        (!products.has(product) ||
          products.get(product)?.status === p.status) &&
        ["DENY", "CONTINUE"].includes(v.inventoryPolicy) &&
        (v.inventoryQuantity === null || units(v.inventoryQuantity)) &&
        (v.sku === null ||
          (typeof v.sku === "string" &&
            v.sku.length <= 256 &&
            !/[\x00-\x1f\x7f]/.test(v.sku))),
    );
    ids.add(id);
    items.add(item);
    products.set(product, { id: product, status: p.status });
    if (v.sku?.trim())
      codes[id] = {
        exact: await fingerprint(run, v.sku),
        folded: await fingerprint(run, fold(v.sku)),
      };
    variants.push({
      id,
      sku: null,
      product,
      item,
      tracked: i.tracked,
      inventoryPolicy: v.inventoryPolicy,
      inventoryQuantity: i.tracked ? v.inventoryQuantity : null,
    });
    const seen = new Set<string>();
    for (const l of page(i.inventoryLevels, 5)) {
      const location = gid(l.location.id, "Location");
      const level = l.id;
      check(
        locations.has(location) &&
          !seen.has(location) &&
          typeof level === "string" &&
          /^gid:\/\/shopify\/InventoryLevel\/[1-9]\d{0,19}(?:\?inventory_item_id=[1-9]\d{0,19})?$/.test(
            level,
          ) &&
          (!level.includes("?") ||
            level.split("=")[1] === item.split("/").pop()) &&
          !levels.some((x) => x.id === level) &&
          typeof l.updatedAt === "string" &&
          /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
            l.updatedAt,
          ) &&
          Date.parse(l.updatedAt) <= Date.now() &&
          Array.isArray(l.quantities) &&
          l.quantities.length === 2,
      );
      seen.add(location);
      const value = (name: string) => {
        const q = l.quantities.find((x: Row) => x.name === name);
        check(q && units(q.quantity));
        return i.tracked ? q.quantity : null;
      };
      levels.push({
        id: level,
        location,
        item,
        variant: id,
        tracked: i.tracked,
        updatedAt: l.updatedAt,
        available: value("available"),
        committed: value("committed"),
      });
    }
  }
  const rows = [...products.values()]
    .map((body) => ({ kind: "products", body }))
    .concat(
      variants.map((body) => ({ kind: "variants", body })),
      [...locations.values()].map((body) => ({ kind: "locations", body })),
      levels.map((body) => ({ kind: "levels", body })),
    );
  return {
    rows,
    codes,
    totals: {
      products: products.size,
      variants: variants.length,
      locations: locations.size,
      levels: levels.length,
    },
  };
}
export async function byLocation(
  e: { DB: D1Database },
  run: string,
  expected: number,
) {
  const { stmt } = repo(e);
  const rows = (
    await stmt(
      `SELECT l.id, json_extract(l.body,'$.isActive') active,
    json_extract(q.body,'$.variant') variant, json_extract(q.body,'$.item') item,
    json_extract(q.body,'$.available') available,json_extract(q.body,'$.committed') committed,
    json_extract(q.body,'$.updatedAt') updatedAt
    FROM shop_rows l LEFT JOIN shop_rows q ON q.store=l.store AND q.run=l.run
      AND q.kind='levels' AND json_extract(q.body,'$.location')=l.id
    WHERE l.store=? AND l.run=? AND l.kind='locations' ORDER BY l.id LIMIT 101`,
      store,
      run,
    ).all<Row>()
  ).results;
  const places = new Set<string>();
  for (const x of rows) {
    if (
      typeof x.id !== "string" ||
      !/^gid:\/\/shopify\/Location\/[1-9]\d{0,19}$/.test(x.id) ||
      ![0, 1].includes(x.active)
    )
      return null;
    places.add(x.id);
  }
  if (places.size !== expected || places.size > 5 || rows.length > 100)
    return null;
  return (variant: Row) =>
    Array.from(places, (id) => {
      const hit = rows.find(
        (x) =>
          x.id === id && x.item === variant.item && x.variant === variant.id,
      );
      const at = Date.parse(hit?.updatedAt);
      const known =
        hit &&
        Number.isSafeInteger(at) &&
        at <= Date.now() &&
        Number.isSafeInteger(hit.available) &&
        Number.isSafeInteger(hit.committed);
      return {
        location: id.split("/").pop(),
        active: !!rows.find((x) => x.id === id)?.active,
        available: known ? hit.available : null,
        committed: known ? hit.committed : null,
        updatedAt: known ? at : null,
      };
    });
}

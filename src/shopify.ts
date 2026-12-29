import type { Row } from "./core.ts";
export interface Shop {
  requireVersion?: boolean;
  SHOP_DOMAIN?: string;
  SHOP_CLIENT_ID?: string;
  SHOP_SECRET?: string;
  SHOP_TOKEN?: string;
  SHOP_TOKEN_EXPIRES_AT?: string;
  SHOP_READ_ENABLED?: string;
}
export const VERSION = "2026-10";
export const scopes = ["read_products", "read_inventory", "read_locations"];
export const kinds = ["products", "variants", "locations", "levels"] as const;
export type Kind = (typeof kinds)[number];
export const PAGE = 50;
export class ReadError extends Error {
  terminal: boolean;
  wait: number;
  constructor(message: string, terminal = false, wait = 0) {
    super(message);
    this.terminal = terminal;
    this.wait = wait;
  }
}
export function ready(e: Shop) {
  return !!(
    e.SHOP_READ_ENABLED === "true" &&
    e.SHOP_DOMAIN &&
    /^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/.test(e.SHOP_DOMAIN) &&
    (e.SHOP_TOKEN
      ? Date.parse(e.SHOP_TOKEN_EXPIRES_AT || "") > Date.now() + 60000
      : e.SHOP_CLIENT_ID && e.SHOP_SECRET)
  );
}
export function access(handles: string[]) {
  const granted = [...new Set(handles)].sort();
  const missing = scopes.filter((k) => !granted.includes(k)),
    extra = granted.filter((k) => !scopes.includes(k));
  return {
    granted,
    missing,
    extra,
    allowed:
      extra.length === 0 &&
      granted.length === handles.length &&
      scopes.slice(0, 2).every((k) => granted.includes(k)),
    locations: granted.includes("read_locations"),
  };
}
const info = "pageInfo{hasNextPage endCursor}";
const queries = {
  products:
    "query Catalog($after:String){products(first:50,after:$after){nodes{id title description status productType vendor tags updatedAt featuredMedia{preview{image{url}}}} " +
    info +
    "}}",
  variants:
    "query Variants($after:String){productVariants(first:50,after:$after){nodes{id title sku price compareAtPrice updatedAt inventoryQuantity inventoryPolicy product{id} inventoryItem{id tracked}} " +
    info +
    "}}",
  locations:
    "query Places($after:String){locations(first:50,after:$after,includeInactive:true,includeLegacy:true){nodes{id name isActive} " +
    info +
    "}}",
  levels:
    'query Levels($after:String,$place:ID!){location(id:$place){id inventoryLevels(first:50,after:$after){nodes{id updatedAt item{id tracked} quantities(names:["available","committed"]){name quantity}} ' +
    info +
    "}}}",
};
function requireField(condition: unknown): asserts condition {
  if (!condition) throw new ReadError("GraphQL incompleto ou inválido", true);
}
const str = (x: unknown) => typeof x === "string";
const gid = (x: unknown) =>
  typeof x === "string" && x.length > 0 && x.length < 300;
const money = (x: unknown) => typeof x === "string" && /^\d+(\.\d+)?$/.test(x);
function project(kind: Kind, n: Row, place?: Row): Row {
  requireField(gid(n?.id));
  const { id, updatedAt } = n;
  if (kind === "locations") {
    requireField(str(n.name) && typeof n.isActive === "boolean");
    return { id, name: n.name, isActive: n.isActive };
  }
  requireField(str(updatedAt) && Number.isFinite(Date.parse(updatedAt)));
  if (kind === "products") {
    const {
      title,
      description,
      status,
      productType,
      vendor,
      tags,
      featuredMedia,
    } = n;
    requireField(
      [title, description, status, productType, vendor].every(str) &&
        Array.isArray(tags) &&
        tags.every(str) &&
        featuredMedia !== undefined,
    );
    if (featuredMedia !== null) {
      requireField(featuredMedia?.preview !== undefined);
      if (featuredMedia.preview !== null) {
        requireField(featuredMedia.preview?.image !== undefined);
        if (featuredMedia.preview.image !== null)
          requireField(str(featuredMedia.preview.image?.url));
      }
    }
    const image = featuredMedia?.preview?.image?.url ?? null;
    if (image !== null)
      requireField(
        str(image) &&
          URL.canParse(image) &&
          new URL(image).protocol === "https:" &&
          !new URL(image).username &&
          !new URL(image).password,
      );
    return {
      id,
      title,
      description,
      status,
      productType,
      vendor,
      tags,
      image,
      updatedAt,
    };
  }
  if (kind === "variants") {
    const {
      title,
      sku,
      price,
      compareAtPrice,
      inventoryQuantity,
      inventoryPolicy,
      inventoryItem,
      product,
    } = n;
    requireField(
      str(title) &&
        (sku === null || str(sku)) &&
        money(price) &&
        (compareAtPrice === null || money(compareAtPrice)) &&
        gid(inventoryItem?.id) &&
        typeof inventoryItem.tracked === "boolean" &&
        gid(product?.id) &&
        (inventoryQuantity === null ||
          Number.isSafeInteger(inventoryQuantity)) &&
        (inventoryPolicy === "DENY" || inventoryPolicy === "CONTINUE"),
    );
    return {
      id,
      title,
      sku,
      price,
      compareAtPrice,
      updatedAt,
      product: product.id,
      item: inventoryItem.id,
      tracked: inventoryItem.tracked,
      inventoryQuantity: inventoryItem.tracked ? inventoryQuantity : null,
      inventoryPolicy,
    };
  }
  const q = n.quantities;
  requireField(
    place &&
      gid(place.id) &&
      gid(n.item?.id) &&
      typeof n.item.tracked === "boolean" &&
      Array.isArray(q) &&
      q.every(
        (x) =>
          Number.isInteger(x?.quantity) &&
          ["available", "committed"].includes(x.name),
      ) &&
      new Set(q.map((x) => x.name)).size === q.length,
  );
  const available = q.find((x) => x.name === "available")?.quantity,
    committed = q.find((x) => x.name === "committed")?.quantity;
  requireField(Number.isInteger(available));
  return {
    id,
    updatedAt,
    item: n.item.id,
    location: place.id,
    available: n.item.tracked ? available : null,
    committed: n.item.tracked ? (committed ?? null) : null,
    tracked: n.item.tracked,
  };
}
function throttle(value: unknown) {
  const seconds = Number(value);
  return new ReadError(
    "Shopify • limite de consultas",
    false,
    1000 *
      (Number.isFinite(seconds) && seconds > 0
        ? Math.ceil(Math.min(seconds, 86400))
        : 60),
  );
}
export async function openReader(
  e: Shop,
  before: () => Promise<unknown> = async () => {},
  send: typeof fetch = fetch,
) {
  if (!ready(e)) throw new ReadError("Shopify indisponível");
  const host = "https://" + e.SHOP_DOMAIN;
  // One grant per manually requested batch. Never persist the response or retry a rejected token.
  let token = e.SHOP_TOKEN,
    expires = Date.parse(e.SHOP_TOKEN_EXPIRES_AT || "");
  let cost = 0,
    calls = 0,
    remaining = Infinity;
  async function request(query?: string, variables: Row = {}) {
    if (
      query &&
      (++calls > 2 || remaining < 250 || Date.now() + 10000 >= expires)
    )
      throw new ReadError("Shopify • lote ou validade esgotada", false, 60000);
    await before();
    let data: any, res: Response;
    try {
      res = await send(
        host +
          (query
            ? "/admin/api/" + VERSION + "/graphql.json"
            : "/admin/oauth/access_token"),
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: query
            ? {
                "Content-Type": "application/json",
                "X-Shopify-Access-Token": token!,
              }
            : { "Content-Type": "application/x-www-form-urlencoded" },
          body: query
            ? JSON.stringify({ query, variables })
            : new URLSearchParams({
                grant_type: "client_credentials",
                client_id: e.SHOP_CLIENT_ID!,
                client_secret: e.SHOP_SECRET!,
              }).toString(),
        },
      );
      if (res.status === 429) throw throttle(res.headers.get("retry-after"));
      if (!res.ok)
        throw new ReadError(
          "Shopify HTTP " + res.status,
          res.status === 403 || res.status === 400,
        );
      if (
        query &&
        (e.requireVersion || res.headers.has("x-shopify-api-version")) &&
        res.headers.get("x-shopify-api-version") !== VERSION
      )
        throw new ReadError("Shopify • versão divergente", true);
      data = await res.json();
    } catch (err) {
      if (err instanceof ReadError) throw err;
      throw new ReadError(
        "Shopify indisponível ou resposta inválida",
        false,
        15000,
      );
    }
    requireField(data && typeof data === "object" && !Array.isArray(data));
    if (!query) return data;
    if (
      Array.isArray(data.errors) &&
      data.errors.some((x: Row) => x?.extensions?.code === "THROTTLED")
    )
      throw throttle(60);
    if (data.errors && (!Array.isArray(data.errors) || data.errors.length))
      throw new ReadError("GraphQL incompleto", true);
    const stats = data.extensions?.cost;
    if (stats) {
      requireField(
        Number.isFinite(stats.actualQueryCost) && stats.actualQueryCost >= 0,
      );
      cost += stats.actualQueryCost;
      if (stats.throttleStatus) {
        remaining = stats.throttleStatus.currentlyAvailable;
        requireField(Number.isFinite(remaining) && remaining >= 0);
      }
      if (cost > 500)
        throw new ReadError("Shopify • limite de custo do lote", true);
    }
    requireField(data.data);
    return data.data;
  }
  if (!token) {
    const grant = await request();
    if (
      typeof grant.access_token !== "string" ||
      !grant.access_token.trim() ||
      !Number.isFinite(grant.expires_in) ||
      grant.expires_in <= 60
    )
      throw new ReadError("Sem autorização Shopify");
    token = grant.access_token;
    expires = Date.now() + grant.expires_in * 1000;
  }
  const list = (
    await request("query Scopes{currentAppInstallation{accessScopes{handle}}}")
  ).currentAppInstallation?.accessScopes;
  requireField(
    Array.isArray(list) &&
      list.every(
        (x) =>
          typeof x?.handle === "string" && /^[a-z_0-9]{1,100}$/.test(x.handle),
      ),
  );
  const policy = access(list.map((x: Row) => x.handle));
  async function page(kind: Kind, after: string | null, place?: Row) {
    if (
      !policy.allowed ||
      (!policy.locations && ["locations", "levels"].includes(kind))
    )
      throw new ReadError("Revise os escopos de leitura", true);
    if (kind === "levels") requireField(gid(place?.id));
    const d = await request(
      queries[kind],
      kind === "levels" ? { after, place: place!.id } : { after },
    );
    if (kind === "levels") requireField(d.location?.id === place?.id);
    const part =
      kind === "levels"
        ? d.location.inventoryLevels
        : d[kind === "variants" ? "productVariants" : kind];
    requireField(
      Array.isArray(part?.nodes) &&
        part.nodes.length <= PAGE &&
        typeof part.pageInfo?.hasNextPage === "boolean",
    );
    const { hasNextPage, endCursor } = part.pageInfo;
    if (
      hasNextPage &&
      (!part.nodes.length ||
        typeof endCursor !== "string" ||
        !endCursor.trim() ||
        endCursor.length > 2048 ||
        endCursor === after)
    )
      throw new ReadError("Shopify • paginação inválida", true);
    const rows: Row[] = part.nodes.map((n: Row) => project(kind, n, place));
    if (new Set(rows.map((x) => x.id)).size !== rows.length)
      throw new ReadError("Shopify • paginação duplicada", true);
    return {
      rows,
      next: hasNextPage ? (endCursor as string) : null,
      cost,
      wait: remaining < 250 ? 60000 : 0,
    };
  }
  return { policy, page };
}
export async function verifyWebhook(
  raw: ArrayBuffer,
  sig: string,
  secret: string,
) {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      "HMAC",
      key,
      Uint8Array.from(atob(sig), (c) => c.charCodeAt(0)),
      raw,
    );
  } catch {
    return false;
  }
}

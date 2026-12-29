import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { VERSION, type Shop } from "../shopify.ts";
import { check, exact, uuid } from "../sources/readers.ts";

// Deliberately separate application / grant. The catalog reader never receives
// the orders credential or expands its allowlist. No receipt or order is stored.
export type OrderBindings = Shop & {
  DB: D1Database;
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
  SHOP_ORDERS_READ_ENABLED?: string;
  SHOP_ORDERS_PROTECTED_APPROVED?: string;
  SHOP_ORDERS_CLIENT_ID?: string;
  SHOP_ORDERS_SECRET?: string;
};
const fixedCredential = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9_-]{16,256}$/.test(v);
export function ordersConfigured(e: OrderBindings) {
  return !!(
    e.AGENT_ENV === "qa" &&
    e.QA_ACCESS_AUTH_ENABLED === "true" &&
    e.SHOP_ORDERS_READ_ENABLED === "true" &&
    e.SHOP_ORDERS_PROTECTED_APPROVED === "true" &&
    e.SHOP_DOMAIN &&
    /^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/.test(e.SHOP_DOMAIN) &&
    fixedCredential(e.SHOP_ORDERS_CLIENT_ID) &&
    fixedCredential(e.SHOP_ORDERS_SECRET) &&
    fixedCredential(e.SHOP_CLIENT_ID) &&
    fixedCredential(e.SHOP_SECRET) &&
    e.SHOP_ORDERS_CLIENT_ID !== e.SHOP_CLIENT_ID &&
    e.SHOP_ORDERS_SECRET !== e.SHOP_SECRET
  );
}
const exactScope = (scope: unknown) => scope === "read_orders";
const scopeQuery =
  "query OrderReadScopes{currentAppInstallation{accessScopes{handle}}}";
// Fixed one-page query. No SKU, product variant, address, customer, email,
// phone, name, notes, token, tags, transactions, gateway data or free text.
export const recentOrders = `query RecentOrderRead{orders(first:10,sortKey:UPDATED_AT,reverse:true){nodes{id createdAt updatedAt cancelledAt test displayFinancialStatus displayFulfillmentStatus currentTotalPriceSet{shopMoney{amount currencyCode}} lineItems(first:10){nodes{id currentQuantity} pageInfo{hasNextPage}}} pageInfo{hasNextPage}}}`;
const financial = [
  "AUTHORIZED",
  "EXPIRED",
  "PAID",
  "PARTIALLY_PAID",
  "PARTIALLY_REFUNDED",
  "PENDING",
  "REFUNDED",
  "VOIDED",
];
const fulfillment = [
  "FULFILLED",
  "FULFILLMENT_NOT_REQUIRED",
  "IN_PROGRESS",
  "ON_HOLD",
  "OPEN",
  "PARTIALLY_FULFILLED",
  "PENDING_FULFILLMENT",
  "REQUEST_DECLINED",
  "RESTOCKED",
  "SCHEDULED",
  "UNFULFILLED",
];
const cap = 128 * 1024;
function validTime(x: unknown, now: number): x is string {
  return (
    typeof x === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(
      x,
    ) &&
    Number.isFinite(Date.parse(x)) &&
    Date.parse(x) > 0 &&
    Date.parse(x) <= now
  );
}
function validGid(x: unknown, kind: "Order" | "LineItem"): x is string {
  return (
    typeof x === "string" &&
    new RegExp("^gid://shopify/" + kind + "/[1-9]\\d{0,19}$").test(x)
  );
}
function cents(x: Row) {
  exact(x, ["amount", "currencyCode"]);
  check(
    x.currencyCode === "BRL" &&
      typeof x.amount === "string" &&
      /^\d{1,9}(?:\.\d{1,2}0*)?$/.test(x.amount),
  );
  const [v, f = ""] = x.amount.split(".");
  const amount = Number(v) * 100 + Number(f.slice(0, 2).padEnd(2, "0"));
  check(Number.isSafeInteger(amount) && amount >= 0);
  return amount;
}
async function jsonBody(res: Response) {
  check(
    res.ok &&
      !res.redirected &&
      res.body &&
      Number(res.headers.get("content-length") || 0) <= cap &&
      /^application\/json(?:;|$)/i.test(res.headers.get("content-type") || ""),
  );
  const reader = res.body.getReader(),
    bytes = new Uint8Array(cap);
  let n = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      check(n + value.byteLength <= cap);
      bytes.set(value, n);
      n += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const data = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, n)),
  );
  check(data && typeof data === "object" && !Array.isArray(data));
  return data;
}
async function project(data: Row, at: number) {
  exact(data, ["orders"]);
  exact(data.orders, ["nodes", "pageInfo"]);
  exact(data.orders.pageInfo, ["hasNextPage"]);
  check(
    typeof data.orders.pageInfo.hasNextPage === "boolean" &&
      Array.isArray(data.orders.nodes) &&
      data.orders.nodes.length <= 10 &&
      (!data.orders.pageInfo.hasNextPage || data.orders.nodes.length === 10),
  );
  const seenOrders = new Set<string>(),
    seenLines = new Set<string>();
  // Fresh independent salt for every request. Raw order and line identifiers are
  // never returned, logged or persisted and cannot be used to route a fulfillment.
  const salt = crypto.randomUUID();
  const ref = async (kind: string, id: string) =>
    kind +
    "-" +
    Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(salt + ":" + kind + ":" + id),
        ),
      ).slice(0, 12),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
  const rows = [];
  for (const r of data.orders.nodes) {
    exact(r, [
      "id",
      "createdAt",
      "updatedAt",
      "cancelledAt",
      "test",
      "displayFinancialStatus",
      "displayFulfillmentStatus",
      "currentTotalPriceSet",
      "lineItems",
    ]);
    check(
      validGid(r.id, "Order") &&
        !seenOrders.has(r.id) &&
        validTime(r.createdAt, at) &&
        validTime(r.updatedAt, at) &&
        Date.parse(r.createdAt) <= Date.parse(r.updatedAt) &&
        (r.cancelledAt === null ||
          (validTime(r.cancelledAt, at) &&
            Date.parse(r.cancelledAt) >= Date.parse(r.createdAt) &&
            Date.parse(r.cancelledAt) <= Date.parse(r.updatedAt))) &&
        typeof r.test === "boolean" &&
        (r.displayFinancialStatus === null ||
          financial.includes(r.displayFinancialStatus)) &&
        fulfillment.includes(r.displayFulfillmentStatus),
    );
    seenOrders.add(r.id);
    exact(r.currentTotalPriceSet, ["shopMoney"]);
    exact(r.lineItems, ["nodes", "pageInfo"]);
    exact(r.lineItems.pageInfo, ["hasNextPage"]);
    check(
      typeof r.lineItems.pageInfo.hasNextPage === "boolean" &&
        Array.isArray(r.lineItems.nodes) &&
        r.lineItems.nodes.length <= 10 &&
        (!r.lineItems.pageInfo.hasNextPage || r.lineItems.nodes.length === 10),
    );
    const lines = [];
    for (const l of r.lineItems.nodes) {
      exact(l, ["id", "currentQuantity"]);
      check(
        validGid(l.id, "LineItem") &&
          !seenLines.has(l.id) &&
          Number.isSafeInteger(l.currentQuantity) &&
          l.currentQuantity >= 0 &&
          l.currentQuantity <= 1000000,
      );
      seenLines.add(l.id);
      lines.push({
        ref: await ref("line", l.id),
        currentQuantity: l.currentQuantity,
      });
    }
    rows.push({
      ref: await ref("ord", r.id),
      createdAt: new Date(r.createdAt).toISOString(),
      updatedAt: new Date(r.updatedAt).toISOString(),
      cancelled: r.cancelledAt !== null,
      test: r.test,
      // A third-party provider test can be recorded as a regular order. Even a
      // Paid status may mean manually marked paid. Neither is a settlement proof.
      classification: r.test
        ? "Teste Shopify • excluído"
        : "Indeterminado • conferir no Admin e gateway",
      paymentDisplay: r.displayFinancialStatus,
      fulfillmentDisplay: r.displayFulfillmentStatus,
      orderTotalCents: cents(r.currentTotalPriceSet.shopMoney),
      currency: "BRL",
      lines,
      moreLines: r.lineItems.pageInfo.hasNextPage,
      revenueEligible: false,
      dispatchEligible: false,
      paymentVerified: false,
      payoutVerified: false,
    });
  }
  return {
    source: "Leitura pontual Shopify 2026-10",
    readAt: at,
    rows,
    moreOrders: data.orders.pageInfo.hasNextPage,
    ordersIntegrated: false,
    revenue: null,
    dispatch: false,
    verdict: "NO-GO",
  };
}

// Externally this is callable only by the existing verified titular route.
// One grant + scope inspection + one GraphQL page. All outputs are transient.
async function readOrders(
  e: OrderBindings,
  guard: () => Promise<void>,
  send: typeof fetch,
) {
  check(ordersConfigured(e));
  const root = "https://" + e.SHOP_DOMAIN;
  let token: string | undefined,
    expires = 0,
    cost = 0,
    available = 0;
  await guard();
  const grant = await jsonBody(
    await send(root + "/admin/oauth/access_token", {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: e.SHOP_ORDERS_CLIENT_ID!,
        client_secret: e.SHOP_ORDERS_SECRET!,
      }).toString(),
    }),
  );
  await guard();
  check(
    fixedCredential(grant.access_token) &&
      Number.isSafeInteger(grant.expires_in) &&
      grant.expires_in > 60 &&
      grant.expires_in <= 86400 &&
      exactScope(grant.scope),
  );
  token = grant.access_token;
  expires = Date.now() + grant.expires_in * 1000;
  async function request(query: string) {
    await guard();
    check(token && expires > Date.now() + 10000);
    const response = await send(
      root + "/admin/api/" + VERSION + "/graphql.json",
      {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": token,
        },
        body: JSON.stringify({ query }),
      },
    );
    check(response.headers.get("x-shopify-api-version") === VERSION);
    const result = await jsonBody(response);
    await guard();
    check(
      !Object.hasOwn(result, "errors") ||
        (Array.isArray(result.errors) && result.errors.length === 0),
    );
    const stats = result.extensions?.cost;
    check(
      Number.isSafeInteger(stats?.actualQueryCost) &&
        stats.actualQueryCost >= 0 &&
        Number.isSafeInteger(stats?.requestedQueryCost) &&
        stats.requestedQueryCost >= stats.actualQueryCost &&
        stats.requestedQueryCost <= 500 &&
        Number.isFinite(stats?.throttleStatus?.currentlyAvailable) &&
        stats.throttleStatus.currentlyAvailable >= 0,
    );
    cost += stats.actualQueryCost;
    available = stats.throttleStatus.currentlyAvailable;
    check(cost <= 500);
    return result.data;
  }
  try {
    const scope = await request(scopeQuery);
    exact(scope, ["currentAppInstallation"]);
    exact(scope.currentAppInstallation, ["accessScopes"]);
    check(
      Array.isArray(scope.currentAppInstallation.accessScopes) &&
        scope.currentAppInstallation.accessScopes.length === 1,
    );
    exact(scope.currentAppInstallation.accessScopes[0], ["handle"]);
    check(
      exactScope(scope.currentAppInstallation.accessScopes[0].handle) &&
        available >= 500,
    );
    const data = await request(recentOrders);
    const sanitized = await project(data, Date.now());
    await guard();
    return sanitized;
  } finally {
    token = undefined;
  }
}
const response = (v: Row, status = 200) =>
  Response.json(v, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export async function orderRead(
  e: OrderBindings,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return response({ error: "Leitura exclusiva do titular em QA." }, 403);
  try {
    exact(b, ["op", "id", "confirmation"]);
    check(
      b.op === "readOrders" &&
        typeof b.id === "string" &&
        uuid.test(b.id) &&
        b.confirmation === "READ_ORDER_METADATA_ONCE" &&
        ordersConfigured(e),
    );
    const { get, stmt, limit } = repo(e);
    const guard = async () => {
      check(ordersConfigured(e));
      const c = await get("control");
      check(c?.paused === false && c?.scheduled === false);
    };
    await guard();
    const now = Date.now(),
      day = new Date(now).toISOString().slice(0, 10);
    // Reserve attempts before external transport. At most 3 attempts/day, a
    // 60-second lease avoids concurrent reads; no automatic retries or cron.
    const lease = await stmt(
      "INSERT INTO quota(k,n) VALUES('orders-read/lease',?) ON CONFLICT(k) DO UPDATE SET n=excluded.n WHERE n<=? RETURNING n",
      now,
      now - 60000,
    ).first();
    if (!lease)
      return response({ error: "Limite manual. Aguarde um minuto." }, 429);
    if (!(await limit("orders-read/day/" + day, 3)))
      return response({ error: "Limite de três tentativas por dia UTC." }, 429);
    if (!(await limit("orders-read/intent/" + day + "/" + b.id, 1)))
      return response(
        { error: "Nesta janela a leitura já foi solicitada." },
        409,
      );
    return response(await readOrders(e, guard, send));
  } catch {
    // No upstream body, request, error, credential, ID or order data in logs.
    return response(
      {
        error:
          "Leitura bloqueada ou indisponível. Confira a configuração e a revisão humana; sem dados parciais.",
      },
      409,
    );
  }
}

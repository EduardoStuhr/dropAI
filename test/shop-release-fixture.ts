// Synthetic contract only. Network service of the local Worker is intercepted here.
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { alias } from "./pod-fixture.ts";
export const consent = (revision = 0) => ({
  op: "shopSnapshot",
  confirmation: "ONE_OFFICIAL_STOCK_SNAPSHOT",
  revision,
  id: randomUUID(),
});
export function fixture(
  change = (stage: string, value: any): any => undefined,
) {
  const token = randomUUID(),
    calls: string[] = [],
    queries: string[] = [];
  const vars = {
    PROD_SHOP_READ_ENABLED: "true",
    PROD_SHOP_READ_CONFIRMED: "EXACT_SCOPES_ZERO_COST",
    PROD_SHOP_CLIENT_ID: randomUUID(),
    PROD_SHOP_SECRET: randomUUID(),
    PROD_TAVILY_ENABLED: "false",
    PROD_TAVILY_BATCH_ENABLED: "false",
    PROD_PRIMARY_READ_ENABLED: "false",
    PROD_GUBO_CATALOG_ENABLED: "false",
    PROD_GUBO_FREIGHT_ENABLED: "false",
  };
  const grants = ["read_products", "read_inventory", "read_locations"];
  const page = (nodes: any[]) => ({ nodes, pageInfo: { hasNextPage: false } });
  const loc = (n: number) => "gid://shopify/Location/" + n;
  const item = () => ({
    id: "gid://shopify/ProductVariant/41",
    sku: alias,
    inventoryPolicy: "DENY",
    inventoryQuantity: 0,
    product: { id: "gid://shopify/Product/14", status: "DRAFT" },
    inventoryItem: {
      id: "gid://shopify/InventoryItem/13",
      tracked: true,
      inventoryLevels: page([
        {
          id: "gid://shopify/InventoryLevel/15?inventory_item_id=13",
          updatedAt: new Date(Date.now() - 1000).toISOString(),
          location: { id: loc(25) },
          quantities: [
            { name: "available", quantity: 0 },
            { name: "committed", quantity: 2 },
          ],
        },
      ]),
    },
  });
  async function mock(r: Request) {
    const host = "https://ap0ph9-tw.myshopify.com/admin/";
    assert.equal(r.method, "POST");
    for (const header of ["cookie", "authorization", "cf-access-jwt-assertion"])
      assert.equal(r.headers.has(header), false);
    if (r.url === host + "oauth/access_token") {
      calls.push("oauth");
      const f = new URLSearchParams(await r.text());
      assert.ok(
        !r.headers.has("x-shopify-access-token") &&
          f.size === 3 &&
          f.get("grant_type") === "client_credentials" &&
          f.get("client_id") === vars.PROD_SHOP_CLIENT_ID &&
          f.get("client_secret") === vars.PROD_SHOP_SECRET,
      );
      const d = {
        access_token: token,
        scope: grants.join(","),
        expires_in: 86399,
      };
      return change("oauth", d) ?? Response.json(d);
    }
    assert.equal(r.url, host + "api/2026-10/graphql.json");
    assert.ok(r.headers.get("x-shopify-access-token") === token);
    const b: any = await r.json();
    assert.deepEqual(Object.keys(b), ["query"]);
    const q = b.query;
    queries.push(q);
    assert.match(q, /^query (Permissions|StockSnapshot) /);
    assert.doesNotMatch(
      q,
      /mutation|customer|payment|webhook|order|email|address|title|phone|\$|after:|description/i,
    );
    const read = q.includes("StockSnapshot"),
      phase = read ? "stock" : "scope";
    calls.push(phase);
    const data: any = {
      currentAppInstallation: {
        accessScopes: grants.map((handle) => ({ handle })),
      },
    };
    if (read) {
      assert.match(q, /productVariants\(first:20\)/);
      assert.match(q, /inventoryLevels\(first:5\)/);
      data.locations = page([
        { id: loc(25), isActive: true },
        { id: loc(26), isActive: false },
      ]);
      data.productVariants = page([item()]);
    }
    const d = {
      data,
      extensions: {
        cost: {
          requestedQueryCost: read ? 120 : 2,
          actualQueryCost: read ? 11 : 2,
          throttleStatus: { currentlyAvailable: 950 },
        },
      },
    };
    return (
      change(phase, d) ??
      Response.json(d, { headers: { "X-Shopify-Api-Version": "2026-10" } })
    );
  }
  const send: typeof fetch = async (url, opt) => {
    assert.equal(opt?.redirect, "error");
    assert.equal(opt?.credentials, "omit");
    assert.ok(opt?.signal);
    return mock(new Request(url, opt));
  };
  return { calls, vars, token, send, mock, queries };
}

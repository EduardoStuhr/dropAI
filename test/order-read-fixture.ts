// Synthetic offline contract fixture, not Shopify records, credentials or transactions.
import { randomUUID } from "node:crypto";
import { recentOrders } from "../src/operations/orders-read.ts";
export const credentials = () => ({
  SHOP_DOMAIN: "isolated.myshopify.com",
  SHOP_CLIENT_ID: randomUUID(),
  SHOP_SECRET: randomUUID(),
  SHOP_ORDERS_CLIENT_ID: randomUUID(),
  SHOP_ORDERS_SECRET: randomUUID(),
});
export const gates = {
  AGENT_ENV: "qa",
  QA_ACCESS_AUTH_ENABLED: "true",
  SHOP_ORDERS_READ_ENABLED: "true",
  SHOP_ORDERS_PROTECTED_APPROVED: "true",
};
export const command = () => ({
  op: "readOrders",
  id: randomUUID(),
  confirmation: "READ_ORDER_METADATA_ONCE",
});
export const fixture = () => ({
  orders: {
    nodes: [true, false].map((test, i) => ({
      id: "gid://shopify/Order/" + (900000 + i),
      createdAt: new Date(Date.now() - 120000).toISOString(),
      updatedAt: new Date(Date.now() - 60000).toISOString(),
      cancelledAt: null,
      test,
      displayFinancialStatus: "PAID",
      displayFulfillmentStatus: "UNFULFILLED",
      currentTotalPriceSet: {
        shopMoney: { amount: "123.45", currencyCode: "BRL" },
      },
      lineItems: {
        nodes: [
          { id: "gid://shopify/LineItem/" + (800000 + i), currentQuantity: 2 },
        ],
        pageInfo: { hasNextPage: false },
      },
    })),
    pageInfo: { hasNextPage: false },
  },
});
export const graphql = (data: any, extra: any = {}, version = "2026-10") =>
  Response.json(
    {
      data,
      extensions: {
        cost: {
          actualQueryCost: 5,
          requestedQueryCost: 20,
          throttleStatus: { currentlyAvailable: 900 },
        },
      },
      ...extra,
    },
    { headers: { "x-shopify-api-version": version } },
  );
export function transport(e: any, options: any = {}) {
  const calls: string[] = [],
    token = randomUUID();
  const send: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    const root = "https://" + e.SHOP_DOMAIN;
    if (req.url === root + "/admin/oauth/access_token") {
      calls.push("grant");
      const form = new URLSearchParams(await req.text());
      if (
        form.get("client_id") !== e.SHOP_ORDERS_CLIENT_ID ||
        form.get("client_secret") !== e.SHOP_ORDERS_SECRET ||
        form.get("grant_type") !== "client_credentials"
      )
        throw Error("wrong app");
      await options.afterGrant?.();
      return Response.json({
        access_token: token,
        expires_in: 86400,
        scope: options.grantScope ?? "read_orders",
      });
    }
    if (
      req.url !== root + "/admin/api/2026-10/graphql.json" ||
      req.headers.get("x-shopify-access-token") !== token ||
      req.method !== "POST"
    )
      throw Error("unexpected request");
    const { query } = (await req.json()) as any;
    if (
      query ===
      "query OrderReadScopes{currentAppInstallation{accessScopes{handle}}}"
    ) {
      calls.push("scope");
      return graphql({
        currentAppInstallation: {
          accessScopes: (options.scopes ?? ["read_orders"]).map(
            (handle: string) => ({ handle }),
          ),
        },
      });
    }
    if (query !== recentOrders) throw Error("unexpected query");
    calls.push("orders");
    const data = fixture();
    options.modify?.(data);
    return graphql(data, options.extra, options.version);
  };
  return { send, calls, token };
}

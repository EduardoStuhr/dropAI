// Separate release entry. No scheduled handler. Legacy, sandbox and model credentials are not
// passed to the common application, even if old bindings remain on the script.
import { productionPin } from "./agents/tavily.ts";
import worker from "./worker.ts";
import { productionHost } from "./access.ts";
type Env = Parameters<typeof worker.fetch>[1];
export default {
  async fetch(r: Request, e: Env) {
    if (
      new URL(r.url).origin !== "https://" + productionHost ||
      e.AGENT_ENV !== "production" ||
      e.PROD_ACCESS_AUTH_ENABLED !== "true" ||
      e.QA_ACCESS_AUTH_ENABLED !== "false" ||
      e.TAVILY_QA_ENABLED !== "false" ||
      !/^[a-f0-9]{64}$/.test(e.ADMIN_HASH || "") ||
      e.PROD_DATABASE_PIN !== productionPin ||
      Number(e.MAX_LEVEL) !== 2
    )
      return new Response(null, {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      });
    return worker.fetch(r, {
      DB: e.DB,
      ASSETS: e.ASSETS,
      ADMIN_HASH: e.ADMIN_HASH,
      AGENT_ENV: e.AGENT_ENV,
      MAX_LEVEL: e.MAX_LEVEL,
      PROD_DATABASE_PIN: e.PROD_DATABASE_PIN,
      PROD_ACCESS_AUTH_ENABLED: e.PROD_ACCESS_AUTH_ENABLED,
      PROD_ACCESS_TEAM_DOMAIN: e.PROD_ACCESS_TEAM_DOMAIN,
      PROD_ACCESS_AUD: e.PROD_ACCESS_AUD,
      PROD_ACCESS_OWNER_SUB: e.PROD_ACCESS_OWNER_SUB,
      PROD_ACCESS_OWNER_EMAIL: e.PROD_ACCESS_OWNER_EMAIL,
      PROD_TAVILY_ENABLED: e.PROD_TAVILY_ENABLED,
      PROD_TAVILY_BATCH_ENABLED:e.PROD_TAVILY_BATCH_ENABLED,
      PROD_SHOP_READ_ENABLED: e.PROD_SHOP_READ_ENABLED,
      PROD_SHOP_READ_CONFIRMED: e.PROD_SHOP_READ_CONFIRMED,
      PROD_SHOP_CLIENT_ID: e.PROD_SHOP_READ_ENABLED === "true" ? e.PROD_SHOP_CLIENT_ID : undefined,
      PROD_SHOP_SECRET: e.PROD_SHOP_READ_ENABLED === "true" ? e.PROD_SHOP_SECRET : undefined,
      PROD_PRIMARY_READ_ENABLED: e.PROD_PRIMARY_READ_ENABLED,
      PROD_TAVILY_API_KEY: e.PROD_TAVILY_API_KEY,
      PROD_TAVILY_ACCOUNT_ATTESTATION: e.PROD_TAVILY_ACCOUNT_ATTESTATION,
      PROD_TAVILY_RESEARCHER_CHECKED_AT: e.PROD_TAVILY_RESEARCHER_CHECKED_AT,
      PROD_TAVILY_KEY_CAP: e.PROD_TAVILY_KEY_CAP,
      PROD_GUBO_FREIGHT_ENABLED: e.PROD_GUBO_FREIGHT_ENABLED,
      PROD_GUBO_FREIGHT_KEY: e.PROD_GUBO_FREIGHT_KEY,
      PROD_GUBO_FREIGHT_CONFIRMED: e.PROD_GUBO_FREIGHT_CONFIRMED,
      PROD_GUBO_CATALOG_ENABLED: e.PROD_GUBO_CATALOG_ENABLED,
      PROD_GUBO_CATALOG_KEY: e.PROD_GUBO_CATALOG_KEY,
      PROD_GUBO_READ_CONFIRMED: e.PROD_GUBO_READ_CONFIRMED,
      // Leitura de pedidos com o app dedicado. Desligada enquanto a flag não for "true".
      // Não repassa nenhuma flag de escrita de fulfillment.
      SHOP_DOMAIN: e.SHOP_DOMAIN,
      PROD_FULFILLMENT_READ_ENABLED: e.PROD_FULFILLMENT_READ_ENABLED,
      SHOP_FULFILLMENT_CLIENT_ID:
        e.PROD_FULFILLMENT_READ_ENABLED === "true" ? e.SHOP_FULFILLMENT_CLIENT_ID : undefined,
      SHOP_FULFILLMENT_CLIENT_SECRET:
        e.PROD_FULFILLMENT_READ_ENABLED === "true" ? e.SHOP_FULFILLMENT_CLIENT_SECRET : undefined,
    });
  },
};

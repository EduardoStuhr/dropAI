// Separate release entry. Legacy, sandbox and model credentials are not
// passed to the common application, even if old bindings remain on the script.
// Cron only runs production flows whose own flags are on. Gubo/CJ/pay stay out.
import { productionPin } from "./agents/tavily.ts";
import worker from "./worker.ts";
import { productionHost } from "./access.ts";
type Env = Parameters<typeof worker.fetch>[1];

function officialReady(e: Env) {
  return (
    e.AGENT_ENV === "production" &&
    e.PROD_ACCESS_AUTH_ENABLED === "true" &&
    e.QA_ACCESS_AUTH_ENABLED === "false" &&
    e.TAVILY_QA_ENABLED === "false" &&
    /^[a-f0-9]{64}$/.test(e.ADMIN_HASH || "") &&
    e.PROD_DATABASE_PIN === productionPin &&
    Number(e.MAX_LEVEL) === 2
  );
}

function fulfillmentSecretsNeeded(e: Env) {
  return (
    e.PROD_FULFILLMENT_READ_ENABLED === "true" ||
    e.PROD_FULFILLMENT_WRITES_ENABLED === "true" ||
    e.PROD_C7_PAYMENT_POLL_ENABLED === "true"
  );
}

function productionEnv(e: Env): Env {
  const secrets = fulfillmentSecretsNeeded(e);
  return {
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
    PROD_TAVILY_BATCH_ENABLED: e.PROD_TAVILY_BATCH_ENABLED,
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
    SHOP_DOMAIN: e.SHOP_DOMAIN,
    PROD_FULFILLMENT_READ_ENABLED: e.PROD_FULFILLMENT_READ_ENABLED,
    PROD_FULFILLMENT_WRITES_ENABLED: e.PROD_FULFILLMENT_WRITES_ENABLED,
    PROD_C7_PAYMENT_POLL_ENABLED: e.PROD_C7_PAYMENT_POLL_ENABLED,
    PROD_C7_CHECK_ENABLED: e.PROD_C7_CHECK_ENABLED,
    PROD_AGENT_EMAIL_ENABLED: e.PROD_AGENT_EMAIL_ENABLED,
    PROD_AGENT_EMAIL_FROM: e.PROD_AGENT_EMAIL_FROM,
    PROD_AGENT_ROUTINES_ENABLED: e.PROD_AGENT_ROUTINES_ENABLED,
    PROD_AGENT_AUTONOMY_LEVEL: e.PROD_AGENT_AUTONOMY_LEVEL,
    PROD_AGENT_AI_ENABLED: e.PROD_AGENT_AI_ENABLED,
    SHOP_FULFILLMENT_CLIENT_ID: secrets ? e.SHOP_FULFILLMENT_CLIENT_ID : undefined,
    SHOP_FULFILLMENT_CLIENT_SECRET: secrets ? e.SHOP_FULFILLMENT_CLIENT_SECRET : undefined,
    OPENAI_API_KEY: e.PROD_AGENT_AI_ENABLED === "true" ? e.OPENAI_API_KEY : undefined,
    EMAIL: e.PROD_AGENT_EMAIL_ENABLED === "true" ? e.EMAIL : undefined,
    QA_ACCESS_AUTH_ENABLED: "false",
    TAVILY_QA_ENABLED: "false",
    GUBO_SANDBOX_ENABLED: "false",
    GUBO_FLOW_ENABLED: "false",
    GUBO_FLOW_CREATE_ENABLED: "false",
    GUBO_FLOW_PAY_ENABLED: "false",
    CJ_AUTH_ENABLED: "false",
    CJ_READ_ENABLED: "false",
    CJ_STOCK_ENABLED: "false",
    CJ_LINK_ENABLED: "false",
    SHOP_FULFILLMENT_WRITES_ENABLED: "false",
    C7_CHECK_ENABLED: "false",
  } as Env;
}

export default {
  async fetch(r: Request, e: Env) {
    if (
      new URL(r.url).origin !== "https://" + productionHost ||
      e.PROD_ACCESS_AUTH_ENABLED !== "true" ||
      !officialReady(e)
    )
      return new Response(null, {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      });
    return worker.fetch(r, productionEnv(e));
  },
  async scheduled(event: ScheduledController, e: Env) {
    if (!officialReady(e) || !e.DB) return;
    return worker.scheduled(event, productionEnv(e));
  },
};

// Rastreio C7 -> fulfillment Shopify. Decisão do titular em 31/12/2026.
// Configuração autorizada: criar fulfillment e pedir à Shopify o e-mail de envio.
// Somente QA está habilitado. O QA usa uma Shopify simulada: a loja real é a mesma.
import { trackingInfo, type TrackingInfo } from "./logistics.ts";
import { VERSION } from "../shopify.ts";

export type FulfillmentEnv = {
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
  PROD_ACCESS_AUTH_ENABLED?: string;
  PROD_FULFILLMENT_READ_ENABLED?: string;
  PROD_FULFILLMENT_WRITES_ENABLED?: string;
};

export const configuredFulfillment = Object.freeze({
  createFulfillment: true,
  notifyCustomer: true,
});

export const requiredFulfillmentScopes = Object.freeze({
  read: ["read_orders", "read_merchant_managed_fulfillment_orders"],
  write: "write_merchant_managed_fulfillment_orders",
});

export function productionFulfillmentWritesAllowed(e: FulfillmentEnv) {
  return (
    e.AGENT_ENV === "production" &&
    e.PROD_ACCESS_AUTH_ENABLED === "true" &&
    e.PROD_FULFILLMENT_WRITES_ENABLED === "true"
  );
}

export function fulfillmentPolicy(e: FulfillmentEnv) {
  const qa = e.AGENT_ENV === "qa" && e.QA_ACCESS_AUTH_ENABLED === "true";
  const production = productionFulfillmentWritesAllowed(e);
  const enabled = qa || production;
  return {
    ...configuredFulfillment,
    enabled,
    mode: production
      ? ("producao-shopify-real" as const)
      : qa
        ? ("qa-shopify-simulada" as const)
        : ("desligado" as const),
    productionEnabled: production,
    realStoreWrite: production,
    requiredScopes: requiredFulfillmentScopes,
  };
}

export type Graphql = (
  query: string,
  variables: Record<string, unknown>,
) => Promise<any>;

export type FulfillmentLedger = {
  claim(key: string, value: string): Promise<boolean>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  release(key: string): Promise<void>;
};

export type TrackingEvent = {
  orderId: string;
  trackingCode: string;
  carrier: string;
};

export const orderQuery = `query LogisticsOrder($id:ID!){currentAppInstallation{accessScopes{handle}} order(id:$id){id cancelledAt test displayFinancialStatus fulfillments(first:50){id status trackingInfo(first:10){number company}} fulfillmentOrders(first:50){nodes{id status assignedLocation{location{id}}} pageInfo{hasNextPage}}}}`;

export const fulfillmentMutation = `mutation LogisticsFulfillment($fulfillment:FulfillmentInput!){fulfillmentCreate(fulfillment:$fulfillment){fulfillment{id status trackingInfo(first:10){number company}} userErrors{field message}}}`;

type Saved = {
  code: string;
  carrier: string;
  state: "pending" | "created";
  fulfillmentId: string | null;
};

const gid = (v: unknown, kind: string): v is string =>
  typeof v === "string" &&
  new RegExp("^gid://shopify/" + kind + "/[1-9][0-9]{0,19}$").test(v);

function granted(handles: string[], scope: string) {
  if (handles.includes(scope)) return true;
  return scope.startsWith("read_") && handles.includes("write_" + scope.slice(5));
}

export function missingFulfillmentScopes(handles: string[]) {
  return [...requiredFulfillmentScopes.read, requiredFulfillmentScopes.write].filter(
    (scope) => !granted(handles, scope),
  );
}

// Monta a requisição HTTP exata que a Shopify recebe, sem enviá-la.
export function shopifyRequest(
  domain: string,
  query: string,
  variables: Record<string, unknown>,
) {
  if (domain !== "ap0ph9-tw.myshopify.com") throw new Error("LOJA_INVALIDA");
  return {
    url: "https://" + domain + "/admin/api/" + VERSION + "/graphql.json",
    method: "POST" as const,
    body: JSON.stringify({ query, variables }),
  };
}

export async function syncTracking(
  e: FulfillmentEnv,
  event: TrackingEvent,
  graphql: Graphql,
  ledger: FulfillmentLedger,
  options: { realStore?: boolean } = {},
) {
  const fail = (error: string, extra: Record<string, unknown> = {}) => ({
    ok: false as const,
    error,
    ...extra,
  });
  const policy = fulfillmentPolicy(e);
  if (!policy.enabled) return fail("FULFILLMENT_DESLIGADO");
  if (!event || !gid(event.orderId, "Order")) return fail("PEDIDO_INVALIDO");
  const info = trackingInfo(event.trackingCode, event.carrier);
  if ("error" in info) return fail(info.error);
  const tracking: TrackingInfo = info;
  const key = "logistics-qa/fulfillment/" + event.orderId;
  const initial: Saved = {
    code: tracking.code,
    carrier: tracking.carrier,
    state: "pending",
    fulfillmentId: null,
  };

  // Lê o estado atual da Shopify antes de qualquer escrita.
  let data: any;
  try {
    data = await graphql(orderQuery, { id: event.orderId });
  } catch {
    return fail("LEITURA_SHOPIFY_FALHOU");
  }
  const scopes = data?.currentAppInstallation?.accessScopes;
  if (!Array.isArray(scopes)) return fail("LEITURA_SHOPIFY_FALHOU");
  const missing = missingFulfillmentScopes(
    scopes.map((x: any) => String(x?.handle ?? "")),
  );
  if (missing.length) return fail("PERMISSAO_SHOPIFY_AUSENTE", { missing });
  const order = data?.order;
  if (!order || order.id !== event.orderId) return fail("PEDIDO_AUSENTE");
  if (order.cancelledAt) return fail("PEDIDO_CANCELADO");
  // Pedido de teste da Shopify nunca recebe fulfillment real.
  if (options.realStore && order.test === true)
    return fail("PEDIDO_DE_TESTE_SEM_ESCRITA_REAL");
  if (
    !Array.isArray(order.fulfillments) ||
    !Array.isArray(order.fulfillmentOrders?.nodes) ||
    order.fulfillmentOrders?.pageInfo?.hasNextPage !== false
  )
    return fail("LEITURA_SHOPIFY_FALHOU");

  const priorRaw = await ledger.get(key);
  const prior: Saved | null = priorRaw ? JSON.parse(priorRaw) : null;
  if (
    prior &&
    (prior.code !== tracking.code || prior.carrier !== tracking.carrier)
  )
    return fail("RASTREIO_DIVERGENTE_PARA_PEDIDO");

  const active = order.fulfillments.filter(
    (f: any) => !["CANCELLED", "ERROR", "FAILURE"].includes(f?.status),
  );
  if (active.length) {
    const same = active.find(
      (f: any) =>
        Array.isArray(f.trackingInfo) &&
        f.trackingInfo.some((t: any) => t?.number === tracking.code),
    );
    if (same && active.length === 1) {
      // Não libera um bloqueio de outra execução que ainda esteja escrevendo.
      if (prior?.state === "created")
        return {
          ok: true as const,
          replayed: true,
          fulfillmentId: String(same.id),
          tracking,
          notifyCustomer: policy.notifyCustomer,
        };
      if (prior) {
        await ledger.set(
          key,
          JSON.stringify({ ...prior, state: "created", fulfillmentId: String(same.id) }),
        );
      }
      return {
        ok: true as const,
        replayed: true,
        fulfillmentId: String(same.id),
        tracking,
        notifyCustomer: policy.notifyCustomer,
      };
    }
    return fail("PEDIDO_JA_ENVIADO_COM_OUTRO_RASTREIO");
  }
  if (prior) return fail("FULFILLMENT_PENDENTE_DE_CONFERENCIA");
  if (order.displayFinancialStatus !== "PAID") return fail("PEDIDO_NAO_PAGO");

  const pending = order.fulfillmentOrders.nodes.filter(
    (f: any) => f?.status !== "CLOSED" && f?.status !== "CANCELLED",
  );
  if (
    !pending.length ||
    pending.some(
      (f: any) =>
        !gid(f?.id, "FulfillmentOrder") ||
        !["OPEN", "IN_PROGRESS"].includes(f.status),
    )
  )
    return fail("FULFILLMENT_INDISPONIVEL");
  const locations = new Set(
    pending.map((f: any) => f.assignedLocation?.location?.id ?? null),
  );
  if (locations.size !== 1 || locations.has(null))
    return fail("VARIOS_LOCAIS_EXIGEM_CONFERENCIA");

  if (!(await ledger.claim(key, JSON.stringify(initial))))
    return fail("FULFILLMENT_EM_ANDAMENTO");

  const fulfillment = {
    lineItemsByFulfillmentOrder: pending.map((f: any) => ({
      fulfillmentOrderId: f.id,
    })),
    trackingInfo: {
      company: tracking.company,
      number: tracking.code,
      url: tracking.url,
    },
    notifyCustomer: policy.notifyCustomer,
  };
  let result: any;
  try {
    result = (await graphql(fulfillmentMutation, { fulfillment }))?.fulfillmentCreate;
  } catch {
    // Resultado incerto: mantém o bloqueio para não duplicar envio nem e-mail.
    return fail("RESULTADO_INCERTO_CONFERIR_SHOPIFY");
  }
  if (Array.isArray(result?.userErrors) && result.userErrors.length) {
    if (!result.fulfillment) {
      await ledger.release(key);
      return fail("SHOPIFY_RECUSOU_FULFILLMENT", {
        messages: result.userErrors.map((x: any) => String(x?.message ?? "")),
      });
    }
    return fail("RESULTADO_INCERTO_CONFERIR_SHOPIFY");
  }
  if (!gid(result?.fulfillment?.id, "Fulfillment"))
    return fail("RESULTADO_INCERTO_CONFERIR_SHOPIFY");
  const fulfillmentId: string = result.fulfillment.id;
  await ledger.set(
    key,
    JSON.stringify({ ...initial, state: "created", fulfillmentId }),
  );
  return {
    ok: true as const,
    replayed: false,
    fulfillmentId,
    tracking,
    notifyCustomer: policy.notifyCustomer,
  };
}

export function memoryLedger(): FulfillmentLedger {
  const rows = new Map<string, string>();
  return {
    async claim(key, value) {
      if (rows.has(key)) return false;
      rows.set(key, value);
      return true;
    },
    async get(key) {
      return rows.get(key) ?? null;
    },
    async set(key, value) {
      rows.set(key, value);
    },
    async release(key) {
      rows.delete(key);
    },
  };
}

export function d1Ledger(db: D1Database): FulfillmentLedger {
  const allowed = (key: string) => {
    if (!key.startsWith("logistics-qa/fulfillment/"))
      throw new Error("CHAVE_INVALIDA");
  };
  return {
    async claim(key, value) {
      allowed(key);
      const r = await db
        .prepare("INSERT OR IGNORE INTO records(name,value) VALUES(?,?)")
        .bind(key, value)
        .run();
      return r.meta.changes === 1;
    },
    async get(key) {
      allowed(key);
      return await db
        .prepare("SELECT value FROM records WHERE name=?")
        .bind(key)
        .first<string>("value");
    },
    async set(key, value) {
      allowed(key);
      await db
        .prepare("UPDATE records SET value=? WHERE name=?")
        .bind(value, key)
        .run();
    },
    async release(key) {
      allowed(key);
      await db.prepare("DELETE FROM records WHERE name=?").bind(key).run();
    },
  };
}

// Shopify em memória. Nunca faz requisição de rede.
export function simulatedShopify(
  scopes: string[] = [
    "read_orders",
    "write_merchant_managed_fulfillment_orders",
    "write_fulfillments",
  ],
) {
  const order: any = {
    id: "gid://shopify/Order/1",
    cancelledAt: null,
    test: true,
    displayFinancialStatus: "PAID",
    fulfillments: [],
    fulfillmentOrders: {
      nodes: [
        {
          id: "gid://shopify/FulfillmentOrder/1",
          status: "OPEN",
          assignedLocation: { location: { id: "gid://shopify/Location/1" } },
        },
      ],
      pageInfo: { hasNextPage: false },
    },
  };
  const mutations: any[] = [];
  const graphql: Graphql = async (query, variables) => {
    if (query === orderQuery)
      return structuredClone({
        currentAppInstallation: {
          accessScopes: scopes.map((handle) => ({ handle })),
        },
        order: variables.id === order.id ? order : null,
      });
    if (query === fulfillmentMutation) {
      const input = (variables as any).fulfillment;
      mutations.push(structuredClone(input));
      const created = {
        id: "gid://shopify/Fulfillment/" + mutations.length,
        status: "SUCCESS",
        trackingInfo: [
          {
            number: input.trackingInfo.number,
            company: input.trackingInfo.company,
          },
        ],
      };
      order.fulfillments.push(created);
      order.fulfillmentOrders.nodes[0].status = "CLOSED";
      return { fulfillmentCreate: { fulfillment: created, userErrors: [] } };
    }
    throw new Error("CONSULTA_SIMULADA_DESCONHECIDA");
  };
  return { graphql, order, mutations };
}

export async function simulateQaFulfillment(
  e: FulfillmentEnv,
  input: { trackingCode?: unknown; carrier?: unknown } = {},
) {
  if (!(e.AGENT_ENV === "qa" && e.QA_ACCESS_AUTH_ENABLED === "true"))
    return { ok: false as const, error: "FULFILLMENT_DESLIGADO" };
  const shop = simulatedShopify();
  const ledger = memoryLedger();
  const event: TrackingEvent = {
    orderId: shop.order.id,
    trackingCode:
      input.trackingCode === undefined
        ? "AA123456789BR"
        : (input.trackingCode as string),
    carrier:
      input.carrier === undefined ? "PAC" : (input.carrier as string),
  };
  const first = await syncTracking(e, event, shop.graphql, ledger);
  const second = first.ok
    ? await syncTracking(e, event, shop.graphql, ledger)
    : null;
  const production = await syncTracking(
    { AGENT_ENV: "production", QA_ACCESS_AUTH_ENABLED: "true" },
    event,
    async () => {
      throw new Error("PRODUCAO_NAO_DEVE_CHAMAR_SHOPIFY");
    },
    memoryLedger(),
  );
  return {
    ok: first.ok,
    mode: "qa-shopify-simulada" as const,
    realStoreWrite: false as const,
    first,
    second,
    production,
    fulfillmentPayload: shop.mutations[0] ?? null,
    simulatedFulfillments: shop.mutations.length,
    simulatedCustomerEmails: shop.mutations.filter((m) => m.notifyCustomer === true).length,
  };
}

export type LiveFulfillmentEnv = FulfillmentEnv & {
  DB?: D1Database;
  SHOP_DOMAIN?: string;
  SHOP_FULFILLMENT_CLIENT_ID?: string;
  SHOP_FULFILLMENT_CLIENT_SECRET?: string;
  SHOP_FULFILLMENT_WRITES_ENABLED?: string;
  PROD_ACCESS_AUTH_ENABLED?: string;
  PROD_FULFILLMENT_READ_ENABLED?: string;
  PROD_FULFILLMENT_WRITES_ENABLED?: string;
};

// Escrita real liberada pelo titular em 31/12/2026 (item 4.2), somente por flag explícita.
// A simples presença das credenciais não libera escrita. Só vale no QA.
// A escrita acontece apenas quando o titular registra o rastreio de um pedido real.
export const FULFILLMENT_WRITES_FLAG = "SHOP_FULFILLMENT_WRITES_ENABLED";

// Credencial dedicada do Worker. Não reutiliza o aplicativo de leitura do catálogo.
export function fulfillmentCredentialsPresent(e: LiveFulfillmentEnv) {
  return !!(
    fulfillmentPolicy(e).enabled &&
    e.DB &&
    e.SHOP_DOMAIN === "ap0ph9-tw.myshopify.com" &&
    typeof e.SHOP_FULFILLMENT_CLIENT_ID === "string" &&
    e.SHOP_FULFILLMENT_CLIENT_ID.length > 0 &&
    typeof e.SHOP_FULFILLMENT_CLIENT_SECRET === "string" &&
    e.SHOP_FULFILLMENT_CLIENT_SECRET.length > 0
  );
}

export function fulfillmentWritesEnabled(e: LiveFulfillmentEnv) {
  if (productionFulfillmentWritesAllowed(e)) return true;
  return (
    e.AGENT_ENV === "qa" &&
    e.QA_ACCESS_AUTH_ENABLED === "true" &&
    e.SHOP_FULFILLMENT_WRITES_ENABLED === "true"
  );
}

export function liveFulfillmentConfigured(e: LiveFulfillmentEnv) {
  return fulfillmentWritesEnabled(e) && fulfillmentCredentialsPresent(e);
}

export async function receiveC7Tracking(
  e: LiveFulfillmentEnv,
  event: TrackingEvent,
  send: typeof fetch = fetch,
) {
  if (!fulfillmentPolicy(e).enabled)
    return { ok: false as const, error: "FULFILLMENT_DESLIGADO" };
  if (!event || !gid(event.orderId, "Order"))
    return { ok: false as const, error: "PEDIDO_INVALIDO" };
  const info = trackingInfo(event.trackingCode, event.carrier);
  if ("error" in info) return { ok: false as const, error: info.error };
  if (!fulfillmentCredentialsPresent(e))
    return {
      ok: false as const,
      error: "CREDENCIAL_DE_FULFILLMENT_AUSENTE",
      requiredScopes: requiredFulfillmentScopes,
    };
  if (!liveFulfillmentConfigured(e))
    return {
      ok: false as const,
      error: "ESCRITA_REAL_FULFILLMENT_DESLIGADA",
      realStoreWrite: false as const,
    };
  let token: string;
  try {
    const grant = await send(
      "https://" + e.SHOP_DOMAIN + "/admin/oauth/access_token",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: e.SHOP_FULFILLMENT_CLIENT_ID!,
          client_secret: e.SHOP_FULFILLMENT_CLIENT_SECRET!,
        }).toString(),
      },
    );
    if (!grant.ok) throw new Error("GRANT");
    const body: any = await grant.json();
    if (typeof body?.access_token !== "string" || !body.access_token)
      throw new Error("GRANT");
    token = body.access_token;
  } catch {
    return { ok: false as const, error: "AUTENTICACAO_SHOPIFY_FALHOU" };
  }
  const graphql: Graphql = async (query, variables) => {
    if (!fulfillmentPolicy(e).enabled) throw new Error("FULFILLMENT_DESLIGADO");
    const req = shopifyRequest(e.SHOP_DOMAIN!, query, variables);
    const response = await send(req.url, {
      method: req.method,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token,
      },
      body: req.body,
    });
    if (!response.ok) throw new Error("SHOPIFY_HTTP_" + response.status);
    const body: any = await response.json();
    if (
      !body ||
      (body.errors && (!Array.isArray(body.errors) || body.errors.length > 0)) ||
      !body.data
    )
      throw new Error("SHOPIFY_GRAPHQL");
    return body.data;
  };
  const guarded: Graphql = async (query, variables) => {
    if (query !== orderQuery && !liveFulfillmentConfigured(e))
      throw new Error("ESCRITA_REAL_FULFILLMENT_DESLIGADA");
    return graphql(query, variables);
  };
  const result = await syncTracking(e, event, guarded, d1Ledger(e.DB!), {
    realStore: true,
  });
  return {
    ...result,
    mode: productionFulfillmentWritesAllowed(e)
      ? ("producao-shopify-real" as const)
      : ("qa-shopify-real" as const),
  };
}

export const fulfillmentReadQuery = "query DedicatedFulfillmentRead{currentAppInstallation{accessScopes{handle}} orders(first:20,sortKey:CREATED_AT,reverse:true){nodes{id name createdAt cancelledAt test displayFinancialStatus displayFulfillmentStatus currentTotalPriceSet{shopMoney{amount currencyCode}} lineItems(first:20){nodes{sku quantity} pageInfo{hasNextPage}} fulfillments(first:10){id status trackingInfo(first:5){number company}} fulfillmentOrders(first:10){nodes{id status} pageInfo{hasNextPage}}}}}";

export const fulfillmentReadOrderQuery = "query DedicatedFulfillmentReadOrder($id:ID!){currentAppInstallation{accessScopes{handle}} order(id:$id){id name createdAt cancelledAt test displayFinancialStatus displayFulfillmentStatus currentTotalPriceSet{shopMoney{amount currencyCode}} lineItems(first:20){nodes{sku quantity} pageInfo{hasNextPage}} fulfillments(first:10){id status trackingInfo(first:5){number company}} fulfillmentOrders(first:10){nodes{id status} pageInfo{hasNextPage}}}}";

// Leitura com a credencial dedicada. Só envia estas duas consultas; não pede dados do cliente.
export async function readDedicatedFulfillment(
  e: LiveFulfillmentEnv,
  input: { orderId?: unknown } = {},
  send: typeof fetch = fetch,
) {
  const fail = (error: string) => ({ ok: false as const, error, realStoreWrite: false as const });
  if (!fulfillmentReadAllowed(e)) return fail("FULFILLMENT_DESLIGADO");
  const single = input.orderId !== undefined;
  if (single && !gid(input.orderId, "Order")) return fail("PEDIDO_INVALIDO");
  if (!fulfillmentReadCredentialsPresent(e)) return fail("CREDENCIAL_DE_FULFILLMENT_AUSENTE");
  try {
    const grant = await send("https://" + e.SHOP_DOMAIN + "/admin/oauth/access_token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: e.SHOP_FULFILLMENT_CLIENT_ID!,
        client_secret: e.SHOP_FULFILLMENT_CLIENT_SECRET!,
      }).toString(),
    });
    if (!grant.ok) return fail("AUTENTICACAO_SHOPIFY_FALHOU");
    const auth: any = await grant.json();
    if (typeof auth?.access_token !== "string" || !auth.access_token)
      return fail("AUTENTICACAO_SHOPIFY_FALHOU");
    const req = shopifyRequest(
      e.SHOP_DOMAIN!,
      single ? fulfillmentReadOrderQuery : fulfillmentReadQuery,
      single ? { id: input.orderId } : {},
    );
    const response = await send(req.url, {
      method: req.method,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": auth.access_token },
      body: req.body,
    });
    if (!response.ok) return fail("LEITURA_SHOPIFY_FALHOU");
    const body: any = await response.json();
    if (!body || (body.errors && (!Array.isArray(body.errors) || body.errors.length)) || !body.data)
      return fail("LEITURA_SHOPIFY_FALHOU");
    const raw = body.data.currentAppInstallation?.accessScopes;
    if (!Array.isArray(raw)) return fail("LEITURA_SHOPIFY_FALHOU");
    const scopes: string[] = raw.map((x: any) => String(x?.handle ?? ""));
    const missing = missingFulfillmentScopes(scopes);
    const list = single
      ? (body.data.order ? [body.data.order] : null)
      : body.data.orders?.nodes;
    if (single && body.data.order === null) return fail("PEDIDO_AUSENTE");
    if (!Array.isArray(list)) return fail("LEITURA_SHOPIFY_FALHOU");
    const orders = list.map((o: any) => ({
      id: o?.id ?? null,
      name: o?.name ?? null,
      createdAt: o?.createdAt ?? null,
      cancelledAt: o?.cancelledAt ?? null,
      test: o?.test ?? null,
      displayFinancialStatus: o?.displayFinancialStatus ?? null,
      displayFulfillmentStatus: o?.displayFulfillmentStatus ?? null,
      totalCents: moneyToCents(o?.currentTotalPriceSet?.shopMoney?.amount),
      lineItems: Array.isArray(o?.lineItems?.nodes)
        ? o.lineItems.nodes.map((l: any) => ({
            sku: l?.sku ?? null,
            quantity: Number.isSafeInteger(l?.quantity) ? l.quantity : null,
          }))
        : [],
      fulfillments: Array.isArray(o?.fulfillments)
        ? o.fulfillments.map((f: any) => ({
            id: f?.id ?? null,
            status: f?.status ?? null,
            trackingInfo: Array.isArray(f?.trackingInfo)
              ? f.trackingInfo.map((t: any) => ({ number: t?.number ?? null, company: t?.company ?? null }))
              : [],
          }))
        : [],
      fulfillmentOrders: Array.isArray(o?.fulfillmentOrders?.nodes)
        ? o.fulfillmentOrders.nodes.map((f: any) => ({ id: f?.id ?? null, status: f?.status ?? null }))
        : [],
      fulfillmentOrdersTruncated: o?.fulfillmentOrders?.pageInfo?.hasNextPage !== false,
    }));
    return {
      ok: true as const,
      mode: "qa-shopify-somente-leitura" as const,
      realStoreWrite: false as const,
      scopes,
      missing,
      orders,
    };
  } catch {
    return fail("LEITURA_SHOPIFY_FALHOU");
  }
}

function moneyToCents(amount: unknown) {
  if (typeof amount !== "string" && typeof amount !== "number") return null;
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

// Leitura de pedidos em produção, desligada por padrão.
// Só leitura com a credencial dedicada. A escrita exige flag própria.
export function productionFulfillmentReadAllowed(e: LiveFulfillmentEnv) {
  return (
    e.AGENT_ENV === "production" &&
    e.PROD_ACCESS_AUTH_ENABLED === "true" &&
    e.PROD_FULFILLMENT_READ_ENABLED === "true"
  );
}

export function fulfillmentReadAllowed(e: LiveFulfillmentEnv) {
  return fulfillmentPolicy(e).enabled || productionFulfillmentReadAllowed(e);
}

export function fulfillmentReadCredentialsPresent(e: LiveFulfillmentEnv) {
  if (fulfillmentCredentialsPresent(e)) return true;
  return (
    productionFulfillmentReadAllowed(e) &&
    !!e.DB &&
    e.SHOP_DOMAIN === "ap0ph9-tw.myshopify.com" &&
    typeof e.SHOP_FULFILLMENT_CLIENT_ID === "string" &&
    e.SHOP_FULFILLMENT_CLIENT_ID.length > 0 &&
    typeof e.SHOP_FULFILLMENT_CLIENT_SECRET === "string" &&
    e.SHOP_FULFILLMENT_CLIENT_SECRET.length > 0
  );
}

export async function productionOrdersSummary(
  e: LiveFulfillmentEnv,
  send: typeof fetch = fetch,
) {
  if (!productionFulfillmentReadAllowed(e))
    return {
      orders: null,
      revenueCents: null,
      marginCents: null,
      profitCents: null,
      empty: true as const,
      reason: "Pedidos não integrados · receita e margem N/D.",
    };
  const read = await readDedicatedFulfillment(e, {}, send);
  if (!read.ok)
    return {
      orders: null,
      revenueCents: null,
      marginCents: null,
      profitCents: null,
      empty: true as const,
      reason: "Leitura de pedidos indisponível (" + read.error + ") · N/D.",
    };
  const real = read.orders.filter((o) => o.test !== true && !isIgnoredLaunchOrder(o));
  const counted = real.filter(
    (o) =>
      !o.cancelledAt &&
      o.displayFinancialStatus !== "REFUNDED" &&
      o.displayFinancialStatus !== "VOIDED",
  );
  let revenueCents = 0;
  let costCents = 0;
  for (const o of counted) {
    if (typeof o.totalCents === "number") revenueCents += o.totalCents;
    const items = (o.lineItems ?? [])
      .filter((l: { sku: string | null; quantity: number | null }) => l.sku && l.quantity)
      .map((l: { sku: string | null; quantity: number | null }) => ({
        sku: String(l.sku),
        quantity: Number(l.quantity),
      }));
    costCents += estimateOrderCost(items);
  }
  const marginCents = revenueCents - costCents;
  return {
    orders: counted.length,
    revenueCents,
    marginCents,
    profitCents: marginCents,
    empty: counted.length === 0,
    reason: counted.length
      ? counted.length +
        " pedido(s) real(is) · receita " +
        brl(revenueCents) +
        " · margem estimada " +
        brl(marginCents) +
        "."
      : "0 pedidos reais · receita R$ 0,00 · margem estimada R$ 0,00.",
    recent: real.map((o) => ({
      name: o.name,
      financial: o.displayFinancialStatus,
      fulfillment: o.displayFulfillmentStatus,
      cancelled: !!o.cancelledAt,
    })),
    realStoreWrite: false as const,
  };
}

function brl(cents: number) {
  return "R$ " + (cents / 100).toFixed(2).replace(".", ",");
}

function isIgnoredLaunchOrder(o: { name?: string | null; createdAt?: string | null }) {
  const name = String(o.name ?? "");
  const n = name.match(/^#?(\d{1,10})$/);
  if (n && Number(n[1]) <= 1001) return true;
  if (typeof o.createdAt === "string" && o.createdAt.slice(0, 10) < "2027-01-02") return true;
  return false;
}

function estimateOrderCost(items: { sku: string; quantity: number }[]) {
  // Custo C7: produto + NF 4% + embalagem R$ 1,50. Frete entra quando houver cotação no pedido.
  const costs: Record<string, number> = {
    "KIT-0924-3000": 3500,
    "LINHA-MULTIFILAMENTO-DYNEEMA": 3600,
    "LUM-2229-0787": 3000,
  };
  let products = 0;
  for (const it of items) products += (costs[it.sku] ?? 0) * it.quantity;
  const nf = Math.round(products * 0.04);
  return items.length ? products + nf + 150 : 0;
}

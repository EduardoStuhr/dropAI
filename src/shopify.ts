export interface Shop {
  SHOP_DOMAIN?: string;
  SHOP_CLIENT_ID?: string;
  SHOP_SECRET?: string;
  SHOP_TOKEN?: string;
}
export function ready(e: Shop) {
  return !!(
    e.SHOP_DOMAIN &&
    /^[a-z0-9-]+\.myshopify\.com$/.test(e.SHOP_DOMAIN) &&
    (e.SHOP_TOKEN || (e.SHOP_SECRET && e.SHOP_CLIENT_ID))
  );
}
export async function sync(e: Shop, beforeRequest?: () => Promise<unknown>) {
  if (!ready(e)) throw Error("Shopify desconectada");
  const host = "https://" + e.SHOP_DOMAIN;
  const send = async (path: string, data: object, token?: string) => {
    // Check the global stop flag again between pages, including OAuth.
    await beforeRequest?.();
    let res: Response;
    const invalid = "Shopify indisponível ou resposta inválida";
    try {
      res = await fetch(host + path, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: token
          ? {
              "Content-Type": "application/json",
              "X-Shopify-Access-Token": token,
            }
          : { "Content-Type": "application/x-www-form-urlencoded" },
        body: token
          ? JSON.stringify(data)
          : new URLSearchParams(data as Record<string, string>).toString(),
      });
    } catch {
      throw Error(invalid);
    }
    // No automatic retries. A fresh sync must restart from the first page.
    if (res.status === 429)
      throw Error("Shopify • limite de consultas HTTP 429");
    if (!res.ok) throw Error("Shopify HTTP " + res.status);
    const result: any = await res.json().catch(() => null);
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw Error(invalid);
    if (
      Array.isArray(result.errors) &&
      result.errors.some((x: any) => x?.extensions?.code === "THROTTLED")
    )
      throw Error("Shopify • limite de consultas GraphQL");
    if (
      result.errors &&
      (!Array.isArray(result.errors) || result.errors.length)
    )
      throw Error("GraphQL incompleto");
    return result;
  };
  const token =
    e.SHOP_TOKEN ||
    (
      await send("/admin/oauth/access_token", {
        grant_type: "client_credentials",
        client_id: e.SHOP_CLIENT_ID,
        client_secret: e.SHOP_SECRET,
      })
    ).access_token;
  if (typeof token !== "string" || !token.trim())
    throw Error("Sem autorização Shopify");
  const api = (query: string, variables = {}) =>
    send("/admin/api/2026-07/graphql.json", { query, variables }, token);
  const scopes = (await api("{currentAppInstallation{accessScopes{handle}}}"))
    .data?.currentAppInstallation?.accessScopes;
  const required = ["read_products", "read_inventory", "read_orders"];
  if (
    !Array.isArray(scopes) ||
    scopes.length !== required.length ||
    !required.every((handle) => scopes.some((s: any) => s?.handle === handle))
  )
    throw Error("Revise os escopos de leitura");
  const results: Record<string, any[]> = {};
  for (const [key, fields] of Object.entries({
    products: "id title status totalInventory",
    orders:
      "id name createdAt displayFinancialStatus currentTotalPriceSet{shopMoney{amount currencyCode}}",
    productVariants: "id sku title inventoryQuantity inventoryItem{tracked}",
  })) {
    let after: string | null = null;
    const seen = new Set<string>(),
      cursors = new Set<string>();
    const rows: any[] = [];
    for (let page = 0; page < 5; page++) {
      const r: any = await api(
        "query Read($after:String){" +
          key +
          "(first:50,after:$after){nodes{" +
          fields +
          "} pageInfo{hasNextPage endCursor}}}",
        { after },
      );
      if (!r.data?.[key]) throw Error("GraphQL incompleto • " + key);
      const { nodes, pageInfo } = r.data[key];
      if (
        !Array.isArray(nodes) ||
        nodes.length > 50 ||
        typeof pageInfo?.hasNextPage !== "boolean"
      )
        throw Error("GraphQL incompleto • " + key);
      for (const node of nodes) {
        if (typeof node?.id !== "string" || !node.id || seen.has(node.id))
          throw Error("Shopify • paginação inconsistente");
        seen.add(node.id);
      }
      rows.push(...nodes);
      if (!pageInfo.hasNextPage) break;
      if (page === 4)
        throw Error(
          "Limite de 250 registros • amplie a paginação antes de sincronizar",
        );
      const cursor = pageInfo.endCursor;
      if (
        !nodes.length ||
        typeof cursor !== "string" ||
        !cursor.trim() ||
        cursors.has(cursor)
      )
        throw Error("Shopify • paginação inconsistente");
      cursors.add(cursor);
      after = cursor;
    }
    results[key] = rows.map(
      ({ currentTotalPriceSet, inventoryItem, ...r }) => ({
        ...r,
        ...currentTotalPriceSet?.shopMoney,
        ...inventoryItem,
      }),
    );
  }
  return results;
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

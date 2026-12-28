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
export async function sync(e: Shop) {
  if (!ready(e)) throw Error("Shopify desconectada");
  const host = "https://" + e.SHOP_DOMAIN;
  const send = async (path: string, data: object, token?: string) => {
    const res = await fetch(host + path, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "X-Shopify-Access-Token": token } : {}),
      },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw Error("Shopify HTTP " + res.status);
    return (await res.json()) as any;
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
  if (!token) throw Error("Sem autorização Shopify");
  const api = (query: string, variables = {}) =>
    send("/admin/api/2026-07/graphql.json", { query, variables }, token);
  const scopes = (await api("{currentAppInstallation{accessScopes{handle}}}"))
    .data?.currentAppInstallation?.accessScopes;
  if (
    !scopes ||
    scopes.some(
      (s: any) =>
        !["read_products", "read_inventory", "read_orders"].includes(s.handle),
    )
  )
    throw Error("Revise os escopos de leitura");
  const results: Record<string, any[]> = {};
  for (const [key, fields] of Object.entries({
    products: "id title status totalInventory",
    orders:
      "id name createdAt displayFinancialStatus currentTotalPriceSet{shopMoney{amount currencyCode}}",
    productVariants: "id sku title inventoryQuantity inventoryItem{tracked}",
  })) {
    let after = null;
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
      if (r.errors || !r.data?.[key])
        throw Error("GraphQL incompleto • " + key);
      const { nodes, pageInfo } = r.data[key];
      rows.push(...nodes);
      if (!pageInfo.hasNextPage) break;
      if (page === 4)
        throw Error(
          "Limite de 250 registros • amplie a paginação antes de sincronizar",
        );
      after = pageInfo.endCursor;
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

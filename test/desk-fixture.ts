// Synthetic private lab only. No provider account or real product.
import { randomUUID } from "node:crypto";
import { VERSION, scopes, access } from "../src/shopify.ts";
export const sku = "LAB-31",
  product = "12345",
  domain = "isolated.myshopify.com";
export const stamp = () => Date.now() - 60000;
export function seedDraft(db: any) {
  const run = randomUUID(),
    at = stamp(),
    gid = "gid://shopify/Product/" + product;
  db.prepare(
    "INSERT INTO shop_runs(store,run,version,stage,state,started,finished,watermark,policy,pages,points) VALUES(?,?,?,'verify','complete',?,?,?,?,5,39)",
  ).run(
    domain,
    run,
    VERSION,
    at - 3000,
    at,
    at,
    JSON.stringify(access(scopes)),
  );
  db.prepare("INSERT INTO shop_active VALUES(?,?)").run(domain, run);
  function put(kind: string, id: string, body: Record<string, unknown>) {
    db.prepare("INSERT INTO shop_rows VALUES(?,?,?,?,?)").run(
      domain,
      run,
      kind,
      id,
      JSON.stringify({ id, ...body }),
    );
  }
  put("products", gid, {
    title: "Objeto do laboratório",
    status: "DRAFT",
    description: "canary",
    updatedAt: new Date(at - 30000).toISOString(),
  });
  put("variants", "gid://shopify/ProductVariant/67890", {
    product: gid,
    sku,
    price: "999.99",
    inventoryQuantity: 42,
    tracked: true,
    inventoryPolicy: "DENY",
    item: "gid://shopify/InventoryItem/654",
  });
  return { run, gid, put };
}
export function save() {
  return {
    id: randomUUID(),
    op: "save",
    version: 0,
    sku,
    rows: [
      {
        url: "https://www.amazon.com.br/dp/B0000000XX",
        observed: stamp(),
        cents: 2875,
        currency: "BRL",
        mode: "match",
      },
      {
        url: "https://shopee.com.br/product/123/456",
        observed: stamp(),
        cents: 2825,
        currency: "BRL",
        mode: "match",
      },
    ],
  };
}

// Synthetic URLs, IDs and SKU. Prices are scenario inputs, never a live listing.
export function observations(method: "analog" | "index") {
  const kit = method === "index";
  return {
    ...save(),
    rows: [
      {
        mode: "listing",
        url: kit
          ? "https://eur.cjdropshipping.com/product/kit-lab-11-in-1-p-2000000000000000002.html"
          : "https://cjdropshipping.com/product/stand-lab-360-p-1000000000000000001.html",
        observed: stamp(),
        currency: "USD",
        cents: kit ? 145 : 174,
      },
      {
        mode: method,
        url: kit
          ? "https://www.mercadolivre.com.br/p/MLB10000000"
          : "https://www.magazineluiza.com.br/suporte-de-mesa-360o-lab/p/ab90xy6f5z/te/spcl/",
        observed: stamp(),
        currency: "BRL",
        cents: kit ? 1841 : 3490,
      },
    ],
  };
}

// Synthetic public-page paths and amounts solely for isolated tests; never fetch these URLs.
export function nationalFixture() {
  const base = {
    availability: "unknown",
    stockUnits: null,
    quoteUF: null,
    businessDays: null,
    freightCents: null,
    serviceFeeCents: null,
    packagingCents: null,
    invoiceFeeCents: null,
    subscriptionCents: null,
    invoiceRateBps: null,
    packaging: "unknown",
    invoice: "unknown",
  } as Record<string, unknown>;
  return {
    ...save(),
    rows: [
      {
        mode: "national",
        url: "https://www.c7drop.com.br/produto/objeto-laboratorio-1234",
        observed: stamp(),
        cents: 1372,
        currency: "BRL",
        national: {
          ...base,
          availability: "announced",
          stockUnits: 17,
          quoteUF: "ES",
          businessDays: 8,
          freightCents: 915,
          serviceFeeCents: 0,
          packagingCents: 50,
          invoiceRateBps: 275,
          invoice: "supplier",
          packaging: "neutral",
        },
      },
      {
        mode: "national",
        url: "https://droyp.com.br/produtos/9990000000001",
        observed: stamp(),
        cents: 1241,
        currency: "BRL",
        national: {
          ...base,
          availability: "announced",
          subscriptionCents: 1234,
        },
      },
      { ...observations("analog").rows[1], cents: 1799 },
    ],
  };
}

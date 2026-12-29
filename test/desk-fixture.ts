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
      },
      {
        url: "https://shopee.com.br/product/123/456",
        observed: stamp(),
        cents: 2825,
        currency: "BRL",
      },
    ],
  };
}

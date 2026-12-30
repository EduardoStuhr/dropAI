import test from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { alias, legacy, command, transport } from "./pod-fixture.ts";
import { consent, fixture } from "./shop-release-fixture.ts";
import { store, receipt, ttl } from "../src/operations/shop-snapshot.ts";
import {
  readOfficialShop,
  officialShopStatus,
} from "../src/operations/official-shop.ts";
import { matchDrafts } from "../src/operations/variant-stock.ts";
import { manualGubo, podStatus } from "../src/operations/official-pod.ts";
import { slot } from "../src/operations/official-catalog.ts";
import { productionPin } from "../src/agents/tavily.ts";
import { sku } from "../src/operations/gubo-contract.ts";
globalThis.fetch = async () => {
  throw Error("egress denied");
};
function setup(t: any, change?: any) {
  const { db, env } = sandbox();
  t.after(() => db.close());
  const lab = fixture(change),
    e: any = {
      DB: env.DB,
      AGENT_ENV: "production",
      PROD_ACCESS_AUTH_ENABLED: "true",
      MAX_LEVEL: 2,
      PROD_DATABASE_PIN: productionPin,
      ...lab.vars,
    };
  db.prepare("INSERT INTO records VALUES('release/official/v1',?)").run(
    productionPin,
  );
  const read = (cmd: any = consent()) =>
    readOfficialShop(e, cmd, true, lab.send);
  const view = () => officialShopStatus(e);
  const match = async () =>
    (
      await matchDrafts(
        { DB: env.DB, SHOP_DOMAIN: store, requireShopReceipt: true },
        [{ standardSku: sku, boundSku: alias }],
      )
    )[0] as any;
  return { db, e, lab, read, view, match };
}
function clock(t: any) {
  const old = Date.now;
  let time = old();
  Date.now = () => time;
  t.after(() => (Date.now = old));
  return () => (time += ttl + 1);
}
test("52 • zero é diferente de N/D, duas localizações, leitura única e vínculo Gubo sem egress adicional", async (t) => {
  const { e, db, read, view, lab, match } = setup(t);
  assert.equal((await view()).totals, null);
  assert.equal((await match()).quantity, null);
  const cmd = consent();
  assert.deepEqual(
    (await Promise.all([read(cmd), read()])).map((x) => x.status).sort(),
    [200, 409],
  );
  assert.equal((await read(cmd)).status, 409);
  assert.deepEqual(lab.calls, ["oauth", "scope", "stock"]);
  const s = await view();
  assert.equal(s.phase, "CONCLUÍDO");
  assert.deepEqual(s.totals, {
    products: 1,
    variants: 1,
    locations: 2,
    levels: 1,
  });
  assert.equal(s.points, 13);
  const [first, second] = s.drafts[0].locations;
  assert.equal(first.available, 0);
  assert.equal(first.committed, 2);
  assert.equal(first.location, "25");
  assert.equal(second.available, null);
  assert.equal(second.active, false);
  const data = JSON.stringify([
    s,
    ...["shop_runs", "shop_rows", "records", "activity"].map((table) =>
      db.prepare("SELECT * FROM " + table).all(),
    ),
  ]);
  for (const hidden of [
    lab.token,
    e.PROD_SHOP_SECRET,
    e.PROD_SHOP_CLIENT_ID,
    alias,
  ])
    assert.ok(!data.includes(hidden));
  assert.equal((await match()).variant, "41");
  const g = transport();
  db.prepare("INSERT INTO records VALUES(?,?)").run(slot, legacy());
  const pod = {
    ...e,
    ...g.vars,
    PROD_SHOP_READ_ENABLED: "false",
    PROD_SNAPSHOT_DOMAIN: store,
  };
  assert.ok(
    (await manualGubo(pod, command("renewCatalog", 0), true, g.send)).ok,
  );
  const v: any = await podStatus(pod, true);
  assert.equal(v.variants[0].mapping.quantity, 0);
  assert.equal(v.variants[0].available, true);
  assert.equal(v.variants[0].stock, null);
  assert.equal(v.NEXUS.approved, false);
  db.prepare("DELETE FROM records WHERE name GLOB ?").run(receipt + "*");
  assert.equal((await match()).quantity, null);
  assert.equal((await view()).totals, null);
});
test("52 • gate, produção, pin, acesso, pausa e entrada fechada antes do OAuth", async (t) => {
  const { db, e, lab, read } = setup(t);
  const c = consent();
  for (const bad of [
    { AGENT_ENV: "qa" },
    { PROD_ACCESS_AUTH_ENABLED: "false" },
    { PROD_DATABASE_PIN: "" },
    { PROD_SHOP_READ_ENABLED: "false" },
    { PROD_SHOP_READ_CONFIRMED: "" },
    { PROD_SHOP_SECRET: undefined, SHOP_SECRET: lab.token },
    { PROD_GUBO_CATALOG_ENABLED: "true" },
    { PROD_TAVILY_BATCH_ENABLED: "true" },
  ]) {
    assert.equal(
      (await readOfficialShop({ ...e, ...bad }, c, true, lab.send)).status,
      bad.AGENT_ENV === "qa" ? 403 : 409,
    );
  }
  assert.equal((await readOfficialShop(e, c, false, lab.send)).status, 403);
  for (const bad of [
    { confirmation: "yes" },
    { query: "mutation X" },
    { domain: "example.invalid" },
    { revision: 1 },
    { sku: alias },
    { op: "orders" },
    { id: "not-id" },
  ])
    assert.equal((await read({ ...c, ...bad })).status, 409);
  for (const control of [
    { paused: true, level: 2, scheduled: false },
    { paused: false, level: 2, scheduled: true },
    { paused: false, level: 1, scheduled: false },
  ]) {
    db.prepare("UPDATE records SET value=? WHERE name='control'").run(
      JSON.stringify(control),
    );
    assert.equal((await read()).status, 409);
  }
  assert.equal(lab.calls.length, 0);
});
test("52 • OAuth e escopos exatos, versão, redirect, erro, quota e limites de resposta", async (t) => {
  for (const [phase, mutate] of [
    [
      "oauth",
      (x: any) => {
        x.scope += ",read_orders";
      },
    ],
    [
      "oauth",
      (x: any) => {
        x.scope = "read_products,read_inventory";
      },
    ],
    [
      "oauth",
      (x: any) => {
        x.expires_in = 1;
      },
    ],
    [
      "oauth",
      () =>
        new Response(null, {
          status: 302,
          headers: { Location: "https://example.invalid" },
        }),
    ],
    [
      "oauth",
      () =>
        new Response('{"scope":"hidden","scope":"other"}', {
          headers: { "Content-Type": "application/json" },
        }),
    ],
    [
      "scope",
      (x: any) => {
        x.data.currentAppInstallation.accessScopes.push({
          handle: "write_products",
        });
      },
    ],
    [
      "scope",
      (x: any) => {
        x.data.currentAppInstallation.accessScopes.pop();
      },
    ],
    [
      "scope",
      (x: any) => {
        x.data.currentAppInstallation.accessScopes[2].handle = "read_products";
      },
    ],
    [
      "scope",
      (x: any) =>
        Response.json(x, { headers: { "X-Shopify-API-Version": "2027-01" } }),
    ],
    [
      "scope",
      (x: any) => {
        x.extensions.cost.throttleStatus.currentlyAvailable = 0;
      },
    ],
    [
      "stock",
      (x: any) => {
        x.data.currentAppInstallation.accessScopes.push({
          handle: "read_customers",
        });
      },
    ],
    [
      "stock",
      (x: any) => {
        x.errors = [{ message: "PRIVATE-ERR" }];
      },
    ],
    [
      "stock",
      (x: any) => {
        x.extensions.cost.actualQueryCost = 501;
      },
    ],
    ["stock", () => Response.json({ data: "x".repeat(140000) })],
    ...[401, 403, 429, 500].map((status) => [
      "stock",
      () => Response.json({ error: "PRIVATE-ERR" }, { status }),
    ]),
    [
      "stock",
      () => {
        throw Error("PRIVATE-ERR timeout");
      },
    ],
  ] as any[]) {
    const { lab, db, read, view } = setup(t, (s: string, x: any) =>
      s === phase ? mutate(x) : undefined,
    );
    assert.equal((await read()).status, 409);
    assert.equal(
      lab.calls.length,
      phase === "oauth" ? 1 : phase === "scope" ? 2 : 3,
    );
    assert.equal((await view()).totals, null);
    assert.doesNotMatch(
      JSON.stringify(db.prepare("SELECT * FROM shop_runs").all()),
      /PRIVATE|read_customers|read_orders|write_products/,
    );
    assert.equal(db.prepare("SELECT count(*) n FROM shop_active").get()?.n, 0);
  }
});
test("52 • rejeita truncamento, níveis duplicados, relação desconhecida e timestamp inválido", async (t) => {
  for (const mutate of [
    (d: any, v: any) => (d.locations.pageInfo.hasNextPage = true),
    (d: any) => (d.productVariants.pageInfo.hasNextPage = true),
    (d: any, v: any) =>
      (v.inventoryItem.inventoryLevels.pageInfo.hasNextPage = true),
    (d: any, v: any) =>
      v.inventoryItem.inventoryLevels.nodes.push(
        v.inventoryItem.inventoryLevels.nodes[0],
      ),
    (d: any, v: any) =>
      (v.inventoryItem.inventoryLevels.nodes[0].location.id =
        "gid://shopify/Location/99"),
    (d: any, v: any) =>
      (v.inventoryItem.inventoryLevels.nodes[0].updatedAt = "broken"),
    (d: any, v: any) =>
      v.inventoryItem.inventoryLevels.nodes[0].quantities.pop(),
    (d: any, v: any) => d.productVariants.nodes.push(v),
  ]) {
    const { read, view } = setup(t, (s: string, x: any) => {
      if (s === "stock") mutate(x.data, x.data.productVariants.nodes[0]);
    });
    assert.equal((await read()).status, 409);
    assert.equal((await view()).phase, "INCOMPLETO");
  }
});
test("52 • sem inferir alias, normalização ambígua, DRAFT sem proteção ou SKU ausente", async (t) => {
  for (const [field, value] of [
    ["sku", sku],
    ["sku", alias.toLowerCase()],
    ["sku", null],
    ["tracked", false],
    ["status", "ACTIVE"],
    ["inventoryPolicy", "CONTINUE"],
    ["duplicate", true],
  ]) {
    const { read, match, view } = setup(t, (s: string, x: any) => {
      if (s === "stock") {
        const list = x.data.productVariants.nodes,
          v = list[0];
        if (field === "duplicate")
          list.push({
            ...v,
            id: "gid://shopify/ProductVariant/42",
            inventoryItem: {
              ...v.inventoryItem,
              id: "gid://shopify/InventoryItem/14",
              inventoryLevels: { nodes: [], pageInfo: { hasNextPage: false } },
            },
          });
        else
          (field === "tracked"
            ? v.inventoryItem
            : field === "status"
              ? v.product
              : v)[field as string] = value;
      }
    });
    assert.ok((await read()).ok);
    assert.equal((await match()).quantity, null);
    if (field === "tracked")
      assert.equal((await view()).drafts[0].locations[0].available, null);
  }
});
test("52 • CAS, validade, limite diário móvel e nenhuma promoção após interrupção", async (t) => {
  const advance = clock(t);
  let fault = false;
  const { db, read, view, match, lab } = setup(t, (s: string) => {
    if (fault && s === "stock")
      db.exec(
        "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
      );
  });
  const c = consent();
  assert.ok((await read(c)).ok);
  advance();
  assert.equal((await view()).totals, null);
  assert.equal((await match()).quantity, null);
  assert.equal((await read({ ...c, revision: 1 })).status, 409);
  fault = true;
  assert.equal((await read(consent(1))).status, 409);
  assert.equal(db.prepare("SELECT run FROM shop_active").get()?.run, c.id);
  assert.equal((await view()).phase, "PAUSA");
  assert.equal((await match()).quantity, null);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',0) WHERE name='control'",
  );
  fault = false;
  for (const n of [2, 3]) {
    advance();
    assert.ok((await read(consent(n))).ok);
  }
  advance();
  assert.equal((await read(consent(4))).status, 409);
  assert.equal(lab.calls.length, 12);
});

test("52 • catálogo vazio confirmado e recibo anterior preservado após resposta parcial", async (t) => {
  const advance = clock(t);
  let incomplete = false;
  const { view, db, read } = setup(t, (s: string, x: any) => {
    if (s === "stock") {
      x.data.productVariants.nodes = [];
      x.data.locations.pageInfo.hasNextPage = incomplete;
    }
  });
  const c = consent();
  assert.equal((await view()).phase, "SEM_RETRATO");
  assert.ok((await read(c)).ok);
  assert.deepEqual((await view()).totals, {
    products: 0,
    variants: 0,
    locations: 2,
    levels: 0,
  });
  const proof = () =>
    db.prepare("SELECT value FROM records WHERE name=?").get(receipt + c.id);
  const before = proof();
  advance();
  incomplete = true;
  assert.equal((await read(consent(1))).status, 409);
  assert.equal((await view()).totals, null);
  assert.deepEqual(proof(), before);
  assert.equal(db.prepare("SELECT run FROM shop_active").get()?.run, c.id);
});

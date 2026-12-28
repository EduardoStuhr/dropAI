// Synthetic fixtures only. No Shopify credentials, network or external store.
import test from "node:test";
import assert from "node:assert/strict";
import { sync } from "../src/shopify.ts";

const SHOP_DOMAIN = "fixture.myshopify.com";
const grants = ["read_products", "read_inventory", "read_orders"];
function scopes(list = grants) {
  return {
    data: {
      currentAppInstallation: {
        accessScopes: list.map((handle) => ({ handle })),
      },
    },
  };
}
function page(id: string, next: string | null = null, key = "products") {
  return {
    data: {
      [key]: {
        nodes: [{ id }],
        pageInfo: { hasNextPage: next !== null, endCursor: next },
      },
    },
  };
}
function stub(t: any, sequence: any[]) {
  const calls: { url: string; opts: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    calls.push({ url, opts });
    if (!sequence.length) throw Error("unexpected test request");
    const item = sequence.shift();
    if (item instanceof Error) throw item;
    return item instanceof Response ? item : Response.json(item);
  });
  return calls;
}
const shop = () => ({ SHOP_DOMAIN, SHOP_TOKEN: crypto.randomUUID() });
test("OAuth efêmero, consultas de leitura e cursor independente por coleção", async (t) => {
  const credential = crypto.randomUUID(),
    calls = stub(t, [
      { access_token: credential },
      scopes(),
      page("p1", "C1"),
      page("p2"),
      page("o1", null, "orders"),
      page("v1", null, "productVariants"),
    ]);
  const result = await sync({
    SHOP_DOMAIN,
    SHOP_CLIENT_ID: crypto.randomUUID(),
    SHOP_SECRET: crypto.randomUUID(),
  });
  assert.equal(calls.length, 6);
  assert.equal(
    calls[0].url,
    "https://" + SHOP_DOMAIN + "/admin/oauth/access_token",
  );
  assert.equal(
    new Headers(calls[0].opts.headers).get("Content-Type"),
    "application/x-www-form-urlencoded",
  );
  assert.equal(
    new URLSearchParams(String(calls[0].opts.body)).get("grant_type"),
    "client_credentials",
  );
  assert.deepEqual(
    result.products.map((p) => p.id),
    ["p1", "p2"],
  );
  assert.deepEqual(
    calls.slice(2).map((c) => JSON.parse(String(c.opts.body)).variables.after),
    [null, "C1", null, null],
  );
  for (const { url, opts } of calls.slice(1)) {
    assert.ok(
      url === "https://" + SHOP_DOMAIN + "/admin/api/2026-07/graphql.json",
    );
    assert.equal(opts.redirect, "error");
    assert.ok(
      new Headers(opts.headers).get("X-Shopify-Access-Token") === credential,
    );
    assert.doesNotMatch(JSON.parse(String(opts.body)).query, /mutation/i);
  }
});
for (const [label, perm] of [
  ["vazio", []],
  ["incompleto", grants.slice(0, 2)],
  ["excessivo", [...grants, "write_orders"]],
] as const) {
  test("Recusa escopo " + label + " antes das coleções", async (t) => {
    const calls = stub(t, [scopes([...perm])]);
    await assert.rejects(sync(shop()), /escopos/);
    assert.equal(calls.length, 1);
  });
}
test("Escopos com erro GraphQL parcial não autorizam leituras", async (t) => {
  const calls = stub(t, [{ ...scopes(), errors: [{ message: "fixture" }] }]);
  await assert.rejects(sync(shop()), /GraphQL/);
  assert.equal(calls.length, 1);
});
test("Bloqueia cursores ausentes, ciclos e registros duplicados", async (t) => {
  for (const [rows, count] of [
    [[page("a", "")], 2],
    [[page("a", "C"), page("b", "C")], 3],
    [[page("a", "C"), page("a")], 3],
  ] as const) {
    const calls = stub(t, [scopes(), ...rows]);
    await assert.rejects(sync(shop()), /paginação/);
    assert.equal(calls.length, count);
    t.mock.restoreAll();
  }
});
test("Limite de cinco páginas recusa snapshot truncado", async (t) => {
  const calls = stub(t, [
    scopes(),
    ...Array.from({ length: 5 }, (_, i) => page("a" + i, "C" + i)),
  ]);
  await assert.rejects(sync(shop()), /250/);
  assert.equal(calls.length, 6);
});
test("Falha de autenticação não é repetida nem expõe resposta", async (t) => {
  const calls = stub(t, [
    Response.json({ error: "fixture privada" }, { status: 401 }),
  ]);
  await assert.rejects(
    sync({
      SHOP_DOMAIN,
      SHOP_CLIENT_ID: crypto.randomUUID(),
      SHOP_SECRET: crypto.randomUUID(),
    }),
    { message: "Shopify HTTP 401" },
  );
  assert.equal(calls.length, 1);
});
test("Sem token, não inicia GraphQL", async (t) => {
  const calls = stub(t, [{}]);
  await assert.rejects(
    sync({
      SHOP_DOMAIN,
      SHOP_CLIENT_ID: crypto.randomUUID(),
      SHOP_SECRET: crypto.randomUUID(),
    }),
    /Sem autorização/,
  );
  assert.equal(calls.length, 1);
});
test("429 longo interrompe sem bombardear a loja", async (t) => {
  const calls = stub(t, [
    scopes(),
    new Response(null, { status: 429, headers: { "Retry-After": "90" } }),
  ]);
  await assert.rejects(sync(shop()), /limite/i);
  assert.equal(calls.length, 2);
});
test("THROTTLED com HTTP 200 interrompe sem salvar página parcial", async (t) => {
  const calls = stub(t, [
    scopes(),
    { ...page("a"), errors: [{ extensions: { code: "THROTTLED" } }] },
  ]);
  await assert.rejects(sync(shop()), /limite/i);
  assert.equal(calls.length, 2);
});
test("Resposta truncada e falha de rede são sanitizadas", async (t) => {
  for (const broken of [new Response("{"), new Error("fixture privada")]) {
    stub(t, [scopes(), broken]);
    await assert.rejects(sync(shop()), {
      message: "Shopify indisponível ou resposta inválida",
    });
    t.mock.restoreAll();
  }
});
test("Pausa no meio da sincronização impede requisições seguintes", async (t) => {
  const calls = stub(t, [scopes(), page("p1", "C1")]);
  await assert.rejects(
    sync(shop(), async () => {
      if (calls.length >= 2) throw Error("Execução interrompida");
    }),
    /interrompida/,
  );
  assert.equal(calls.length, 2);
});

import test from "node:test";
import assert from "node:assert/strict";
import { openReader, VERSION, ready, access } from "../src/shopify.ts";
import {
  product,
  variant,
  location,
  level,
  page,
  shop,
  grants,
  scopes,
} from "./fixtures.ts";
const owned = () => ({
  SHOP_READ_ENABLED: "true",
  SHOP_DOMAIN: "example.myshopify.com",
  SHOP_CLIENT_ID: crypto.randomUUID(),
  SHOP_SECRET: crypto.randomUUID(),
});
function stub(sequence: any[]) {
  const calls: { url: string; opts: RequestInit }[] = [];
  const send = async (url: string, opts: RequestInit) => {
    calls.push({ url, opts });
    if (!sequence.length) throw Error("unexpected fixture request");
    const item = sequence.shift();
    if (item instanceof Error) throw item;
    return item instanceof Response ? item : Response.json(item);
  };
  return { calls, send };
}
test("Grant efêmero apenas no servidor, sem redirecionamento, renovado por lote", async () => {
  const credential = crypto.randomUUID();
  const { calls, send } = stub(
    Array.from({ length: 2 }, () => [
      { access_token: credential, expires_in: 86399 },
      scopes(),
      page([product(1)]),
    ]).flat(),
  );
  for (let i = 0; i < 2; i++) {
    const c = await openReader(owned(), undefined, send);
    const r = await c.page("products", i ? "C1" : null);
    assert.ok(!JSON.stringify([c, r]).includes(credential));
    assert.equal(r.rows[0].image, "https://example.invalid/sample");
  }
  assert.equal(calls.length, 6);
  for (const [i, { url, opts }] of calls.entries()) {
    assert.ok(!url.includes(credential));
    assert.equal(opts.redirect, "error");
    assert.equal(opts.method, "POST");
    assert.ok(opts.signal instanceof AbortSignal);
    const h = new Headers(opts.headers);
    if (i % 3 === 0) {
      assert.equal(
        url,
        "https://example.myshopify.com/admin/oauth/access_token",
      );
      assert.equal(h.get("content-type"), "application/x-www-form-urlencoded");
      assert.equal(
        new URLSearchParams(String(opts.body)).get("grant_type"),
        "client_credentials",
      );
    } else {
      assert.equal(
        url,
        "https://example.myshopify.com/admin/api/" + VERSION + "/graphql.json",
      );
      assert.ok(h.get("X-Shopify-Access-Token") === credential);
      const { query, variables } = JSON.parse(String(opts.body));
      assert.doesNotMatch(query, /mutation|orders|customer|address/i);
      if (i % 3 === 2) assert.equal(variables.after, i === 2 ? null : "C1");
    }
  }
});
for (const [label, list] of [
  ["vazio", []],
  ["sem estoque", ["read_products"]],
  ["sem catálogo", ["read_inventory"]],
  ["excessivo", [...grants, "write_products"]],
  ["fora do contrato", [...grants, "read_orders"]],
  ["duplicado", [...grants, "read_locations"]],
] as const) {
  test("Permissões recusadas • " + label, async () => {
    const { send, calls } = stub([scopes([...list])]);
    const c = await openReader(shop(), undefined, send);
    await assert.rejects(c.page("products", null), /escopos/);
    assert.equal(calls.length, 1);
    assert.deepEqual(c.policy.granted, [...new Set(list)].sort());
  });
}
test("Locais opcionais • ausência não autoriza localização nem invalida estoque agregado", async () => {
  const { send, calls } = stub([
    scopes(grants.slice(0, 2)),
    page([variant(1, true)], null, "productVariants"),
  ]);
  const c = await openReader(shop(), undefined, send);
  assert.deepEqual(c.policy.missing, ["read_locations"]);
  await assert.rejects(c.page("locations", null), /escopos/);
  await assert.rejects(c.page("levels", null, { item: "I1" }), /escopos/);
  const v = (await c.page("variants", null)).rows[0];
  assert.equal(v.inventoryQuantity, 4);
  assert.equal(v.inventoryPolicy, "DENY");
  assert.equal(calls.length, 2);
  assert.deepEqual(access([...grants, "write_inventory"]).extra, [
    "write_inventory",
  ]);
});
test("Escopos parciais com erro GraphQL bloqueiam a leitura", async () => {
  const { send, calls } = stub([
    { ...scopes(), errors: [{ message: "fixture" }] },
  ]);
  await assert.rejects(openReader(shop(), undefined, send), /GraphQL/);
  assert.equal(calls.length, 1);
});
test("Campos incompletos, cursor ausente ou repetido, ID duplicado ou item divergente", async () => {
  for (const [kind, data] of [
    ["products", page([{ id: "A" }])],
    ["products", page([product(1)], "")],
    ["products", page([product(1)], "C1")],
    ["products", page([product(1), product(1)])],
    [
      "variants",
      page([{ ...variant(1), price: null }], null, "productVariants"),
    ],
    [
      "variants",
      page(
        [{ ...variant(1), inventoryPolicy: undefined }],
        null,
        "productVariants",
      ),
    ],
    [
      "variants",
      page(
        [{ ...variant(1), inventoryPolicy: "UNKNOWN" }],
        null,
        "productVariants",
      ),
    ],
    ["locations", page([{ ...location, isActive: null }], null, "locations")],
    ["levels", page([{ ...level, quantities: [] }], null, "levels")],
    ["levels", page([level], null, "levels", "other")],
  ] as const) {
    const c = await openReader(shop(), undefined, stub([scopes(), data]).send);
    await assert.rejects(c.page(kind, "C1", { id: "L1" }), /GraphQL|paginação/);
  }
});
for (const code of [401, 403, 429, 503])
  test(
    "HTTP " + code + " interrompe sem repetir ou vazar conteúdo",
    async () => {
      const { send, calls } = stub([
        Response.json(
          { error: "DADO PRIVADO SINTÉTICO" },
          { status: code, headers: { "Retry-After": "90" } },
        ),
      ]);
      await assert.rejects(
        openReader(owned(), undefined, send),
        (err: any) =>
          !err.message.includes("PRIVADO") &&
          (code === 429
            ? err.wait === 90000
            : err.message.includes(String(code))),
      );
      assert.equal(calls.length, 1);
    },
  );
test("Grant sem token ou vencendo e OAuth externo expirado", async () => {
  for (const value of [
    {},
    { access_token: crypto.randomUUID(), expires_in: 1 },
  ])
    await assert.rejects(
      openReader(owned(), undefined, stub([value]).send),
      /Sem autorização/,
    );
  assert.equal(
    ready({ ...shop(), SHOP_TOKEN_EXPIRES_AT: new Date(0).toISOString() }),
    false,
  );
  assert.equal(ready({ ...shop(), SHOP_READ_ENABLED: undefined }), false);
});
test("HTTP 200 com THROTTLED, custo alto ou cota baixa", async () => {
  const result = page([product(1)]);
  for (const item of [
    { ...result, errors: [{ extensions: { code: "THROTTLED" } }] },
    { ...result, extensions: { cost: { actualQueryCost: 600 } } },
  ]) {
    const c = await openReader(shop(), undefined, stub([scopes(), item]).send);
    await assert.rejects(c.page("products", null), /limite/);
  }
  const { send, calls } = stub([
    {
      ...scopes(),
      extensions: {
        cost: {
          actualQueryCost: 1,
          throttleStatus: { currentlyAvailable: 10 },
        },
      },
    },
  ]);
  const c = await openReader(shop(), undefined, send);
  await assert.rejects(c.page("products", null), /lote/);
  assert.equal(calls.length, 1);
});
test("Timeout e resposta truncada são sanitizados", async () => {
  for (const broken of [
    new Response("{"),
    new DOMException("fixture privada", "TimeoutError"),
    new Error("fixture privada"),
  ]) {
    const c = await openReader(
      shop(),
      undefined,
      stub([scopes(), broken]).send,
    );
    await assert.rejects(c.page("products", null), {
      message: "Shopify indisponível ou resposta inválida",
    });
  }
});
test("Emergência impede a requisição seguinte", async () => {
  const { send, calls } = stub([scopes(), page([product(1)])]);
  const c = await openReader(
    shop(),
    async () => {
      if (calls.length) throw Error("Execução interrompida");
    },
    send,
  );
  await assert.rejects(c.page("products", null), /interrompida/);
  assert.equal(calls.length, 1);
});
test("Lote limitado a uma consulta de dados após os escopos", async () => {
  const { send, calls } = stub([scopes(), page([product(1)])]);
  const c = await openReader(shop(), undefined, send);
  await c.page("products", null);
  await assert.rejects(c.page("products", null), /lote/);
  assert.equal(calls.length, 2);
});
test("Erros na coleção • HTTP, acesso parcial, versão divergente e imagem inválida", async () => {
  for (const item of [
    ...[401, 403, 429].map((status) =>
      Response.json({ message: "TEST-PRIVATE" }, { status }),
    ),
    {
      ...page([product(1)]),
      errors: [
        { message: "TEST-PRIVATE", extensions: { code: "ACCESS_DENIED" } },
      ],
    },
    Response.json(page([product(1)]), {
      headers: { "x-shopify-api-version": "2025-01" },
    }),
    page([{ ...product(1), featuredMedia: { preview: {} } }]),
    page([
      {
        ...product(1),
        featuredMedia: {
          preview: { image: { url: "http://example.invalid" } },
        },
      },
    ]),
  ]) {
    const { send, calls } = stub([scopes(), item]);
    const c = await openReader(shop(), undefined, send);
    await assert.rejects(
      c.page("products", null),
      (err: Error) => !/PRIVATE/.test(err.message),
    );
    assert.equal(calls.length, 2);
  }
});
test("Comprometido desconhecido permanece nulo e sem rastreamento não implica estoque", async () => {
  for (const tracked of [true, false]) {
    const item = {
      ...level,
      item: { ...level.item, tracked },
      quantities: level.quantities.slice(0, 1),
    };
    const c = await openReader(
      shop(),
      undefined,
      stub([scopes(), page([item], null, "levels")]).send,
    );
    const r = await c.page("levels", null, location);
    assert.equal(r.rows[0].available, tracked ? 4 : null);
    assert.equal(r.rows[0].committed, null);
  }
});

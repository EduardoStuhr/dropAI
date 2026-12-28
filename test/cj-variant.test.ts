import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { manual, readiness } from "../src/agents/runtime.ts";
import { C4Failure, readVariant } from "../src/cj-variant.ts";
import { readCJ } from "../src/cj.ts";

let outbound = 0;
globalThis.fetch = async () => {
  outbound++;
  throw Error("Network denied");
};
test.after(() => assert.equal(outbound, 0));
const canary = randomUUID();
const row = {
  variantSku: "CJGJ1734054-Gray",
  vid: canary,
  variantWeight: 71,
  variantSellPrice: "3.14",
};
const other = {
  ...row,
  variantSku: "CJGJ1734054-gray",
  variantSellPrice: "9.99",
};
const good = {
  code: 200,
  result: true,
  message: canary,
  requestId: canary,
  data: [row],
};
const parse = (r: Response) =>
  readVariant(async () => r, new AbortController().signal);
const response = (patch: object = {}, status = 200) =>
  Response.json(
    { ...good, ...patch },
    { status, headers: { "X-Test": canary } },
  );
const rows = (...data: unknown[]) => response({ data });
async function refused(r: Response, pattern: RegExp) {
  await assert.rejects(parse(r), (err) => {
    assert.ok(err instanceof C4Failure);
    assert.ok(!err.message.includes(canary));
    assert.match(err.message, pattern);
    return true;
  });
}

test("05B.6 • exatamente uma C4 sem normalizar SKU nem devolver outras variantes", async () => {
  for (const data of [[row], [other, row], [row, other], [other, row, other]]) {
    const result = await parse(rows(...data));
    assert.equal(result.multiple, data.length > 1);
    assert.equal(result.fields.price, 314);
    assert.equal(result.fields.grams, 71);
  }
  await refused(response({ data: null }), /Lista esperada/);
  await refused(response({ data: row }), /Lista esperada/);
  await refused(rows(), /Lista vazia/);
  await refused(rows(other), /Sem SKU exato/);
  await refused(
    rows(other, { ...row, variantSku: row.variantSku + " " }),
    /Sem SKU exato · Várias variantes/,
  );
  await refused(rows(row, row), /SKU exato duplicado · Várias variantes/);
  await refused(rows(row, { ...row, vid: null }), /SKU exato duplicado/);
  for (const bad of [null, 1, [], {}, { variantSku: 1 }])
    await refused(rows(row, bad), /Formato de variante/);
});

test("05B.6 • vid seguro de 1 a 200 e peso inteiro em gramas", async () => {
  for (const size of [1, 64, 65, 200])
    assert.equal(
      (await parse(rows({ ...row, vid: "a".repeat(size) }))).fields.vid.length,
      size,
    );
  for (const vid of [
    "",
    null,
    undefined,
    123,
    ["x"],
    "a/b",
    "a\n",
    "a".repeat(201),
  ])
    await refused(rows({ ...row, vid }), /Identificador/);
  for (const variantWeight of [
    null,
    undefined,
    true,
    "30",
    0,
    -1,
    0.1,
    2 ** 53,
  ])
    await refused(rows({ ...row, variantWeight }), /Peso/);
  await refused(
    new Response(
      JSON.stringify(good).replace(
        '"variantWeight":71',
        '"variantWeight":71.00000000000000001',
      ),
    ),
    /Peso/,
  );
});

test("05B.6 • preços exatos, sem arredondar fração de centavo nem completar valor ausente", async () => {
  for (const [variantSellPrice, expected] of [
    [0.01, 1],
    [3, 300],
    ["3.1", 310],
    ["11.940000", 1194],
    ["9999999.99", 999999999],
  ]) {
    assert.equal(
      (await parse(rows({ ...row, variantSellPrice }))).fields.price,
      expected,
    );
  }
  for (const variantSellPrice of [
    0,
    null,
    undefined,
    false,
    {},
    [],
    1e8,
    "0.00",
    "",
    "-1",
    " 2",
    "1,5",
    "1e2",
    "01",
    "1.",
    "1.1-2.2",
    "1." + "0".repeat(200),
  ])
    await refused(
      rows({ ...row, variantSellPrice, variantSugSellPrice: 9 }),
      /Preço inválido/,
    );
  for (const price of ["0.001", "1.005", "3.1400000000000000001"]) {
    await refused(
      rows({ ...row, variantSellPrice: price }),
      /Fração de centavo/,
    );
    await refused(
      new Response(JSON.stringify(good).replace('"3.14"', price)),
      /Fração de centavo/,
    );
  }
});

test("05B.6 • HTTP e negócio por códigos permitidos, sem classificar pelo texto do provedor", async () => {
  for (const [code, label] of [
    [1600004, "Autorização da conta"],
    [1600014, "API suspensa"],
    [1600100, "Interface ou parâmetros"],
    [1600200, "Frequência excedida"],
    [1600201, "Cota esgotada"],
    [1600301, "Tempo esgotado na CJ"],
    [1602000, "Variante não encontrada"],
    [1602003, "Variante retirada"],
    [16900500, "Pontos insuficientes"],
  ]) {
    await refused(
      response({ code, message: "Success" }),
      new RegExp(label + " · HTTP 200 · CJ " + code + "$"),
    );
  }
  await refused(
    response({ code: 429, pointsInfo: { remaining: 1 } }, 429),
    /Pontos insuficientes · HTTP 429 · CJ 429/,
  );
  await refused(
    response({ code: 429, message: "Insufficient API points" }, 429),
    /Limite CJ · HTTP 429 · CJ 429/,
  );
  await refused(
    new Response(canary, { status: 429 }),
    /Limite HTTP · HTTP 429/,
  );
  await refused(
    new Response(null, { status: 401 }),
    /Autenticação recusada · HTTP 401/,
  );
  await refused(
    response({ code: 1600004 }, 403),
    /Acesso negado · HTTP 403 · CJ 1600004/,
  );
  await refused(response({}, 500), /Falha HTTP · HTTP 500 · CJ 200/);
  await refused(response({}, 206), /Falha HTTP · HTTP 206/);
  await refused(response({}, 418), /^C4 · Falha HTTP · CJ 200$/);
  await refused(
    response({ code: 987654321 }),
    /^C4 · Código CJ não reconhecido · HTTP 200$/,
  );
  await refused(
    new Response(null, { status: 302 }),
    /Redirecionamento recusado/,
  );
});

test("05B.6 • envelope contraditório, duplicidade, UTF-8, corpo vazio e limite em streaming", async () => {
  for (const patch of [
    { code: "200" },
    { code: null },
    { result: false },
    { result: 1 },
    { success: false },
    { success: "true" },
    { error: canary },
    { errors: [canary] },
    { errorCode: 401 },
  ])
    await refused(response(patch), /Envelope inválido/);
  for (const data of [
    canary,
    new Uint8Array([255]),
    JSON.stringify(good).replace('"code":200', '"code":401,"co\\u0064e":200'),
    JSON.stringify(good).replace(
      '"result":true',
      '"result":false,"result":true',
    ),
  ])
    await refused(new Response(data), /JSON inválido/);
  await refused(new Response(null), /sem corpo/);
  await refused(
    new Response("{}", { headers: { "content-length": "131073" } }),
    /128 KiB/,
  );
  const body = JSON.stringify(good).padEnd(131072, " ");
  assert.equal((await parse(new Response(body))).fields.price, 314);
  await refused(
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(body));
          c.enqueue(new Uint8Array([32]));
          c.close();
        },
      }),
    ),
    /128 KiB/,
  );
});

test("05B.6 • erro persistido no painel, 10 pontos mantidos e nenhum retry ou vazamento", async () => {
  for (const [failure, reason] of [
    [
      async () => response({ code: 1602000, result: false, data: null }),
      "Variante não encontrada · HTTP 200 · CJ 1602000",
    ],
    [async () => rows(), "Lista vazia · HTTP 200 · CJ 200"],
    [
      async () => {
        throw new DOMException(canary, "TimeoutError");
      },
      "Tempo esgotado",
    ],
    [
      async () => {
        throw Error(canary);
      },
      "Falha de transporte",
    ],
  ] as const) {
    const { env, db } = sandbox();
    env.CJ_DAILY_POINTS = env.CJ_REQUEST_POINTS = "10";
    const op = { op: "probeCJ", kind: "variant", id: randomUUID() };
    let calls = 0,
      exact = false;
    const send: typeof fetch = async (url, o) => {
      calls++;
      exact =
        url ===
          "https://developers.cjdropshipping.com/api2.0/v1/product/variant/query?variantSku=CJGJ1734054-Gray" &&
        o?.method === "GET" &&
        o?.redirect === "error" &&
        !!o.signal;
      return failure();
    };
    const run = (b = op, authorized = true) =>
      manual(env, b, authorized, () => "", send);
    assert.equal((await run(op, false)).status, 403);
    assert.equal((await run({ ...op, kind: "stock" })).status, 409);
    assert.equal(calls, 0);
    const result = await run();
    assert.equal(result.status, 409);
    const detail = "C4 · " + reason;
    assert.equal((await result.json()).error, detail);
    assert.ok(exact);
    assert.equal((await run()).status, 409);
    assert.equal((await run({ ...op, id: randomUUID() })).status, 409);
    assert.equal(calls, 1);
    const c = await readiness(env, true);
    assert.equal(c.cj.used, 10);
    assert.equal(c.cj.latest, null);
    assert.equal(c.checks.find((x) => x.service === "CJ")?.status, detail);
    const r = db.prepare("SELECT * FROM supplier_reads").all();
    assert.equal(r.length, 1);
    assert.equal(r[0].state, "failed");
    assert.equal(r[0].summary, null);
    assert.equal(r[0].points, 10);
    const snapshot = JSON.stringify([
      c,
      r,
      ...["activity", "provider_checks", "memory", "ledger", "tasks"].map((t) =>
        db.prepare("SELECT * FROM " + t).all(),
      ),
    ]);
    for (const s of [env.CJ_ACCESS_TOKEN, canary, "requestId", "X-Test"])
      assert.ok(!snapshot.includes(s));
    db.close();
  }
});

test("05B.6 • concorrência, pausa durante a leitura e ausência de cache parcial", async () => {
  const { env, db } = sandbox();
  env.CJ_DAILY_POINTS = env.CJ_REQUEST_POINTS = "10";
  let count = 0;
  const read = () =>
    readCJ(
      env,
      "variant",
      randomUUID(),
      async () => {
        count++;
        db.exec(
          `UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'`,
        );
        return rows(other, row);
      },
      true,
    );
  const r = await Promise.allSettled([read(), read()]);
  assert.ok(r.every((x) => x.status === "rejected"));
  assert.equal(count, 1);
  const data = db.prepare("SELECT * FROM supplier_reads").all();
  assert.equal(data.length, 1);
  assert.equal(data[0].points, 10);
  assert.equal(data[0].state, "failed");
  assert.equal(data[0].summary, null);
  db.close();
});

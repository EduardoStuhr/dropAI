import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyze, finance, validateFeed } from "../src/core.ts";
import { verifyWebhook, openReader, ready } from "../src/shopify.ts";
const p = { "Preço teste R$": 100, "Custo alvo R$": 25, "Frete R$": 10 };
const h = {
  "Preço ×": 1,
  "Produto ×": 1,
  "Frete ×": 1,
  "Tributos %": 0.1,
  "Gateway %": 0.05,
  "Shopify %": 0.02,
  "Devolução %": 0.03,
  "Embalagem R$": 1,
  "CAC R$": 14,
  "Fixos R$/mês": 100,
  "Dias de caixa": 15,
};
test("margem, giro, CAC sustentável e custos de IA", () => {
  const f = finance(p, h, 10, 20);
  assert.equal(f.mc, 30);
  assert.equal(f.profit, 180);
  assert.equal(f.cash, 315);
  assert.equal(f.max, 32);
  assert.equal(f.breakEven, 4);
});
test("custo ausente não vira zero", () =>
  assert.throws(() => finance({}, h, 1)));
test("sem equilíbrio com contribuição negativa", () =>
  assert.equal(finance(p, { ...h, "CAC R$": 90 }, 10).breakEven, null));
test("feed com custo negativo falha fechado", () =>
  assert.throws(() => validateFeed([{ id: "P99", kind: "stock", cost: -1 }])));
test("comparação de janelas do ATLAS", () => {
  const a = {
    kind: "demand",
    market: "Brasil",
    volume: 12,
    price: 50,
    date: "2020-01-02",
    id: "P99",
    sellers: 10,
  };
  const d = { Produtos: [{}], Projeções: [], Concorrentes: [] };
  const v = analyze("ATLAS", d, validateFeed([a]), [
    { ...a, volume: 10, sellers: 5, price: 100, date: "2020-01-01" },
  ]);
  assert.equal(v.items[0].saturação, "Possível saturação");
});
test("Shopify recusa domínio externo e escopo de escrita", async () => {
  assert.equal(
    ready({
      SHOP_READ_ENABLED: "true",
      SHOP_DOMAIN: "example.com",
      SHOP_TOKEN: crypto.randomUUID(),
      SHOP_TOKEN_EXPIRES_AT: new Date(Date.now() + 3600000).toISOString(),
    }),
    false,
  );
  const old = global.fetch;
  try {
    global.fetch = async () =>
      Response.json({
        data: {
          currentAppInstallation: {
            accessScopes: [{ handle: "write_orders" }],
          },
        },
      });
    await assert.rejects(
      openReader({
        SHOP_READ_ENABLED: "true",
        SHOP_DOMAIN: "example.myshopify.com",
        SHOP_TOKEN: crypto.randomUUID(),
        SHOP_TOKEN_EXPIRES_AT: new Date(Date.now() + 3600000).toISOString(),
      }).then((c) => c.page("products", null)),
      /escopos/,
    );
  } finally {
    global.fetch = old;
  }
});
test("assinatura de webhook depende dos bytes exatos", async () => {
  const raw = new TextEncoder().encode("fixture");
  const secret = crypto.randomUUID();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.sign("HMAC", key, raw)),
    ),
  );
  assert.equal(await verifyWebhook(raw.buffer, sig, secret), true);
  raw[0]++;
  assert.equal(await verifyWebhook(raw.buffer, sig, secret), false);
});
const file = process.env.STUDY;
test("reconciliar as projeções privadas", { skip: !file }, () => {
  const d = JSON.parse(readFileSync(file!, "utf8")).dados;
  assert.equal(d.Projeções.length, 150);
  for (const a of d.Projeções) {
    const b = finance(
      d.Piloto.find((r: any) => r.ID === a.ID),
      d.Hipóteses.find((r: any) => r.Cenário === a.Cenário),
      a.Pedidos,
    );
    for (const [v, k] of [
      [b.profit, "Líquido¹ R$"],
      [b.mc, "MC unit. R$"],
      [b.cash, "Giro R$"],
      [b.max, "CAC teto² R$"],
    ] as const)
      assert.ok(Math.abs(v - a[k]) < 1e-5);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { c7LaunchMaps } from "../src/operations/c7-catalog.ts";
import { parseC7Json } from "../src/operations/c7-parse.ts";
import {
  alertsForOffer,
  describeFetchError,
  observeC7,
} from "../src/operations/c7-check.ts";
import kit from "./fixtures/c7/kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa.payload.ts";
import linha from "./fixtures/c7/linha-multifilamento-dyneema-1-5mm-100-metros.payload.ts";
import lum from "./fixtures/c7/luminaria-de-mesa-led-grampo-regulavel-360-p-leitura.payload.ts";

const payloads: Record<string, unknown> = {
  "kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa": kit,
  "linha-multifilamento-dyneema-1-5mm-100-metros": linha,
  "luminaria-de-mesa-led-grampo-regulavel-360-p-leitura": lum,
};

// Reproduces the C7 storefront seen from a Cloudflare Worker: the product HTML
// answers 403 unless a browser User-Agent is sent; the public JSON answers 200.
function c7Like(): { send: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const send = (async (url: unknown, init?: RequestInit) => {
    const href = String(url);
    calls.push(href);
    const slug = href.split("/").pop()!;
    if (href.includes("/api/products/")) return Response.json(payloads[slug]);
    const ua = new Headers(init?.headers).get("user-agent") ?? "";
    if (!/Mozilla\/5\.0/.test(ua))
      return Response.json({ error: "Acesso não permitido" }, { status: 403 });
    return new Response("<html><body>Carregando produto…</body></html>");
  }) as typeof fetch;
  return { send, calls };
}

test("C7 • JSON público é lido mesmo quando o HTML do produto responde 403", async () => {
  const expected: Record<string, number> = {
    "KIT-0924-3000": 3500,
    "LINHA-MULTIFILAMENTO-DYNEEMA": 3600,
    "LUM-2229-0787": 3000,
  };
  for (const map of c7LaunchMaps) {
    const { send, calls } = c7Like();
    const offer = await observeC7(map, send);
    assert.equal(offer.parseOk, true, map.sku);
    assert.equal(offer.source, "json");
    assert.equal(offer.inStock, true);
    assert.equal(offer.dropshipPriceCents, expected[map.sku]);
    assert.ok(calls[0].includes("/api/products/"));
    assert.equal(calls.length, 1);
  }
});

test("C7 • falha registra status HTTP, timeout, redirect e rede no motivo", async () => {
  const map = c7LaunchMaps[2];
  const both403 = (async () =>
    Response.json({ error: "Acesso não permitido" }, { status: 403 })) as typeof fetch;
  const a = await observeC7(map, both403);
  assert.equal(a.parseOk, false);
  assert.equal(a.reason, "FALHA_LEITURA:JSON_HTTP_403;HTML_HTTP_403");
  assert.ok(alertsForOffer(map, a).some((x) => x.code === "C7_PARSE"));

  const timeout = (async () => {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  }) as typeof fetch;
  assert.equal((await observeC7(map, timeout)).reason, "FALHA_LEITURA:JSON_TIMEOUT;HTML_TIMEOUT");

  const redirect = (async () => {
    throw new TypeError("unexpected redirect");
  }) as typeof fetch;
  assert.equal(
    (await observeC7(map, redirect)).reason,
    "FALHA_LEITURA:JSON_REDIRECT_RECUSADO;HTML_REDIRECT_RECUSADO",
  );
  assert.equal(describeFetchError(new TypeError("fetch failed")), "ERRO_REDE");

  // JSON blocked, HTML reachable with browser UA but only a shell.
  const jsonDown = (async (url: unknown, init?: RequestInit) => {
    if (String(url).includes("/api/products/")) return new Response("x", { status: 503 });
    const ua = new Headers(init?.headers).get("user-agent") ?? "";
    assert.match(ua, /Mozilla\/5\.0/);
    return new Response("<html><body>Carregando produto… aguarde um instante</body></html>");
  }) as typeof fetch;
  assert.equal(
    (await observeC7(map, jsonDown)).reason,
    "FALHA_LEITURA:JSON_HTTP_503;HTML_HTML_SHELL",
  );
});

test("C7 • preço dropshipping vem do tier, e mudança de preço e estoque não controlado geram alerta", () => {
  const tiered = parseC7Json({
    price: 30,
    active: true,
    manageStock: true,
    stock: 10,
    variants: [
      { name: "Cor", value: "Cinza", tier: "DROPSHIPPING", price: 35 },
      { name: "Cor", value: "Cinza", tier: "ATACADO", price: 31 },
    ],
  });
  assert.equal(tiered.dropshipPriceCents, 3500);

  const changed = alertsForOffer(c7LaunchMaps[2], {
    ...tiered,
    dropshipPriceCents: 2900,
  });
  assert.ok(changed.some((a) => a.code === "C7_PRECO_MUDOU"));
  assert.ok(!changed.some((a) => a.code === "C7_CUSTO_SUBIU"));

  const same = alertsForOffer(c7LaunchMaps[2], parseC7Json(lum));
  assert.deepEqual(same, []);

  const dy = parseC7Json(linha);
  assert.equal(dy.stockControlled, false);
  assert.equal(dy.stockUnits, -3);
  assert.deepEqual(
    alertsForOffer(c7LaunchMaps[1], dy).map((a) => a.code),
    ["C7_ESTOQUE_NAO_CONTROLADO"],
  );

  const oos = alertsForOffer(c7LaunchMaps[0], {
    ...parseC7Json(kit),
    inStock: false,
    stockUnits: 0,
  });
  assert.ok(oos.some((a) => a.code === "C7_SEM_ESTOQUE"));
});

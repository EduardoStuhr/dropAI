import { CJError, cjJSON, root } from "../cj.ts";
import type { Row } from "../core.ts";
export const day = 86400000;
export const ttl = 900000;
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export class SourceError extends Error {}
export function check(
  x: unknown,
  msg = "Contrato de fonte inválido",
): asserts x {
  if (!x) throw new SourceError(msg);
}
export function exact(x: Row, keys: string[]) {
  check(
    x &&
      typeof x === "object" &&
      !Array.isArray(x) &&
      Object.keys(x).length === keys.length &&
      keys.every((k) => Object.hasOwn(x, k)),
  );
}
function decimal(v: unknown, digits: number) {
  check(
    (typeof v === "number" || typeof v === "string") &&
      new RegExp("^\\d{1,7}(?:\\.\\d{1," + digits + "})?$").test(String(v)),
  );
  const [w, f = ""] = String(v).split(".");
  return Number(w + f.padEnd(digits, "0"));
}
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const br = (ms: number) => iso(ms).split("-").reverse().join("/");
// Fixed daily series 1, up to seven calendar days. Never take a date or URL from the caller.
export async function fxRead(now: number, send: typeof fetch) {
  const today = now - 3 * 3600000;
  const params = new URLSearchParams({
    formato: "json",
    dataInicial: br(today - 6 * day),
    dataFinal: br(today),
  });
  const response = await send(
    "https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?" + params,
    {
      redirect: "error",
      signal: AbortSignal.timeout(7000),
      credentials: "omit",
      headers: { Accept: "application/json" },
    },
  );
  check(
    response.status === 200 &&
      !response.redirected &&
      response.body &&
      /^application\/json(?:;|$)/i.test(
        response.headers.get("content-type") || "",
      ),
    "BCB indisponível ou resposta incompatível",
  );
  const reader = response.body.getReader(),
    bytes = new Uint8Array(8192);
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      check(n + value.length <= bytes.length);
      bytes.set(value, n);
      n += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const items = JSON.parse(
    new TextDecoder("utf8", { fatal: true }).decode(bytes.subarray(0, n)),
  );
  check(Array.isArray(items) && items.length <= 7);
  check(items.length, "Sem boletim no período");
  let previous = 0,
    rate = 0;
  for (const item of items) {
    exact(item, ["data", "valor"]);
    check(
      typeof item.data === "string" && /^\d\d\/\d\d\/\d{4}$/.test(item.data),
    );
    const date = Date.parse(
      item.data.split("/").reverse().join("-") + "T00:00:00-03:00",
    );
    check(
      Number.isSafeInteger(date) &&
        br(date) === item.data &&
        date > previous &&
        date <= now &&
        date > now - 7 * day,
    );
    previous = date;
    rate = decimal(item.valor, 4);
    check(rate > 0 && rate < 1000000);
  }
  check(now - previous < 4 * day, "Boletim BCB desatualizado");
  return { date: iso(previous), rate };
}
export function stockData(data: unknown, vid: string) {
  check(Array.isArray(data) && data.length <= 80);
  const warehouses: Row[] = [];
  for (const x of data) {
    check(
      x?.vid === vid &&
        typeof x.countryCode === "string" &&
        /^[A-Z]{2}$/.test(x.countryCode),
    );
    if (x.countryCode !== "CN") continue;
    check(
      ["number", "string"].includes(typeof x.areaId) &&
        /^[1-9]\d{0,8}$/.test(String(x.areaId)) &&
        Number.isSafeInteger(x.totalInventoryNum) &&
        x.totalInventoryNum >= 0 &&
        x.totalInventoryNum <= 2147483647,
    );
    check(!warehouses.some((w) => w.area === String(x.areaId)));
    warehouses.push({ area: String(x.areaId), units: x.totalInventoryNum });
  }
  check(warehouses.length > 0, "Sem observação de estoque na China");
  return { warehouses };
}
export function freightData(data: unknown) {
  check(Array.isArray(data) && data.length <= 100);
  check(data.length, "Sem modalidade retornada");
  const prices = data.map((x) => {
    check(
      x &&
        typeof x === "object" &&
        (!Object.hasOwn(x, "currency") || x.currency === "USD"),
    );
    if (Object.hasOwn(x, "currencyCode")) check(x.currencyCode === "USD");
    return decimal(x.logisticPrice, 2);
  });
  return {
    options: prices.length,
    low: Math.min(...prices),
    high: Math.max(...prices),
  };
}
export type Logistics = "stock" | "freight";
export async function logisticsRequest(
  kind: Logistics,
  vid: string,
  token: string,
  send: typeof fetch,
) {
  check(
    /^[A-Za-z0-9_-]{1,200}$/.test(vid) && ["stock", "freight"].includes(kind),
  );
  const ship = kind === "freight";
  const path = ship
    ? "logistic/freightCalculate"
    : "product/stock/queryByVid?vid=" + encodeURIComponent(vid);
  const r = await send(root + path, {
    method: ship ? "POST" : "GET",
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(8000),
    headers: { "CJ-Access-Token": token, "Content-Type": "application/json" },
    body: ship
      ? JSON.stringify({
          startCountryCode: "CN",
          endCountryCode: "BR",
          products: [{ vid, quantity: 1 }],
        })
      : undefined,
  });
  // No provider messages or arbitrary fields leave this boundary.
  const data = await cjJSON(r, 131072).catch((err) => {
    throw new SourceError(
      err instanceof CJError ? err.message : "Resposta CJ indisponível",
    );
  });
  return ship ? freightData(data) : stockData(data, vid);
}

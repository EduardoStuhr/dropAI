// Variant contract. Only the adapter receives vid. Diagnostics use closed labels and codes.
export const c4Sku = "CJGJ1734054-Gray";
const maxBytes = 131072;
const httpCodes = new Set([
  200, 204, 206, 301, 302, 307, 308, 400, 401, 403, 404, 408, 409, 413, 422,
  429, 500, 502, 503, 504,
]);
// CJ global error appendix and points rules. 1600100 has conflicting descriptions.
const business = new Map<number, string>([
  [200, "Sucesso"],
  [401, "Autenticação recusada"],
  [403, "Acesso negado"],
  [429, "Limite CJ"],
  [1600000, "Serviço ocupado"],
  [1600001, "Credencial inválida"],
  [1600002, "Credencial ausente"],
  [1600004, "Autorização da conta"],
  [1600005, "Credencial inválida"],
  [1600006, "Conta indisponível"],
  [1600007, "Vínculo da conta"],
  [1600008, "Autorização da conta"],
  [1600014, "API suspensa"],
  [1600100, "Interface ou parâmetros"],
  [1600101, "Interface ausente"],
  [1600200, "Frequência excedida"],
  [1600201, "Cota esgotada"],
  [1600300, "Parâmetros recusados"],
  [1600301, "Tempo esgotado na CJ"],
  [1601000, "Conta indisponível"],
  [1602000, "Variante não encontrada"],
  [1602001, "Produto não encontrado"],
  [1602002, "Produto retirado"],
  [1602003, "Variante retirada"],
  [16900500, "Pontos insuficientes"],
]);
const failures = {
  network: "Falha de transporte",
  timeout: "Tempo esgotado",
  redirect: "Redirecionamento recusado",
  http: "Falha HTTP",
  unauthorized: "Autenticação recusada",
  forbidden: "Acesso negado",
  limit: "Limite HTTP",
  points: "Pontos insuficientes",
  size: "Resposta acima de 128 KiB",
  body: "Resposta sem corpo",
  json: "JSON inválido ou ambíguo",
  envelope: "Envelope inválido",
  business: "Erro CJ",
  unknown: "Código CJ não reconhecido",
  data: "Lista esperada",
  empty: "Lista vazia",
  item: "Formato de variante inválido",
  missing: "Sem SKU exato",
  duplicate: "SKU exato duplicado",
  vid: "Identificador de variante inválido",
  weight: "Peso inválido",
  price: "Preço inválido",
  precision: "Fração de centavo USD",
} as const;
type Reason = keyof typeof failures;
export class C4Failure extends Error {
  constructor(reason: Reason, http?: number, code?: number, multiple = false) {
    const label =
      reason === "business" && code ? business.get(code) : undefined;
    super(
      [
        "C4",
        label ?? failures[reason],
        multiple ? "Várias variantes" : null,
        http && httpCodes.has(http) ? "HTTP " + http : null,
        code && business.has(code) ? "CJ " + code : null,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
}
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
function httpReason(status: number): Reason {
  switch (status) {
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 429:
      return "limit";
    case 408:
    case 504:
      return "timeout";
    default:
      return "http";
  }
}

// JSON.parse validates syntax. Reject duplicate member names (including escaped aliases)
// rather than letting the last code, result, SKU or price silently replace an earlier one.
function parse(text: string) {
  const keys: Set<string>[] = [];
  for (const [part, colon] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/g)) {
    if (part === "{") keys.push(new Set());
    else if (part === "}") keys.pop();
    else if (colon) {
      const field = JSON.parse(part.slice(0, -colon.length)),
        current = keys.at(-1);
      if (!current || current.has(field)) throw Error();
      current.add(field);
    }
  }
  return JSON.parse(
    text,
    (key: string, value: unknown, ctx?: { source?: string }) => {
      // Keep decimal literals exact, even when JS would round to a whole cent.
      if (typeof value === "number") {
        const raw = ctx?.source;
        if (key === "variantSellPrice") return raw ?? null;
        if (key === "variantWeight" || key === "code")
          return raw && /^\d+(?:\.0+)?$/.test(raw) ? value : null;
      }
      return value;
    },
  );
}

async function bounded(response: Response) {
  const status = response.status;
  const reject = (why: Reason): never => {
    throw new C4Failure(status === 200 ? why : httpReason(status), status);
  };
  if (!response.body) return reject("body");
  if (Number(response.headers.get("content-length")) > maxBytes) {
    void response.body.cancel().catch(() => {});
    return reject("size");
  }
  const reader = response.body.getReader(),
    bytes = new Uint8Array(maxBytes);
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (n + value.length > maxBytes) return reject("size");
      bytes.set(value, n);
      n += value.length;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  if (!n) return reject("body");
  try {
    return parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, n)),
    );
  } catch {
    return reject("json");
  }
}

export async function readVariant(
  request: () => Promise<Response>,
  signal: AbortSignal,
) {
  let status: number | undefined,
    code: number | undefined,
    multiple = false;
  const fail = (reason: Reason): never => {
    throw new C4Failure(reason, status, code, multiple);
  };
  try {
    const response = await request();
    status = response.status;
    if (response.redirected || (status >= 300 && status < 400))
      return fail("redirect");
    const envelope: unknown = await bounded(response);
    if (signal.aborted) return fail("timeout");
    if (!object(envelope))
      return fail(status === 200 ? "envelope" : httpReason(status));
    const raw = envelope.code;
    code = typeof raw === "number" && business.has(raw) ? raw : undefined;
    if (status === 401 || status === 403) return fail(httpReason(status));
    if (code === 429 && object(envelope.pointsInfo)) {
      const left = envelope.pointsInfo.remaining;
      if (
        typeof left === "number" &&
        Number.isSafeInteger(left) &&
        left >= 0 &&
        left < 10
      )
        return fail("points");
    }
    if (code && code !== 200) return fail("business");
    if (status !== 200) return fail(httpReason(status));
    if (typeof raw !== "number" || !Number.isSafeInteger(raw))
      return fail("envelope");
    if (!code) return fail("unknown");
    if (
      envelope.result !== true ||
      ("success" in envelope && envelope.success !== true) ||
      envelope.error != null ||
      envelope.errors != null ||
      envelope.errorCode != null
    )
      return fail("envelope");
    const data = envelope.data;
    if (!Array.isArray(data)) return fail("data");
    if (!data.length) return fail("empty");
    multiple = data.length > 1;
    let match: Record<string, unknown> | undefined;
    for (const row of data) {
      if (
        !object(row) ||
        typeof row.variantSku !== "string" ||
        !row.variantSku ||
        row.variantSku.length > 200
      )
        return fail("item");
      if (row.variantSku !== c4Sku) continue;
      if (match) return fail("duplicate");
      match = row;
    }
    if (!match) return fail("missing");
    const { vid, variantWeight: grams, variantSellPrice: price } = match;
    if (typeof vid !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(vid))
      return fail("vid");
    if (typeof grams !== "number" || !Number.isSafeInteger(grams) || grams <= 0)
      return fail("weight");
    if (
      typeof price !== "string" ||
      price.length > 200 ||
      !/^(?:0|[1-9]\d{0,6})(?:\.\d+)?$/.test(price)
    )
      return fail("price");
    const [units, frac = ""] = price.split(".");
    if (/[1-9]/.test(frac.slice(2))) return fail("precision");
    const cents = Number(units) * 100 + Number(frac.slice(0, 2).padEnd(2, "0"));
    if (!cents) return fail("price");
    return { fields: { vid, grams, price: cents }, multiple };
  } catch (err) {
    if (signal.aborted || (err instanceof Error && err.name === "TimeoutError"))
      return fail("timeout");
    if (err instanceof C4Failure) throw err;
    return fail("network");
  }
}

// Route diagnostic only. Never return a product, identifiers, prices or provider text.
export const detailScope = "diagnostic:product-query:v1";
export const detailResults = {
  match: "HTTP 200 · CJ 200 · SKU exato em variants • somente rota",
  params: "HTTP 400 · CJ 1600300 · parâmetros recusados",
  parameters: "CJ 1600300 · parâmetros recusados",
  auth: "HTTP 401/403 · acesso recusado",
  quota: "Limite de pontos ou frequência",
  transport: "Falha de transporte",
  timeout: "Tempo esgotado",
  envelope: "Resposta inválida ou acima do limite",
  provider: "Falha HTTP ou de negócio",
  missing: "Sem SKU exato em variants",
  duplicate: "SKU exato duplicado",
  interrupted: "Interrompida • conferir estado",
} as const;
export type DetailResult = keyof typeof detailResults;
export async function detailCheck(
  request: () => Promise<Response>,
  signal: AbortSignal,
): Promise<DetailResult> {
  try {
    const response = await request();
    if (response.redirected || [401, 403].includes(response.status))
      return "auth";
    if (response.status === 429) return "quota";
    const x: unknown = await bounded(response);
    if (signal.aborted) return "timeout";
    if (!object(x)) return "envelope";
    if (x.code === 1600300)
      return response.status === 400 ? "params" : "parameters";
    if (
      [429, 16900500, 1600200, 1600201].includes(
        Number.isSafeInteger(x.code) ? (x.code as number) : -1,
      )
    )
      return "quota";
    if (response.status !== 200 || x.code !== 200 || x.result !== true)
      return "provider";
    if (
      ("success" in x && x.success !== true) ||
      x.error != null ||
      x.errors != null ||
      x.errorCode != null ||
      !object(x.data)
    )
      return "envelope";
    const items = x.data.variants;
    if (!Array.isArray(items) || items.length > 200) return "envelope";
    let matches = 0;
    for (const v of items) {
      if (
        !object(v) ||
        typeof v.variantSku !== "string" ||
        !v.variantSku.length ||
        v.variantSku.length > 200 ||
        v.variantSku.trim() !== v.variantSku
      )
        return "envelope";
      if (v.variantSku === c4Sku) matches++;
    }
    return matches === 1 ? "match" : matches ? "duplicate" : "missing";
  } catch (error) {
    if (
      signal.aborted ||
      (error instanceof Error && error.name === "TimeoutError")
    )
      return "timeout";
    return error instanceof C4Failure ? "envelope" : "transport";
  }
}

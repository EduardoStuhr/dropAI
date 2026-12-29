// Gubo test-mode transport, deliberately no order, payment, wallet, shipping,
// tax registration, SKU-link mutation or arbitrary endpoint. No stored payload.
import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { check, exact, uuid } from "../sources/readers.ts";
export type GuboBindings = {
  DB: D1Database;
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
  GUBO_SANDBOX_ENABLED?: string;
  GUBO_SCOPE_CONFIRMED?: string;
  GUBO_TEST_API_KEY?: string;
};
const root = "https://api.gubo.com.br/v1";
const testCEP = "00000-100";
const cap = 128 * 1024;
export const guboConfigured = (e: GuboBindings) =>
  e.AGENT_ENV === "qa" &&
  e.QA_ACCESS_AUTH_ENABLED === "true" &&
  e.GUBO_SANDBOX_ENABLED === "true" &&
  e.GUBO_SCOPE_CONFIRMED === "true" &&
  typeof e.GUBO_TEST_API_KEY === "string" &&
  /^gubo_test_[A-Za-z0-9_-]{16,256}$/.test(e.GUBO_TEST_API_KEY);
export function guboStatus(e: GuboBindings) {
  return {
    configured: guboConfigured(e),
    connected: false,
    verified: false,
    mode: "Apenas sandbox",
    source: "Gubo API v1",
    current: null,
    production: false,
    transaction: false,
    tax: false,
    contract: false,
    automatic: false,
    verdict: "NO-GO",
  };
}
const safeCode = (x: unknown): x is string =>
  typeof x === "string" &&
  /^[A-Za-z0-9_-]{1,64}$/.test(x) &&
  !/\d{7,}|gubo_(?:test|live)_|(?:sk-|ghp_)/i.test(x);
// The standard SKU is product-color-size (Gubo catalog contract).
// The observed provider size ÚNICO is exactly NFC and uppercase. Do not
// admit general Unicode letters, combining marks or normalized substitutes.
function safeStandardSku(v: Row) {
  if (
    !safeCode(v.produto) ||
    !safeCode(v.cor?.codigo) ||
    !(safeCode(v.tamanho) || v.tamanho === "ÚNICO") ||
    typeof v.sku_padrao !== "string" ||
    v.sku_padrao !== [v.produto, v.cor.codigo, v.tamanho].join("-")
  )
    return false;
  // Validate all original ASCII components and the total 64-char limit,
  // digit-run and secret patterns; the one observed literal has equal length.
  // The substitution is validation only, never transport or display.
  const checked =
    v.tamanho === "ÚNICO"
      ? v.sku_padrao.slice(0, -"ÚNICO".length) + "UNICO"
      : v.sku_padrao;
  return (
    safeCode(checked) &&
    v.sku_padrao === v.sku_padrao.normalize("NFC") &&
    (v.sku === v.sku_padrao || safeCode(v.sku))
  );
}
const cents = (x: unknown): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x > 0 && x <= 100000000;
async function body(res: Response) {
  check(
    !res.redirected &&
      res.headers.get("Gubo-Modo") === "teste" &&
      /^application\/json(?:;|$)/i.test(
        res.headers.get("content-type") || "",
      ) &&
      res.body &&
      Number(res.headers.get("content-length") || 0) <= cap,
  );
  const buffer = new Uint8Array(cap),
    reader = res.body.getReader();
  let n = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      check(n + value.byteLength <= cap);
      buffer.set(value, n);
      n += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const v = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, n)),
  );
  check(v && typeof v === "object" && !Array.isArray(v));
  return v;
}
// Only fields required for test-mode verification and fixed catalog/freight
// contract are parsed. Never return connection name, key suffix, raw body,
// errors, IDs, custom bound SKU, links, arbitrary text, address or customer.
function catalog(data: Row) {
  check(
    data.objeto === "lista" &&
      Array.isArray(data.dados) &&
      data.dados.length <= 10 &&
      typeof data.tem_mais === "boolean" &&
      (data.tem_mais
        ? data.dados.length === 10 &&
          typeof data.proximo_cursor === "string" &&
          data.proximo_cursor.length > 0 &&
          data.proximo_cursor.length <= 1024
        : data.proximo_cursor === null),
  );
  const used = new Set<string>();
  const known = [
    "produto_inativo",
    "cor_nao_liberada",
    "tamanho_fora_de_linha",
    "variante_pausada",
  ];
  return data.dados.map((v: Row) => {
    check(
      v.objeto === "variante" &&
        safeStandardSku(v) &&
        !used.has(v.sku_padrao.toUpperCase()) &&
        typeof v.disponivel === "boolean" &&
        (v.disponivel
          ? v.motivo_indisponivel === null && cents(v.preco_unitario_centavos)
          : known.includes(v.motivo_indisponivel) &&
            (v.preco_unitario_centavos === null ||
              cents(v.preco_unitario_centavos))),
    );
    used.add(v.sku_padrao.toUpperCase());
    return {
      standardSku: v.sku_padrao,
      boundSku: v.sku,
      product: v.produto,
      color: v.cor.codigo,
      size: v.tamanho,
      available: v.disponivel,
      referenceCents: v.preco_unitario_centavos,
      reason: v.motivo_indisponivel,
    };
  });
}
async function run(
  e: GuboBindings,
  scenario: string,
  guard: () => Promise<void>,
  send: typeof fetch,
) {
  // URLs are closed constants; never follow Location, pagination or model/user URLs.
  async function request(
    path: "/conexao" | "/catalogo/variantes?limite=10" | "/fretes/cotacoes",
    data?: Row,
  ) {
    await guard();
    check(path === "/fretes/cotacoes" ? data : data === undefined);
    const res = await send(root + path, {
      method: data ? "POST" : "GET",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + e.GUBO_TEST_API_KEY,
        Accept: "application/json",
        ...(data ? { "Content-Type": "application/json" } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
      signal: AbortSignal.timeout(15000),
    });
    await guard();
    check(res.headers.get("Gubo-Modo") === "teste");
    check(
      path === "/fretes/cotacoes"
        ? [201, 202].includes(res.status)
        : res.status === 200,
    );
    const result = await body(res);
    await guard();
    check(
      !result.erro ||
        (path === "/fretes/cotacoes" &&
          res.status === 202 &&
          result.situacao === "pendente"),
    );
    return { status: res.status, data: result };
  }
  const { data: connection } = await request("/conexao");
  const scopes = connection.chave?.escopos;
  check(
    connection.objeto === "conexao" &&
      connection.modo === "teste" &&
      connection.situacao === "ativa" &&
      ["automatico", "aguardar"].includes(connection.pagamento) &&
      typeof connection.chave?.prefixo === "string" &&
      connection.chave.prefixo.startsWith("gubo_test_") &&
      e.GUBO_TEST_API_KEY!.startsWith(connection.chave.prefixo) &&
      (connection.chave.expira_em === null ||
        (typeof connection.chave.expira_em === "string" &&
          Date.parse(connection.chave.expira_em) > Date.now() + 30000)) &&
      Array.isArray(scopes) &&
      scopes.length >= 1 &&
      scopes.length <= 2 &&
      new Set(scopes).size === scopes.length &&
      scopes.includes("catalogo:ler") &&
      scopes.every(
        (x: unknown) => x === "catalogo:ler" || x === "fretes:cotar",
      ) &&
      (scenario === "catalog" || scopes.includes("fretes:cotar")),
  );
  const { data } = await request("/catalogo/variantes?limite=10");
  const entries = catalog(data);
  let quote: Row | null = null;
  if (scenario === "freight_unavailable") {
    const v = entries.find((x: Row) => x.available);
    if (!v)
      quote = {
        status: "Sem variante disponível para exercício",
        simulated: null,
        options: null,
      };
    else {
      // Provider's documented reserved scenario; no actual recipient or real CEP,
      // freight only; no positive freight, production or delivery simulation here.
      const reply = await request("/fretes/cotacoes", {
        cep: testCEP,
        itens: [{ sku: v.standardSku, quantidade: 1 }],
        entrega: { preferencia: "mais_barata" },
      });
      const q = reply.data;
      check(
        q.objeto === "cotacao_frete" &&
          q.cep === testCEP &&
          q.simulada === true &&
          Array.isArray(q.itens) &&
          q.itens.length === 1 &&
          [v.standardSku, v.boundSku].includes(q.itens[0].sku) &&
          q.itens[0].produto === v.product &&
          q.itens[0].cor === v.color &&
          q.itens[0].tamanho === v.size &&
          q.itens[0].quantidade === 1 &&
          q.entrega?.preferencia === "mais_barata",
      );
      if (reply.status === 202) {
        check(q.situacao === "pendente");
        quote = {
          status: "Pendente · sem polling",
          simulated: true,
          options: null,
        };
      } else {
        check(
          q.situacao === "pronta" &&
            typeof q.valida_ate === "string" &&
            Date.parse(q.valida_ate) > Date.now() &&
            Date.parse(q.valida_ate) <= Date.now() + 31 * 60000 &&
            Array.isArray(q.opcoes) &&
            q.opcoes.length === 0 &&
            q.escolha === null &&
            q.sem_escolha?.codigo === "frete_indisponivel" &&
            q.erro === null,
        );
        quote = {
          status: "Frete indisponível · cenário documentado",
          simulated: true,
          options: 0,
        };
      }
    }
  }
  await guard();
  return {
    mode: "Sandbox Gubo",
    source: "Gubo API v1 · consulta pontual em modo teste",
    observedAt: Date.now(),
    connected: true,
    verifiedTestMode: true,
    catalog: {
      rows: entries.map(({ boundSku, ...safe }: Row) => safe),
      more: data.tem_mais,
      source: "Catálogo da própria marca em modo teste; preço de referência",
      stockUnits: null,
      reservationVerified: false,
      commercialEvidence: false,
    },
    quote,
    providerCalls:
      scenario === "catalog" || !entries.some((v: Row) => v.available) ? 2 : 3,
    production: false,
    transaction: false,
    tax: false,
    contract: false,
    purchase: false,
    supplierOrder: false,
    dispatch: false,
    revenue: false,
    verdict: "NO-GO",
  };
}
const reply = (value: Row, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export async function guboRead(
  e: GuboBindings,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Sandbox exclusivo do titular no QA." }, 403);
  try {
    exact(b, ["op", "id", "confirmation", "scenario"]);
    check(
      b.op === "guboRead" &&
        uuid.test(b.id) &&
        typeof b.id === "string" &&
        b.confirmation === "GUBO_SANDBOX_READ_ONCE" &&
        ["catalog", "freight_unavailable"].includes(b.scenario) &&
        guboConfigured(e),
    );
    const { get, stmt, limit } = repo(e);
    const guard = async () => {
      check(guboConfigured(e));
      const c = await get("control");
      check(c?.paused === false && c?.scheduled === false);
    };
    await guard();
    const now = Date.now(),
      day = new Date(now).toISOString().slice(0, 10);
    const lease = await stmt(
      "INSERT INTO quota(k,n) VALUES('gubo-test/lease',?) ON CONFLICT(k) DO UPDATE SET n=excluded.n WHERE n<=? RETURNING n",
      now,
      now - 60000,
    ).first();
    if (!lease || !(await limit("gubo-test/day/" + day, 3)))
      return reply(
        {
          error: "Limite sandbox: três tentativas por dia UTC, uma por minuto.",
        },
        429,
      );
    if (!(await limit("gubo-test/intent/" + day + "/" + b.id, 1)))
      return reply({ error: "Intenção já solicitada." }, 409);
    return reply(await run(e, b.scenario, guard, send));
  } catch {
    // Do not echo response, key, prefix, catalog IDs or provider errors.
    return reply(
      {
        error:
          "Sandbox não confirmado ou consulta bloqueada. Conferir escopo, modo e autorização; sem dados parciais.",
      },
      409,
    );
  }
}

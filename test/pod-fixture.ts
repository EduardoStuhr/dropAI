// Offline contract only. No customer, production receipt or real account.
import { randomUUID } from "node:crypto";
import { sku } from "../src/operations/gubo-contract.ts";
const token = () => "gubo_live_" + randomUUID().replaceAll("-", "");
export const alias = "LAB-ECO-TEST";
// Sanitized regression, not a historical receipt. Prices and Pax 7+2 were
// reported by the operator. The remaining transit times are synthetic.
export function sevenOptions(q: any) {
  q.itens[0].cor = { codigo: "ALG", nome: "Algodão Cru" };
  const options: [string, number, number][] = [
    ["pax", 1282, 2],
    ["jet", 1666, 3],
    ["correios-sedex", 1747, 1],
    ["loggi", 1896, 4],
    ["imile", 1608, 5],
    ["jadlog", 1764, 6],
    ["gfl", 2201, 7],
  ];
  q.opcoes = options.map(([servico, preco_centavos, transit]) => ({
    servico,
    preco_centavos,
    prazo_producao_dias_uteis: 7,
    prazo_transporte_dias_uteis: transit,
    prazo_total_dias_uteis: 7 + transit,
  }));
  q.escolha.preco_centavos = 1282;
}
export const legacy = () =>
  JSON.stringify({
    at: Date.now() - 310000,
    phase: "LIDO",
    more: false,
    direct: false,
    variants: [{ sku, cents: 987, available: true }],
  });
export function command(op: string, revision: number) {
  const confirmation =
    op === "renewCatalog"
      ? "ONE_CATALOG_REFRESH"
      : op === "quoteFreight"
        ? "ONE_FREIGHT_SE_UNIT"
        : "ONE_PENDING_READ";
  return { op, confirmation, id: randomUUID(), revision };
}
export function transport(opts: any = {}) {
  const a = token(),
    b = token(),
    calls: string[] = [];
  const vars = {
    PROD_GUBO_CATALOG_ENABLED: "true",
    PROD_GUBO_READ_CONFIRMED: "LIVE_CATALOG_ONLY_ZERO_COST",
    PROD_GUBO_CATALOG_KEY: a,
    PROD_GUBO_FREIGHT_ENABLED: "true",
    PROD_GUBO_FREIGHT_CONFIRMED: "LIVE_FREIGHT_ONLY_ZERO_COST",
    PROD_GUBO_FREIGHT_KEY: b,
  };
  const id = "cot_01JA2M7QABCDEF";
  const get = "/fretes/cotacoes/" + id;
  const mock = async (req: Request) => {
    const u = new URL(req.url),
      p = u.pathname.slice(3) + u.search;
    const catalog = req.headers.get("Authorization") === "Bearer " + a;
    if (
      u.origin !== "https://api.gubo.com.br" ||
      !u.pathname.startsWith("/v1/") ||
      (!catalog && req.headers.get("Authorization") !== "Bearer " + b) ||
      req.headers.has("cookie") ||
      req.headers.has("Idempotency-Key")
    )
      throw Error("unexpected");
    calls.push(req.method + " " + p);
    const reply = (obj: any, status = 200, headers: any = {}) =>
      Response.json(obj, {
        status,
        headers: { "Gubo-Modo": "producao", ...headers },
      });
    if (p === "/conexao" && req.method === "GET") {
      const connection = {
        objeto: "conexao",
        modo: "producao",
        id: "con_LAB0000001",
        situacao: "ativa",
        pagamento: "aguardar",
        chave: {
          escopos: [catalog ? "catalogo:ler" : "fretes:cotar"],
          prefixo: (catalog ? a : b).slice(0, 14),
          expira_em: null,
        },
        limites: { cotacoes_por_dia: 1000, cotar_por_minuto: 30 },
        consumo_hoje: { cotacoes: 1 },
        loja: { nome: "PRIVATE" },
      };
      opts.connect?.(connection, catalog);
      return reply(connection);
    }
    if (
      catalog &&
      p === "/catalogo/variantes?limite=10" &&
      req.method === "GET"
    ) {
      const item = {
        objeto: "variante",
        produto: "DROPAI-ECO-ESS01",
        cor: { codigo: "ALG" },
        tamanho: "ÚNICO",
        sku_padrao: sku,
        sku: alias,
        disponivel: true,
        motivo_indisponivel: null,
        preco_unitario_centavos: 987,
      };
      opts.item?.(item);
      return reply({
        objeto: "lista",
        dados: [item],
        tem_mais: false,
        proximo_cursor: null,
      });
    }
    const post = req.method === "POST" && p === "/fretes/cotacoes";
    if (!catalog && (post || (p === get && req.method === "GET"))) {
      if (post) {
        const content = await req.json();
        if (
          JSON.stringify(content) !==
          JSON.stringify({
            cep: "01310-100",
            itens: [{ sku: alias, quantidade: 1 }],
            entrega: { preferencia: "mais_barata" },
          })
        )
          throw Error("unexpected body");
      }
      const pending = opts.pending && (post || opts.forever);
      const data = {
        objeto: "cotacao_frete",
        id,
        situacao: pending ? "pendente" : "pronta",
        cep: "01310100",
        simulada: false,
        valida_ate: pending
          ? null
          : new Date(Date.now() + 1800000).toISOString(),
        pacote: { pecas: 1 },
        itens: [
          {
            produto: "DROPAI-ECO-ESS01",
            cor: "ALG",
            tamanho: "ÚNICO",
            sku: alias,
            quantidade: 1,
          },
        ],
        entrega: { preferencia: "mais_barata" },
        opcoes: pending
          ? []
          : [
              {
                servico: "pax",
                preco_centavos: 456,
                prazo_producao_dias_uteis: 7,
                prazo_transporte_dias_uteis: 2,
                prazo_total_dias_uteis: 9,
              },
            ],
        recomendacoes: { mais_barata: "pax" },
        escolha: pending
          ? null
          : {
              servico: "pax",
              regra: "mais_barata",
              prazo_em_risco: false,
              preco_centavos: 456,
            },
        sem_escolha: null,
        erro: null,
        ignored: "PRIVATE",
      };
      const headers: any = pending
        ? { "Retry-After": "2", Location: "/v1" + get }
        : {};
      opts.modify?.(data, headers, post);
      return reply(
        data,
        opts.status ?? (post ? (pending ? 202 : 201) : 200),
        headers,
      );
    }
    throw Error("egress forbidden");
  };
  return {
    calls,
    vars,
    mock,
    send: async (url: any, init: any) => {
      if (
        init.redirect !== "error" ||
        init.credentials !== "omit" ||
        !init.signal
      )
        throw Error("transport");
      return mock(new Request(url, init));
    },
  };
}

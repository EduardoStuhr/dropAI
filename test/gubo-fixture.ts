// Synthetic provider payloads. No real shop, key, customer, SKU or freight quote.
import { randomUUID } from "node:crypto";
export const key = () => "gubo_test_" + randomUUID().replaceAll("-", "");
export const gates = {
  AGENT_ENV: "qa",
  QA_ACCESS_AUTH_ENABLED: "true",
  GUBO_SANDBOX_ENABLED: "true",
  GUBO_SCOPE_CONFIRMED: "true",
};
export const command = (scenario = "catalog") => ({
  op: "guboRead",
  id: randomUUID(),
  confirmation: "GUBO_SANDBOX_READ_ONCE",
  scenario,
});
export function guboTransport(secret: string, options: any = {}) {
  const calls: string[] = [];
  // Exact sanitized business codes observed in the sandbox (no account ID,
  // name, key, PII). The response remains a local fixture, not provider proof.
  const identified = options.accented
    ? {
        sku: "DROPAI-ECO-ESS01-CRU-U",
        sku_padrao: "DROPAI-ECO-ESS01-ALG-ÚNICO",
        produto: "DROPAI-ECO-ESS01",
        cor: "ALG",
        tamanho: "ÚNICO",
        preco: 3347,
      }
    : {
        sku: "PRIVATE_SKU",
        sku_padrao: "LAB-PT-M",
        produto: "LAB",
        cor: "PT",
        tamanho: "M",
        preco: 1234,
      };
  const reply = (data: any, status = 200, step = "") =>
    Response.json(data, {
      status,
      headers: {
        "Gubo-Modo": options.badHeader === step ? "producao" : "teste",
        ...(options.location
          ? { Location: "https://example.invalid/trap" }
          : {}),
      },
    });
  const mock = async (req: Request) => {
    if (req.headers.get("Authorization") !== "Bearer " + secret)
      throw Error("bad key");
    const path = req.url.replace("https://api.gubo.com.br/v1", "");
    calls.push(path);
    if (path === "/conexao" && req.method === "GET") {
      await options.afterConnection?.();
      return reply(
        {
          objeto: "conexao",
          modo: options.mode ?? "teste",
          situacao: "ativa",
          pagamento: "aguardar",
          loja: { nome: "PRIVATE_CANARY" },
          chave: {
            nome: "PRIVATE_CANARY",
            prefixo: secret.slice(0, 14),
            expira_em: null,
            escopos: options.scopes ?? ["catalogo:ler", "fretes:cotar"],
          },
        },
        200,
        "connection",
      );
    }
    if (path === "/catalogo/variantes?limite=10" && req.method === "GET") {
      const item = {
        objeto: "variante",
        sku: options.unlinked ? identified.sku_padrao : identified.sku,
        sku_padrao: identified.sku_padrao,
        produto: identified.produto,
        cor: { codigo: identified.cor, nome: "PRIVATE_CANARY" },
        tamanho: identified.tamanho,
        disponivel: !options.unavailable,
        motivo_indisponivel: options.unavailable ? "variante_pausada" : null,
        preco_unitario_centavos: identified.preco,
        extra: { email: "fixture@example.invalid" },
      };
      options.variant?.(item);
      const rows = options.empty ? [] : [item];
      if (options.duplicate) rows.push({ ...item });
      return reply(
        { objeto: "lista", dados: rows, tem_mais: false, proximo_cursor: null },
        200,
        "catalog",
      );
    }
    if (path === "/fretes/cotacoes" && req.method === "POST") {
      const body = await req.json();
      if (
        JSON.stringify(body) !==
        JSON.stringify({
          cep: "00000-100",
          itens: [{ sku: identified.sku_padrao, quantidade: 1 }],
          entrega: { preferencia: "mais_barata" },
        })
      )
        throw Error("outside fixed cart");
      const q = {
        objeto: "cotacao_frete",
        id: "PRIVATE_QUOTE",
        cep: "00000-100",
        simulada: true,
        situacao: options.pending ? "pendente" : "pronta",
        valida_ate: new Date(Date.now() + 1800000).toISOString(),
        itens: [
          {
            sku: options.unlinked ? identified.sku_padrao : identified.sku,
            produto: identified.produto,
            cor: identified.cor,
            tamanho: identified.tamanho,
            quantidade: 1,
          },
        ],
        entrega: { preferencia: "mais_barata" },
        opcoes: [],
        escolha: null,
        sem_escolha: {
          codigo: "frete_indisponivel",
          mensagem: "PRIVATE_CANARY",
        },
        erro: null,
      };
      options.quote?.(q);
      return reply(q, options.pending ? 202 : 201, "quote");
    }
    throw Error("unexpected endpoint");
  };
  const send: typeof fetch = (input, init) => mock(new Request(input, init));
  return { send, mock, calls };
}

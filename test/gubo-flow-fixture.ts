// Synthetic sandbox only. No provider network, user data, wallet or delivery.
import { randomUUID } from "node:crypto";
import { guboTransport } from "./gubo-fixture.ts";
import { sku, reference } from "../src/operations/gubo-contract.ts";
export const flowFlags = {
  AGENT_ENV: "qa",
  QA_ACCESS_AUTH_ENABLED: "true",
  GUBO_FLOW_ENABLED: "true",
  GUBO_FLOW_SCOPE_CONFIRMED: "true",
  GUBO_FLOW_CREATE_ENABLED: "true",
  GUBO_FLOW_PAY_ENABLED: "true",
  GUBO_FLOW_WEBHOOKS_OFF_CONFIRMED: "true",
};
export const command = (
  step: string,
  revision: number,
  region: string | null = null,
  cents: number | null = null,
) => ({
  op: "guboFlow",
  step,
  revision,
  id: randomUUID(),
  confirmation: "GUBO_TEST_" + step.toUpperCase() + "_ONCE",
  region,
  cents,
});
const id = "ped_SyntheticOnly900";
const scopes = [
  "catalogo:ler",
  "fretes:cotar",
  "pedidos:criar",
  "pedidos:ler",
  "pedidos:pagar",
];
export function labFlow(secret: string) {
  const calls: string[] = [],
    keys: string[] = [],
    postcodes: string[] = [];
  const { mock: old } = guboTransport(secret, { accented: true, scopes });
  let marker = "";
  const lab = {
    state: "aguardando_pagamento",
    version: 2,
    mutate: async (path: string, r: Response) => r,
  };
  const json = (data: any, status = 200) =>
    Response.json(data, { status, headers: { "Gubo-Modo": "teste" } });
  const row = {
    sku,
    produto: "DROPAI-ECO-ESS01",
    cor: "ALG",
    tamanho: "ÚNICO",
    quantidade: 1,
  };
  const order = () => {
    const shipped = ["enviado", "entregue"].includes(lab.state),
      paid =
        shipped || lab.state === "confirmado" || lab.state === "em_producao";
    return {
      objeto: "pedido",
      modo: "teste",
      id,
      referencia: reference,
      versao: lab.version,
      metadados: { ensaio: marker },
      situacao: lab.state,
      pendencias: [],
      motivo_recusa: null,
      destinatario: { nome: "CANARY", endereco: { cep: "00000400", uf: "SP" } },
      itens: [
        {
          ...row,
          cor: { codigo: row.cor },
          preco_unitario_centavos: 3347,
          subtotal_centavos: 3347,
        },
      ],
      valores: {
        itens_centavos: 3347,
        desconto_centavos: 0,
        frete_centavos: 2990,
        total_centavos: 6337,
      },
      frete: { simulado: true, regra: "mais_barata" },
      pagamento: {
        forma: "saldo",
        situacao: paid ? "pago" : "pendente",
        pago_em: paid ? new Date().toISOString() : null,
        motivo_recusa: null,
      },
      envio: shipped
        ? {
            rastreio: "TESTE123456789",
            url_rastreio: "https://example.invalid/CANARY",
          }
        : null,
    };
  };
  const mock = async (req: Request) => {
    if (
      req.headers.get("authorization") !== "Bearer " + secret ||
      !req.url.startsWith("https://api.gubo.com.br/v1/")
    )
      throw Error("denied");
    const path = req.url.split("/v1")[1];
    calls.push(path);
    const result = (r: Response) => lab.mutate(path, r);
    if (path === "/conexao" || path === "/catalogo/variantes?limite=10")
      return result(await old(req));
    if (req.method === "POST") {
      const b: any = await req.json();
      if (path === "/fretes/cotacoes") {
        if (
          req.headers.has("idempotency-key") ||
          JSON.stringify(Object.keys(b).sort()) !==
            JSON.stringify(["cep", "entrega", "itens"])
        )
          throw Error("private");
        postcodes.push(b.cep);
        return result(
          json(
            {
              objeto: "cotacao_frete",
              situacao: "pronta",
              cep: b.cep,
              simulada: false,
              erro: null,
              sem_escolha: null,
              valida_ate: new Date(Date.now() + 1800000).toISOString(),
              itens: [row],
              entrega: b.entrega,
              opcoes: [
                {
                  servico: "jadlog",
                  preco_centavos: 1533,
                  prazo_total_dias_uteis: 10,
                  prazo_producao_dias_uteis: 7,
                  prazo_transporte_dias_uteis: 3,
                },
              ],
              escolha: {
                servico: "jadlog",
                regra: "mais_barata",
                preco_centavos: 1533,
              },
            },
            201,
          ),
        );
      }
      const k = req.headers.get("Idempotency-Key");
      if (!k || keys.includes(k)) throw Error("duplicate");
      keys.push(k);
      if (path === "/pedidos/por-variante") {
        const d = b.destinatario;
        if (
          b.referencia !== reference ||
          d.endereco.cep !== "00000-400" ||
          d.nome !== "TESTE SEM ENVIO" ||
          d.telefone ||
          d.email ||
          b.itens.length !== 1 ||
          b.itens[0].sku !== sku ||
          b.itens[0].quantidade !== 1 ||
          !b.metadados.ensaio
        )
          throw Error("bad fixture");
        marker = b.metadados.ensaio;
        return result(json(order(), 201));
      }
      if (
        path === "/pedidos/" + id + "/pagar" &&
        JSON.stringify(b) === '{"valor_esperado_centavos":6337}'
      ) {
        lab.version++;
        lab.state = "confirmado";
        return result(json(order(), 202));
      }
    }
    if (req.method === "GET" && path === "/pedidos/" + id)
      return result(json(order()));
    if (
      req.method === "GET" &&
      path === "/pedidos?referencia=" + reference + "&limite=2"
    )
      return result(
        json({ objeto: "lista", tem_mais: false, dados: [order()] }),
      );
    throw Error("unexpected path");
  };
  const send: typeof fetch = async (input, init) => {
    if (
      init?.redirect !== "error" ||
      init.credentials !== "omit" ||
      !init.signal
    )
      throw Error("unsafe");
    return mock(new Request(input, init));
  };
  return { calls, postcodes, keys, lab, mock, send };
}

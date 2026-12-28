import type { Row } from "./core.ts";

export type Origin =
  | "sincronizado"
  | "importado"
  | "estimado"
  | "simulado"
  | "desatualizado"
  | "indisponível";
type Role = "candidato" | "plataforma" | "varejista" | "pesquisa" | "cadastro";
function descriptor(
  name: string,
  role: Role,
  docs: string,
  terms: string,
  cost: string,
  limit: string,
) {
  return {
    name,
    role,
    docs,
    terms,
    cost,
    limit,
    reviewed: "2026-12-28",
    enabled: false,
    confidence: "Documentação, sem validação comercial",
  };
}
// Catalog of capabilities only. No provider here owns a network transport.
export const providers = {
  cj: descriptor(
    "CJdropshipping",
    "candidato",
    "https://developers.cjdropshipping.com/en/api/api2/",
    "Autenticação e limites da conta",
    "A confirmar",
    "Cotação, frete, estoque e reputação pendentes.",
  ),
  ali: descriptor(
    "AliExpress",
    "varejista",
    "https://developer.alibaba.com/docs/doc.htm?articleId=120418&docType=1&treeId=762",
    "Verificar programa DS, autorização e direitos de uso",
    "A confirmar",
    "Uma oferta de varejo não comprova fornecimento.",
  ),
  dsers: descriptor(
    "DSers",
    "plataforma",
    "https://www.dsers.com/help/",
    "Exige contas e vínculos autorizados",
    "A confirmar",
    "A central de ajuda não garante API pública de fornecedores.",
  ),
  nacional: descriptor(
    "Nacionais",
    "cadastro",
    "https://www.gov.br/pt-br/servicos/consultar-cadastro-nacional-de-pessoas-juridicas",
    "Análise documental autorizada, sem coleta de pessoas",
    "Sem consulta nesta fase",
    "Registro empresarial não valida o serviço logístico.",
  ),
  ml: descriptor(
    "Mercado Livre Developers",
    "varejista",
    "https://developers.mercadolivre.com.br/pt_br/escolha-tipo-de-servico/itens-e-buscas",
    "Aplicativo autorizado e limites de uso",
    "A confirmar",
    "Listagem comercial não comprova venda ou fornecedor.",
  ),
  trends: descriptor(
    "Google Trends",
    "pesquisa",
    "https://developers.google.com/search/apis/trends",
    "Acesso à versão alfa sujeito a elegibilidade",
    "A confirmar",
    "Interesse relativo não comprova volume de vendas.",
  ),
  openai: descriptor(
    "OpenAI Web Search",
    "pesquisa",
    "https://developers.openai.com/api/docs/guides/tools-web-search",
    "Credencial protegida e orçamento explícito",
    "Ferramenta e tokens",
    "É necessário auditar as citações.",
  ),
  tavily: descriptor(
    "Tavily",
    "pesquisa",
    "https://docs.tavily.com/",
    "Chave, plano e termos de redistribuição",
    "Créditos conforme plano",
    "Sem autorização para chamadas.",
  ),
  serp: descriptor(
    "SerpAPI",
    "pesquisa",
    "https://serpapi.com/faq/general",
    "Conta, termos do serviço e da fonte",
    "Consultas conforme plano",
    "O resultado do índice exige validação independente.",
  ),
};
export type Provider = keyof typeof providers;
export interface Evidence {
  source: string;
  origin: Origin;
  observedAt: string | null;
  confidence: string;
  limitation: string;
  approvedSupplier: false;
}
export function evidence(
  source: string,
  origin: Origin,
  at: unknown,
  limitation: string,
  now = Date.now(),
): Evidence {
  const ms =
    typeof at === "number" ? at : typeof at === "string" ? Date.parse(at) : NaN;
  const valid = Number.isFinite(ms) && ms > 0 && ms <= now;
  if (origin === "sincronizado")
    origin = !valid
      ? "indisponível"
      : now - ms > 86400000
        ? "desatualizado"
        : origin;
  return {
    source,
    origin,
    observedAt: valid ? new Date(ms).toISOString() : null,
    confidence:
      origin === "sincronizado"
        ? "Leitura da loja"
        : origin === "simulado"
          ? "Somente teste ou cenário"
          : "Não verificado",
    limitation,
    approvedSupplier: false,
  };
}
type Offer = {
  kind: "offer";
  ref: string;
  unit: number;
  freight: number | null;
  currency: string;
};
type Signal = { kind: "signal"; ref: string; label: string };
export function adapter(key: Provider) {
  const p = providers[key];
  return {
    descriptor: p,
    status: () => evidence(p.name, "indisponível", null, p.limit),
    fixture: (sample: Offer | Signal, at: number) => {
      if (!/^TEST-[a-z0-9-]{1,32}$/i.test(sample.ref))
        throw Error("Somente referência sintética");
      if (sample.kind === "offer") {
        if (
          p.role === "pesquisa" ||
          p.role === "cadastro" ||
          !Number.isFinite(sample.unit) ||
          sample.unit < 0 ||
          !/^([A-Z]{3})$/.test(sample.currency) ||
          (sample.freight !== null &&
            (!Number.isFinite(sample.freight) || sample.freight < 0))
        )
          throw Error("Cotação inválida");
        return {
          proof: evidence(p.name, "simulado", at, p.limit),
          ref: sample.ref,
          currency: sample.currency,
          landed: sample.freight === null ? null : sample.unit + sample.freight,
        };
      }
      if (sample.kind !== "signal" || !sample.label?.startsWith("TEST-"))
        throw Error("Sinal inválido");
      return {
        proof: evidence(p.name, "simulado", at, p.limit),
        ref: sample.ref,
        label: sample.label,
      };
    },
  };
}
const roles: Record<string, [string, Provider[], Origin]> = {
  ATLAS: [
    "Pesquisa de mercado",
    ["ml", "trends", "openai", "tavily", "serp"],
    "importado",
  ],
  MERCURY: ["Ranking de produtos", ["ml", "ali", "cj"], "estimado"],
  TITAN: [
    "Candidatos a fornecimento",
    ["cj", "ali", "dsers", "nacional"],
    "importado",
  ],
  APOLLO: ["Cenários de rentabilidade", [], "simulado"],
  NEXUS: ["Consolidação de evidências", [], "estimado"],
  SENTINEL: ["Verificação de origem", [], "estimado"],
};
export function agentContract(
  actor: string,
  meta: Row | undefined,
  shopAt: number | undefined,
  parents: Row[],
) {
  const role = roles[actor];
  if (!role) return undefined;
  const [purpose, keys, origin] = role;
  return {
    purpose,
    base: evidence(
      "Base importada",
      meta?.synthetic ? "simulado" : "importado",
      meta?.data,
      "A data da base não comprova preços atuais.",
    ),
    analysis: evidence(
      actor,
      meta?.synthetic ? "simulado" : origin,
      Date.now(),
      "Referência analítica, sem autorização comercial.",
    ),
    shop: evidence(
      "Shopify",
      shopAt ? "sincronizado" : "indisponível",
      shopAt,
      "Somente disponibilidade do retrato. Sem vínculo automático entre SKUs.",
    ),
    connectors: keys.map((k) => adapter(k).status()),
    upstream: parents.map((p) => ({
      actor: p.actor,
      origin: p.provenance?.analysis?.origin || "indisponível",
      citations: p.sources?.filter((s: Row) => s.url).length || 0,
    })),
    restriction:
      "Vendedor e marketplace são referências. Nenhum fornecedor homologado automaticamente.",
  };
}

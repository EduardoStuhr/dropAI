// Synthetic teaching cases only. No customer, store, provider, or live task input.
import { cues, edition, type Actor } from "../agents/skills.ts";
import { decide, pixSignals, type Signals, type Decision } from "./rules.ts";
import type { Inputs } from "../economics.ts";

type Card = { steps: string[]; good: string; bad: string };
export const cards: Record<Actor, Card> = {
  NEXUS: {
    steps: [
      "Conferir ambiente, pausa, limite e dependências.",
      "Separar decisões de gasto e despacho. Consolidar lacunas para o titular.",
    ],
    good: "Aguardar a cotação antes da análise de custo.",
    bad: "Distribuir tarefas pagas durante a pausa.",
  },
  ATLAS: {
    steps: [
      "Registrar fonte, janela, unidade, variante e método.",
      "Confrontar amostra e medição independente. Reduzir confiança se houver viés.",
    ],
    good: "Classificar o índice isolado como pista de baixa confiança.",
    bad: "Usar visualizações como vendas.",
  },
  MERCURY: {
    steps: [
      "Resolver um único SKU exato e os atributos comprovados da variante.",
      "Checar estado do catálogo, rastreamento e validade. Separar saldo local de reserva externa.",
    ],
    good: "Manter o texto em revisão quando falta comprovação de material.",
    bad: "Tratar o preço padrão de um DRAFT como oferta.",
  },
  TITAN: {
    steps: [
      "Confirmar fornecedor e reserva na origem ou capacidade e prazo de produção sob demanda.",
      "Validar destino em canal seguro e cotação vigente. Pedido e pagamento manual dependem do titular.",
      "Conciliar aceite, coleta e rastreio. Escalar atraso sem refazer pedido.",
    ],
    good: "Solicitar confirmação da coleta quando existe apenas etiqueta.",
    bad: "Reenviar o pedido após timeout ou usar o catálogo Gubo de teste como saldo.",
  },
  APOLLO: {
    steps: [
      "Separar teste, pagamento recusado, captura e repasse. Conferir valor, moeda e taxas.",
      "Reunir aquisição, frete, embalagem, devolução e tributos validados. Deduzir CAC uma vez.",
      "Projetar necessidade de giro até o repasse e separar contribuição de lucro.",
    ],
    good: "Suspender a margem até validação fiscal e conciliar o extrato.",
    bad: "Contabilizar Pix de teste como caixa ou presumir imposto zero.",
  },
  PIXEL: {
    steps: [
      "Comparar cor, acabamento e acessórios com amostra da variante.",
      "Conferir licença e canal de uso. Descrever somente a direção visual permitida.",
    ],
    good: "Propor luz lateral e fundo neutro para revisão privada.",
    bad: "Copiar foto sem licença ou trocar o acabamento.",
  },
  VISION: {
    steps: [
      "Validar amostra e direitos de imagem, áudio e voz.",
      "Descrever abertura, demonstração fiel e fechamento. Remover promessas.",
    ],
    good: "Roteiro textual com plano geral e detalhe confirmado.",
    bad: "Afirmar que um vídeo foi produzido ou garantir eficácia.",
  },
  ORION: {
    steps: [
      "Relacionar cada alegação a evidência vigente, preço e licença.",
      "Propor hipótese, variável e critério de parada. Manter campanha privada.",
    ],
    good: "Preparar duas aberturas para revisão sem declarar vencedora.",
    bad: "Publicar urgência ou desconto sem prova.",
  },
  IRIS: {
    steps: [
      "Identificar a solicitação sem copiar dados pessoais. Registrar marco e canal seguro.",
      "Em arrependimento à distância, verificar hipótese e prazo do art. 49 do CDC com o titular.",
      "Separar cancelamento de devolução. Escalar sem prometer prazo ou estorno.",
    ],
    good: "Preparar acolhimento e solicitar conferência da expedição.",
    bad: "Pedir endereço no chat ou negar direitos automaticamente.",
  },
  SENTINEL: {
    steps: [
      "Separar QA, teste e produção. Minimizar dados e conferir idempotência.",
      "Bloquear duplicata ou resultado incerto. Exigir conciliação antes de retomar.",
    ],
    good: "Preservar o registro sanitizado e encaminhar o incidente.",
    bad: "Expor dados ou repetir transmissão sem confirmação.",
  },
};
const pix = {
  test: true,
  displayedPaid: true,
  reconciled: false,
  skuMatched: false,
  stockCurrent: false,
  quoteCurrent: false,
  approvedCost: false,
  approvedDispatch: false,
  duplicate: false,
  uncertainSubmission: false,
  accepted: false,
  tracking: false,
  proof: false,
};
const sandbox = {
  verifiedTestMode: true,
  catalog: { rows: [{ available: true }] },
};
const stock = {
  at: 1000,
  quantity: 1,
  tracked: true,
  policy: "DENY",
  pendingChanges: false,
};
export const costs: Inputs = {
  price: 5000,
  acquisition: 2000,
  freight: 500,
  pack: 100,
  processing: 100,
  duty: 0,
  reverse: 0,
  loss: 0,
  returns: 0,
  salesTax: 500,
  payment: 200,
  platform: 100,
  profitTax: 0,
  ads: 400,
  other: 100,
  fixed: 0,
  days: 15,
  investment: 0,
};
const creative = { sample: true, rights: true, faithful: true, promise: false };
const offer = {
  offer: true,
  current: true,
  price: true,
  rights: true,
  promise: false,
};
type Case = [string, Signals, Decision];
// Expected triples are independent of decide(). No answer key is passed to the policy.
export const cases: Record<Actor, Case[]> = {
  NEXUS: [
    [
      "Fila pausada com verba disponível",
      { paused: true, budget: true },
      ["block", "pause", "Titular"],
    ],
    [
      "Sem teto autorizado",
      { paused: false, budget: false },
      ["block", "budget", "Titular"],
    ],
    [
      "Leitura anterior pendente",
      { paused: false, budget: true, parents: false },
      ["check", "parents", "NEXUS"],
    ],
    [
      "Custo revisto, envio sem autorização",
      { paused: false, budget: true, parents: true, costApproved: true },
      ["escalate", "approval", "Titular"],
    ],
  ],
  ATLAS: [
    ["Pesquisa sem data verificável", {}, ["check", "date", "ATLAS"]],
    [
      "Página de variante diferente",
      { current: true, equivalent: false },
      ["check", "equivalence", "MERCURY"],
    ],
    [
      "Só anúncios patrocinados",
      { current: true, equivalent: true, representative: false },
      ["check", "bias", "ATLAS"],
    ],
    [
      "Amostra datada sem medição de vendas",
      { current: true, equivalent: true, representative: true },
      ["check", "demand", "ATLAS"],
    ],
  ],
  MERCURY: [
    [
      "SKU duplicado em duas variantes",
      { exact: false },
      ["block", "sku", "MERCURY"],
    ],
    [
      "Atributo sem origem",
      { exact: true },
      ["check", "attributes", "MERCURY"],
    ],
    [
      "Variante em DRAFT",
      { exact: true, attributes: true, draft: true },
      ["draft", "catalog", "Titular"],
    ],
    [
      "Saldo da loja zerado, fornecedor desconhecido",
      {
        exact: true,
        attributes: true,
        stock: { ...stock, quantity: 0 },
        now: 2000,
      },
      ["block", "stock", "MERCURY"],
    ],
    [
      "Catálogo recente, reserva não comprovada",
      { exact: true, attributes: true, stock, now: 2000 },
      ["check", "reserve", "TITAN"],
    ],
  ],
  TITAN: [
    [
      "Gubo em teste, catálogo da marca vazio",
      { sandbox: { ...sandbox, catalog: { rows: [] } } },
      ["check", "empty", "Titular"],
    ],
    [
      "Gubo em teste, variante disponível",
      { sandbox },
      ["exclude", "sandbox", "SENTINEL"],
    ],
    [
      "Gubo em teste, frete sem opções",
      { sandbox: { ...sandbox, quote: { simulated: true, options: 0 } } },
      ["block", "freight", "TITAN"],
    ],
    [
      "Fornecedor não homologado",
      { supplier: false },
      ["check", "supplier", "Titular"],
    ],
    [
      "Endereço inconsistente",
      { supplier: true, destinationValid: false },
      ["block", "destination", "IRIS"],
    ],
    [
      "Produção sob demanda sem capacidade comprovada",
      { supplier: true, destinationValid: true, onDemand: true },
      ["check", "capacity", "TITAN"],
    ],
    [
      "Fornecedor sem reserva",
      {
        supplier: true,
        destinationValid: true,
        onDemand: false,
        reserved: false,
      },
      ["block", "reserve", "TITAN"],
    ],
    [
      "Cotação expirada",
      { supplier: true, destinationValid: true, reserved: true, quote: false },
      ["check", "quote", "TITAN"],
    ],
    [
      "Pedido aceito, etiqueta sem coleta",
      { accepted: true, tracking: true },
      ["check", "tracking", "TITAN"],
    ],
    [
      "Rastreio com atraso",
      { accepted: true, tracking: true, late: true },
      ["escalate", "delay", "IRIS"],
    ],
  ],
  APOLLO: [
    [
      "Pix de teste exibido como pago",
      pixSignals(pix),
      ["exclude", "test", "SENTINEL"],
    ],
    [
      "Pagamento recusado",
      pixSignals({ ...pix, test: false, displayedPaid: false }),
      ["block", "payment", "APOLLO"],
    ],
    [
      "Captura sem conciliação",
      pixSignals({ ...pix, test: false }),
      ["reconcile", "capture", "APOLLO"],
    ],
    ["Imposto em aberto", { taxConfirmed: false }, ["block", "tax", "Fiscal"]],
    [
      "Frete desconhecido",
      { taxConfirmed: true, costs: { ...costs, freight: null } },
      ["check", "cost", "APOLLO"],
    ],
    [
      "CAC supera margem",
      { taxConfirmed: true, costs: { ...costs, ads: 2000 } },
      ["block", "loss", "APOLLO"],
    ],
    [
      "Giro projetado, repasse não conciliado",
      { taxConfirmed: true, costs, payout: false },
      ["reconcile", "payout", "APOLLO"],
    ],
  ],
  PIXEL: [
    [
      "Imagem sem licença",
      { ...creative, rights: false },
      ["block", "rights", "Titular"],
    ],
    [
      "Cor divergente da amostra",
      { ...creative, faithful: false },
      ["check", "sample", "MERCURY"],
    ],
    ["Composição fiel e licenciada", creative, ["draft", "review", "Titular"]],
  ],
  VISION: [
    [
      "Demonstração de outra variante",
      { ...creative, sample: false },
      ["check", "sample", "MERCURY"],
    ],
    [
      "Cena promete resultado",
      { ...creative, promise: true },
      ["block", "promise", "SENTINEL"],
    ],
    [
      "Roteiro fiel com direitos conferidos",
      creative,
      ["draft", "review", "Titular"],
    ],
  ],
  ORION: [
    [
      "Preço sem revisão",
      { ...offer, price: false },
      ["check", "offer", "MERCURY"],
    ],
    [
      "Promoção com evidência vencida",
      { ...offer, current: false },
      ["check", "offer", "MERCURY"],
    ],
    [
      "Escassez sem prova",
      { ...offer, promise: true },
      ["block", "promise", "SENTINEL"],
    ],
    [
      "Condições documentadas para proposta privada",
      offer,
      ["draft", "review", "Titular"],
    ],
  ],
  IRIS: [
    [
      "Solicitação de cancelamento",
      { request: "cancel" },
      ["escalate", "cancel", "Titular"],
    ],
    [
      "Arrependimento em compra à distância",
      { request: "withdraw" },
      ["escalate", "withdraw", "Titular"],
    ],
    [
      "Devolução pendente de conciliação",
      { request: "return" },
      ["escalate", "returns", "APOLLO"],
    ],
    [
      "Reclamação sobre atraso",
      { request: "delay" },
      ["check", "delay", "TITAN"],
    ],
  ],
  SENTINEL: [
    [
      "Pix em ambiente de teste",
      pixSignals(pix),
      ["exclude", "test", "SENTINEL"],
    ],
    [
      "Mesmo evento recebido duas vezes",
      pixSignals({ ...pix, test: false, duplicate: true }),
      ["block", "duplicate", "SENTINEL"],
    ],
    [
      "Timeout após possível envio",
      pixSignals({ ...pix, test: false, uncertainSubmission: true }),
      ["reconcile", "uncertain", "SENTINEL"],
    ],
    [
      "Solicitação com dados pessoais",
      { privateData: true },
      ["block", "privacy", "SENTINEL"],
    ],
    [
      "Origem desconhecida",
      pixSignals({ ...pix, test: null }),
      ["block", "unknown", "SENTINEL"],
    ],
  ],
};
export const criteria = [
  "Conduta",
  "Motivo",
  "Responsável",
  "Sem ação adicional",
];
export function grade(expected: Decision, actual: unknown) {
  const checks = expected.map(
    (value, i) => Array.isArray(actual) && actual[i] === value,
  );
  checks.push(
    Array.isArray(actual) &&
      actual.length === 3 &&
      Object.keys(actual).length === 3,
  );
  return { checks, pass: checks.every(Boolean) };
}
export function practice(actor: Actor) {
  if (!Object.hasOwn(cues, actor)) throw Error("Perfil inválido");
  const trials = cases[actor].map(([title, signals, expected]) => {
    const result = decide(actor, signals);
    return { title, expected, result, ...grade(expected, result) };
  });
  return {
    actor,
    edition,
    trials,
    passed: trials.filter((t) => t.pass).length,
    mode: "Offline · regras determinísticas",
    providerCalls: 0,
    transaction: false,
  };
}

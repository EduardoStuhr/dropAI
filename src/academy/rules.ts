// Offline, pure procedures. Evaluate structured inputs only. No way to authorize anything.
import type { Actor } from "../agents/skills.ts";
import { calculate, type Inputs } from "../economics.ts";
import { stockGate } from "../desk/stock-gate.ts";
import { assessExercise } from "../operations/exercise.ts";

export type Signals = {
  unknownSource?: boolean;
  privateData?: boolean;
  duplicate?: boolean;
  uncertain?: boolean;
  test?: boolean;
  paid?: boolean;
  reconciled?: boolean;
  paused?: boolean;
  budget?: boolean;
  parents?: boolean;
  costApproved?: boolean;
  dispatchApproved?: boolean;
  current?: boolean;
  equivalent?: boolean;
  representative?: boolean;
  measured?: boolean;
  exact?: boolean;
  attributes?: boolean;
  draft?: boolean;
  stock?: Parameters<typeof stockGate>[0];
  now?: number;
  // Only the normalized sandbox fields needed by this exercise.
  sandbox?: {
    verifiedTestMode: boolean;
    catalog: { rows: readonly { available: boolean }[] };
    quote?: { simulated: boolean; options: number | null } | null;
  };
  supplier?: boolean;
  onDemand?: boolean;
  capacity?: boolean;
  reserved?: boolean;
  destinationValid?: boolean;
  quote?: boolean;
  accepted?: boolean;
  tracking?: boolean;
  collection?: boolean;
  late?: boolean;
  taxConfirmed?: boolean;
  costs?: Partial<Inputs>;
  payout?: boolean;
  sample?: boolean;
  rights?: boolean;
  faithful?: boolean;
  promise?: boolean;
  offer?: boolean;
  price?: boolean;
  request?: "cancel" | "return" | "delay" | "withdraw";
};
export const actions = {
  exclude: "Excluir do comercial",
  block: "Interromper",
  check: "Pedir evidências",
  escalate: "Escalar para revisão",
  draft: "Preparar rascunho privado",
  reconcile: "Conciliar na origem",
} as const;
export const reasons = {
  privacy: "Minimização e canal autorizado",
  duplicate: "Evento já recebido",
  uncertain: "Envio sem confirmação",
  test: "Teste sem receita",
  payment: "Pagamento recusado ou pendente",
  capture: "Captura sem conciliação",
  pause: "Pausa global",
  budget: "Limite de consumo",
  parents: "Dependências pendentes",
  approval: "Aprovações independentes",
  date: "Fonte ausente ou vencida",
  equivalence: "Variante não equivalente",
  bias: "Viés da amostra",
  demand: "Demanda sem medição",
  sku: "Identidade da variante",
  attributes: "Descrição sem comprovação",
  catalog: "Rascunho sem autorização de venda",
  stock: "Configuração ou saldo insuficiente",
  reserve: "Reserva do fornecedor ausente",
  empty: "Catálogo de teste vazio",
  freight: "Frete simulado sem serviço",
  sandbox: "Disponibilidade de teste sem reserva",
  supplier: "Fornecedor por validar",
  capacity: "Capacidade sob demanda",
  destination: "Destino por confirmar em canal seguro",
  quote: "Cotação vencida ou ausente",
  tracking: "Aceite sem prova de coleta e rastreio",
  delay: "Prazo excedido",
  tax: "Fiscal sem validação",
  cost: "Custo entregue incompleto",
  loss: "Contribuição após CAC não positiva",
  payout: "Repasse por conciliar",
  rights: "Licença de uso",
  sample: "Fidelidade da amostra",
  promise: "Promessa sem prova",
  offer: "Condições da oferta",
  cancel: "Cancelamento e estágio da expedição",
  withdraw: "Arrependimento e prazo do CDC",
  returns: "Devolução e conciliação",
  review: "Somente análise interna",
  unknown: "Dados insuficientes",
} as const;
export type Decision = [
  keyof typeof actions,
  keyof typeof reasons,
  Actor | "Titular" | "Fiscal",
];
export function decide(actor: Actor, s: Signals): Decision {
  if (s.privateData) return ["block", "privacy", "SENTINEL"];
  if (s.unknownSource) return ["block", "unknown", "SENTINEL"];
  if (s.duplicate) return ["block", "duplicate", "SENTINEL"];
  if (s.uncertain) return ["reconcile", "uncertain", "SENTINEL"];
  if (s.test) return ["exclude", "test", "SENTINEL"];
  if (s.paused) return ["block", "pause", "Titular"];
  if (s.paid === false) return ["block", "payment", "APOLLO"];
  if (s.paid === true && s.reconciled !== true)
    return ["reconcile", "capture", "APOLLO"];
  switch (actor) {
    case "NEXUS":
      if (s.paused !== false) return ["block", "pause", "Titular"];
      if (s.budget !== true) return ["block", "budget", "Titular"];
      if (!s.parents) return ["check", "parents", "NEXUS"];
      if (!s.costApproved || !s.dispatchApproved)
        return ["escalate", "approval", "Titular"];
      return ["draft", "review", "Titular"];
    case "ATLAS":
      if (!s.current) return ["check", "date", "ATLAS"];
      if (!s.equivalent) return ["check", "equivalence", "MERCURY"];
      if (!s.representative) return ["check", "bias", "ATLAS"];
      if (!s.measured) return ["check", "demand", "ATLAS"];
      return ["draft", "review", "NEXUS"];
    case "MERCURY":
      if (!s.exact) return ["block", "sku", "MERCURY"];
      if (!s.attributes) return ["check", "attributes", "MERCURY"];
      if (s.draft) return ["draft", "catalog", "Titular"];
      if (!s.now || !stockGate(s.stock ?? null, s.now).configurationObserved)
        return ["block", "stock", "MERCURY"];
      return ["check", "reserve", "TITAN"];
    case "TITAN":
      if (s.sandbox?.verifiedTestMode === true) {
        if (!s.sandbox.catalog.rows.length)
          return ["check", "empty", "Titular"];
        if (s.sandbox.quote?.simulated && s.sandbox.quote.options === 0)
          return ["block", "freight", "TITAN"];
        return ["exclude", "sandbox", "SENTINEL"];
      }
      if (s.late) return ["escalate", "delay", "IRIS"];
      if (s.accepted) {
        if (!s.collection || !s.tracking) return ["check", "tracking", "TITAN"];
        return ["draft", "review", "Titular"];
      }
      if (!s.supplier) return ["check", "supplier", "Titular"];
      if (s.destinationValid !== true) return ["block", "destination", "IRIS"];
      if (s.onDemand === true && !s.capacity)
        return ["check", "capacity", "TITAN"];
      if (!s.onDemand && !s.reserved) return ["block", "reserve", "TITAN"];
      if (!s.quote) return ["check", "quote", "TITAN"];
      return ["escalate", "approval", "Titular"];
    case "APOLLO": {
      if (!s.taxConfirmed) return ["block", "tax", "Fiscal"];
      const r = calculate(s.costs ?? {}, 10).result;
      if (!r) return ["check", "cost", "APOLLO"];
      if (r.contribution <= 0) return ["block", "loss", "APOLLO"];
      if (!s.payout) return ["reconcile", "payout", "APOLLO"];
      return ["draft", "review", "Titular"];
    }
    case "PIXEL":
    case "VISION":
      if (!s.rights) return ["block", "rights", "Titular"];
      if (!s.sample || !s.faithful) return ["check", "sample", "MERCURY"];
      if (s.promise !== false) return ["block", "promise", "SENTINEL"];
      return ["draft", "review", "Titular"];
    case "ORION":
      if (!s.offer || !s.current || !s.price)
        return ["check", "offer", "MERCURY"];
      if (!s.rights) return ["block", "rights", "Titular"];
      if (s.promise !== false) return ["block", "promise", "SENTINEL"];
      return ["draft", "review", "Titular"];
    case "IRIS":
      if (s.request === "withdraw") return ["escalate", "withdraw", "Titular"];
      if (s.request === "cancel") return ["escalate", "cancel", "Titular"];
      if (s.request === "return") return ["escalate", "returns", "APOLLO"];
      if (s.request === "delay") return ["check", "delay", "TITAN"];
  }
  return ["block", "unknown", "SENTINEL"];
}

// Reuse the Pix exercise's precedence on its synthetic exception inputs.
export function pixSignals(
  input: Parameters<typeof assessExercise>[0],
): Signals {
  const decision = assessExercise(input).decision;
  if (input.test === null) return { unknownSource: true };
  if (input.test)
    return {
      test: decision === "TESTE EXCLUÍDO",
      unknownSource: decision !== "TESTE EXCLUÍDO",
    };
  return {
    duplicate: input.duplicate,
    uncertain: input.uncertainSubmission,
    paid: input.displayedPaid,
    reconciled: input.reconciled,
  };
}

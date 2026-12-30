// Private training projection from one sanitized observation. No checkout,
// order record, provider call, model call, money movement or fulfillment.
// Other cases below are synthetic desk exercises, not commercial evidence.
const caseId = "checkout-pix-qa-001";
const requirements = [
  [
    "reconciled",
    "Comprovante de pagamento real conciliado com o gateway, moeda e valor, sem disputa",
  ],
  ["skuMatched", "Vínculo inequívoco de variante/SKU comercial validado"],
  ["stockCurrent", "Estoque atual na origem e reserva comprovável"],
  [
    "quoteCurrent",
    "Cotação vigente de produto, taxas, embalagem, frete e prazo",
  ],
  ["approvedCost", "Aprovação humana explícita do custo e gasto"],
  ["approvedDispatch", "Aprovação humana explícita de encaminhamento e envio"],
] as const;
type Evidence = Record<(typeof requirements)[number][0], boolean> & {
  test: boolean | null;
  displayedPaid: boolean;
  duplicate: boolean;
  uncertainSubmission: boolean;
  accepted: boolean;
  tracking: boolean;
  proof: boolean;
};

const blank: Evidence = {
  test: false,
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
const complete: Evidence = {
  ...blank,
  reconciled: true,
  skuMatched: true,
  stockCurrent: true,
  quoteCurrent: true,
  approvedCost: true,
  approvedDispatch: true,
};
export function assessExercise(v: Evidence) {
  const missing = requirements
    .filter(([key]) => v[key] !== true)
    .map(([, text]) => text);
  // Exercise-only outcome, never an execution or transaction permission.
  let decision = "REVISÃO HUMANA";
  if (v.test === true) decision = "TESTE EXCLUÍDO";
  else if (v.test !== false) decision = "ORIGEM INDETERMINADA";
  else if (v.duplicate) decision = "DUPLICADO · NÃO REPETIR";
  else if (v.uncertainSubmission)
    decision = "RESULTADO INCERTO · CONCILIAR ANTES DE RETENTAR";
  else if (v.displayedPaid !== true || missing.length)
    decision = "EVIDÊNCIAS PENDENTES";
  else if (v.accepted && (!v.tracking || !v.proof))
    decision = "ACEITE NÃO COMPROVA EXPEDIÇÃO";
  else if (v.accepted && v.tracking && v.proof)
    decision = "CONFERIR RASTREIO E COMPROVANTE";
  const alerts: { actor: string; action: string }[] = [];
  const notify = (actor: string, action: string) =>
    alerts.push({ actor, action });
  if (v.test === true)
    notify("SENTINEL", "Registrar exclusão do teste; não encaminhar.");
  else if (v.test !== false)
    notify("NEXUS", "Conferir origem e ambiente com o titular.");
  else if (v.duplicate)
    notify(
      "SENTINEL",
      "Conferir chave e decisão já registrada; não repetir evento.",
    );
  else if (v.uncertainSubmission)
    notify(
      "SENTINEL",
      "Interromper; titular reconcilia resposta na origem antes de retentar.",
    );
  else {
    if (v.displayedPaid !== true || v.reconciled !== true)
      notify(
        "APOLLO",
        "Conferir comprovante, moeda, captura e conciliação no gateway.",
      );
    if (
      v.skuMatched !== true ||
      v.stockCurrent !== true ||
      v.quoteCurrent !== true
    )
      notify(
        "TITAN",
        "Conferir SKU, disponibilidade, reserva, custos e cotação vigente.",
      );
    if (v.approvedCost !== true)
      notify("APOLLO", "Solicitar revisão humana do custo; sem gasto.");
    if (v.approvedDispatch !== true)
      notify(
        "NEXUS",
        "Solicitar revisão humana de encaminhamento; sem despacho.",
      );
    if (!alerts.length && v.accepted)
      notify(
        "TITAN",
        "Conferir aceite, rastreio e comprovante; não inferir expedição.",
      );
    if (!alerts.length)
      notify(
        "NEXUS",
        "Consolidar evidências para revisão do titular; sem operação.",
      );
  }
  return {
    decision,
    alerts,
    missing,
    revenue: false,
    supplierOrder: false,
    dispatch: false,
    transaction: false,
    verdict: "NO-GO",
  };
}

const duties = {
  NEXUS:
    "Classificar teste e produção, correlacionar evento único e sequência; encaminhar lacunas para revisão, nunca disparar fornecedor.",
  TITAN:
    "Conferir vínculo comercial, estoque atual e cotação completa; sem aceite do fornecedor não há confirmação, sem rastreio e comprovante não há prova de entrega.",
  APOLLO:
    "Conciliar captura real, moeda, taxas, frete, custo total e repasse; exigir aprovação humana de gasto. Pago em teste não é receita.",
  SENTINEL:
    "Bloquear teste, duplicata e estado incerto; só conciliar na origem antes de retentar. Sem prova e confirmação humana, manter NO-GO.",
} as const;
const actual = assessExercise({ ...blank, test: true });
export function exercise() {
  return {
    id: caseId,
    mode: "Exercício local determinístico · sem execução de IA",
    source:
      "Observação sanitizada do Admin Shopify em 29/12/2026; checkout de teste confirmado pelo titular",
    observation: {
      channel: "Mercado Pago Pix",
      test: true,
      amountCents: 1000,
      currency: "BRL",
      timeline: ["Pendente", "Processado"],
      financialDisplay: "Pago",
      banner: "Pedido de teste — Nenhum pagamento foi processado",
      transactionTest: true,
      paymentProcessed: false,
      debitConfirmed: false,
      creditConfirmed: false,
      inboxConfirmed: false,
      processing: "Não processado",
      itemCount: 1,
      commercialItem: false,
      freight: "Sem frete",
    },
    actual,
    duties: Object.entries(duties).map(([actor, instruction]) => ({
      actor,
      instruction,
    })),
    retry:
      "Evento duplicado: retornar decisão existente. Resultado de envio incerto: conciliar na origem pela mesma chave idempotente; jamais repetir cegamente. Pedido ao fornecedor só após aprovação humana independente. Aceite, rastreio e comprovante precisam ser verificados.",
    counterfactuals: [
      ["Indicador de teste desconhecido", { ...complete, test: null }],
      ["Status Pago sem conciliação", blank],
      ["Vínculo ausente", { ...complete, skuMatched: false }],
      ["Estoque desatualizado", { ...complete, stockCurrent: false }],
      ["Frete/custo/prazo ausentes", { ...complete, quoteCurrent: false }],
      ["Sem aprovação de gasto", { ...complete, approvedCost: false }],
      ["Sem aprovação de envio", { ...complete, approvedDispatch: false }],
      ["Mesmo evento recebido duas vezes", { ...complete, duplicate: true }],
      [
        "Falha de rede após possível envio",
        { ...complete, uncertainSubmission: true },
      ],
      ["Todas as evidências hipotéticas", { ...complete }],
      ["Aceite sem rastreio/comprovante", { ...complete, accepted: true }],
      [
        "Aceite com rastreio/comprovante",
        { ...complete, accepted: true, tracking: true, proof: true },
      ],
    ].map(([label, condition]) => ({
      label,
      ...assessExercise(condition as Evidence),
    })),
    weightsTrained: false,
    providerCalls: 0,
    transaction: false,
    verdict: "NO-GO",
  };
}
export function trainingBoundary(actor: string) {
  if (!Object.hasOwn(duties, actor)) return undefined;
  const instruction = duties[actor as keyof typeof duties];
  return {
    case: caseId,
    mode: "caso de teste sanitizado; não é pedido real nem autorização",
    observed:
      "Teste Shopify confirmado na transação. Nenhum pagamento foi processado. Sem prova de débito, crédito ou expedição. Excluir da receita.",
    instruction,
    required: requirements.map(([, text]) => text),
    gubo: "Catálogo sandbox da própria marca: disponibilidade booleana e preço de referência não comprovam reserva. CEP de cenário sem frete exige bloqueio e revisão humana. Não criar pedido, pagar, movimentar carteira, emitir fiscal ou confirmar produção; nenhum fornecedor homologado.",

    retry:
      "não repetir duplicata; resultado incerto exige conciliação na origem, chave idempotente estável e revisão humana",
    revenue: false,
    supplierOrder: false,
    dispatch: false,
    transaction: false,
    verdict: "NO-GO",
  };
}

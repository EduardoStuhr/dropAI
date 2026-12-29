import { trainingBoundary } from "./exercise.ts";
// These are requirements, never attestations. Change the edition when changing a checklist.
export const edition = 1;
export const procedures = {
  intake: {
    title: "Origem do pedido",
    actor: "NEXUS",
    proof: [
      "Origem autorizada e vínculo com o item",
      "Evento único, sequência e captura confirmada",
    ],
    stop: "Sem integração de pedidos, não iniciar processamento.",
  },
  stock: {
    title: "Estoque e reserva",
    actor: "MERCURY",
    proof: [
      "Variante, quantidade e depósito coincidentes",
      "Saldo recente e reserva confirmada na origem",
    ],
    stop: "Um retrato de catálogo não comprova reserva.",
  },
  dispatch: {
    title: "Separação e expedição",
    actor: "TITAN",
    proof: [
      "Aceite do fornecedor e conferência dos itens",
      "Modalidade de entrega e coleta comprovadas",
    ],
    stop: "Não confundir frete estimado com expedição.",
  },
  delivery: {
    title: "Entrega",
    actor: "TITAN",
    proof: [
      "Evento autorizado da transportadora",
      "Confirmação de entrega sem divergência",
    ],
    stop: "Divergência exige análise humana antes de encerrar.",
  },
  service: {
    title: "Atendimento",
    actor: "IRIS",
    proof: [
      "Base de tratamento e canal autorizado",
      "Caso vinculado, prioridade e resposta revisada",
    ],
    stop: "Não há comunicação externa nem consulta de cliente.",
  },
  cancel: {
    title: "Cancelamento",
    actor: "NEXUS",
    proof: [
      "Confirmação anterior à expedição",
      "Reserva liberada e saldo capturado conciliado",
    ],
    stop: "Após o despacho, avaliar retorno. Não restaurar estoque automaticamente.",
  },
  return: {
    title: "Devolução",
    actor: "IRIS",
    proof: [
      "Retorno autorizado e recebimento documentado",
      "Inspeção da condição e destino do item",
    ],
    stop: "Devolução solicitada não comprova recebimento nem recomposição.",
  },
  refund: {
    title: "Reembolso",
    actor: "APOLLO",
    proof: [
      "Captura original, estornos e saldo remanescente",
      "Comprovante do provedor e conferência independente",
    ],
    stop: "Nunca repetir uma operação ambígua. Conferir valores na origem.",
  },
  settle: {
    title: "Conciliação",
    actor: "APOLLO",
    proof: [
      "Receita, taxas, devoluções e repasse na mesma moeda",
      "Saldo conciliado e ausência de disputa pendente",
    ],
    stop: "Não reconhecer resultado com divergência aberta.",
  },
  incident: {
    title: "Contingência",
    actor: "SENTINEL",
    proof: [
      "Origem da inconsistência e último evento íntegro",
      "Reconciliação e autorização humana para retomada",
    ],
    stop: "Interromper, preservar a trilha e encaminhar para conferência independente.",
  },
} as const;
export type Stage = keyof typeof procedures;
export function operationalBoundary(actor: string) {
  const areas = Object.values(procedures).filter((p) => p.actor === actor);
  return areas.length
    ? {
        orders: null,
        personalData: false,
        transaction: false,
        scope: "Somente análise",
        gap: "Pedidos não integrados",
        proposal: areas.map((p) => p.stop),
        training: trainingBoundary(actor),
      }
    : undefined;
}

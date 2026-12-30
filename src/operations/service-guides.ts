// Private copy is returned only through the owner QA endpoint. It never goes
// into a model prompt or the public static asset bundle. Version all edits.
import { procedures, type Stage } from "./protocol.ts";
import type { Row } from "../core.ts";
export const edition = 1;
const topics = {
  intake: {
    title: "Pedido e confirmação de pagamento",
    route: ["intake", "settle", "stock", "dispatch", "service"],
    risk: "Excluir testes antes de considerar captura. Parar por divergência de valor, moeda, variante, endereço ou disponibilidade.",
    policy:
      "A confirmação do pagamento depende da conciliação com o meio escolhido. Acompanhar separadamente pagamento, preparo e envio.",
    reply:
      "O status de pagamento e a confirmação de envio são etapas diferentes. Ainda não há confirmação suficiente para informar o andamento.",
    needs:
      "Conciliação na origem, variante, validação de destino no canal autorizado e responsável único pelo envio.",
  },
  tracking: {
    title: "Rastreio e entrega",
    route: ["intake", "dispatch", "delivery", "service"],
    risk: "Etiqueta sem coleta não comprova postagem. Interromper se o evento estiver fora de sequência ou sem vínculo com o volume.",
    policy:
      "Informar rastreio apenas após vínculo confirmado com a transportadora. Distinguir preparação, coleta, trânsito e entrega.",
    reply:
      "A criação de uma etiqueta, por si só, não confirma a coleta. A atualização de entrega depende do registro da transportadora.",
    needs:
      "Serviço, volume, evento datado e comprovante de entrega. Tarifa configurada na loja não comprova cotação do fornecedor.",
  },
  late: {
    title: "Atraso ou entrega contestada",
    route: ["service", "delivery", "incident", "intake"],
    risk: "Escalar divergência de entrega ao titular. Não prometer nova data, reenvio ou indenização.",
    policy:
      "Conferir a janela comunicada, o histórico de eventos e a manifestação do destinatário antes de propor uma solução.",
    reply:
      "Uma atualização de rastreio não encerra uma contestação de entrega. A análise precisa considerar o registro da transportadora e a divergência relatada.",
    needs:
      "Janela original comprovada, última movimentação, tentativas e manifestação da transportadora.",
  },
  cancel: {
    title: "Cancelamento",
    route: ["service", "cancel", "dispatch", "refund"],
    risk: "Se houve despacho, seguir o fluxo de reversa. Não liberar estoque ou dinheiro por solicitação isolada.",
    policy:
      "Distinguir solicitação de cancelamento, interrupção confirmada do envio e confirmação financeira.",
    reply:
      "A solicitação de cancelamento depende da verificação da etapa de envio. A confirmação do cancelamento e a de eventual estorno são separadas.",
    needs:
      "Momento do pedido, posição da expedição e confirmação de cancelamento na origem.",
  },
  reverse: {
    title: "Arrependimento, troca e reversa",
    route: ["service", "intake", "return", "refund", "settle"],
    risk: "Escalar ao titular para preservar direitos e prazos. Não condicionar automaticamente a análise de reembolso à inspeção física.",
    policy:
      "Registrar o momento da solicitação, distinguir arrependimento de defeito e orientar o retorno pelo canal validado. Separar o direito à solução da destinação do estoque.",
    reply:
      "A forma de devolução depende da análise da solicitação. A orientação de postagem precisa de um canal confirmado. Não envie documentos ou dados bancários por mensagem.",
    needs:
      "Regra aplicável revisada, canal de retorno, responsabilidade pelo frete reverso, comprovantes de coleta, recebimento e inspeção.",
  },
  settlement: {
    title: "Cobrança, reembolso e disputa",
    route: ["service", "refund", "settle", "incident"],
    risk: "Se houver disputa ou resposta incerta, bloquear repetição. Separar reembolso parcial, estorno e crédito efetivo.",
    policy:
      "Conferir a origem da cobrança e distinguir solicitação, processamento e crédito efetivo. Não afirmar liquidação com base em um status da loja.",
    reply:
      "Um registro de solicitação não comprova crédito em conta. A confirmação financeira depende da consulta ao meio de pagamento responsável.",
    needs:
      "Saldo remanescente conciliado na mesma moeda, referência única, confirmação do gateway e extrato do repasse.",
  },
  duplicate: {
    title: "Duplicidade ou resultado incerto",
    route: ["incident", "intake", "settle", "dispatch"],
    risk: "Parar as tentativas, reconciliar na origem e preservar a primeira decisão. Um único responsável pelo fulfillment.",
    policy:
      "Investigar registros repetidos sem refazer o pedido, a cobrança ou o envio. Manter o incidente aberto até confirmação independente.",
    reply:
      "Dois registros visíveis não bastam para confirmar duas cobranças. A conferência depende da conciliação das movimentações.",
    needs:
      "Correlação do evento e ordem temporal, chave idempotente e decisão anterior do responsável.",
  },
  privacy: {
    title: "Privacidade e canal de contato",
    route: ["service", "incident", "intake"],
    risk: "Escalar exposição ou identidade incerta. Não solicitar documento, endereço, comprovante ou segredo em canal aberto.",
    policy:
      "Indicar finalidade, base de tratamento, retenção, destinatários, canal para exercício de direitos e retirada de consentimento quando aplicável.",
    reply:
      "Para sua segurança, não envie documentos, senhas ou dados de pagamento por mensagem. O atendimento de privacidade requer um canal verificado.",
    needs:
      "Identificação do responsável, base validada, consentimento quando aplicável, política revisada e canal oficial autenticado.",
  },
  contact: {
    title: "Identificação, termos e comunicações",
    route: ["service", "intake", "incident"],
    risk: "Registro de envio não comprova entrega na caixa de entrada. Não assumir que o remetente ou o domínio foi autenticado.",
    policy:
      "Apresentar identificação do responsável e canais validados. Diferenciar mensagens operacionais de marketing e registrar a base aplicável a cada finalidade.",
    reply:
      "Uma mensagem indicada como enviada pode ainda não ter sido entregue. Evite compartilhar dados pessoais até confirmar o canal oficial.",
    needs:
      "Identificação fiscal validada, contato e aviso legal revisados, termos, remetente verificado e teste independente de recebimento.",
  },
} as const satisfies Record<
  string,
  {
    title: string;
    route: readonly Stage[];
    risk: string;
    policy: string;
    reply: string;
    needs: string;
  }
>;
export type Topic = keyof typeof topics;
export const hasTopic = (key: unknown): key is Topic =>
  typeof key === "string" && Object.hasOwn(topics, key);
export const voices = {
  direct: "",
  warm: "Entendo a sua preocupação. ",
} as const;
export function guides(reviews: Row[], saved: Row, enabled: Set<string>) {
  return Object.entries(topics).map(([key, guide]) => {
    const { route, ...info } = guide;
    const steps = route.map((stage) => {
      const step = procedures[stage];
      const last = reviews.find((x) => x.stage === stage);
      return {
        ...step,
        enabled: enabled.has(step.actor),
        readAt: last?.decision === "review" ? last.at : null,
        proofStatus: "N/D",
      };
    });
    // Prioritize unavailable roles, then revoked procedures, then missing reviews.
    // Even full coverage of the procedure leaves all case evidence unknown.
    const unavailable = steps.find((step) => !step.enabled);
    const revoked = route.find((stage) =>
      reviews.some((r) => r.stage === stage && r.decision === "revoke"),
    );
    const first = steps.find((step) => !step.readAt);
    const next = unavailable
      ? "Perfil desligado · " +
        unavailable.actor +
        ". Encaminhar a contingência ao titular."
      : revoked
        ? "Revisão retirada · " +
          procedures[revoked].actor +
          " · " +
          procedures[revoked].title +
          ". Reavaliar o procedimento."
        : first
          ? "Próxima conferência · " + first.actor + " · " + first.title + "."
          : "Procedimentos lidos. Aguardar provas específicas e decisão humana.";
    const prior = saved[key];
    return {
      key,
      ...info,
      steps,
      next,
      copies: { direct: guide.reply, warm: voices.warm + guide.reply },
      version: prior?.version ?? 0,
      saved:
        prior?.action === "save" ? { voice: prior.voice, at: prior.at } : null,
      approval: false,
    };
  });
}

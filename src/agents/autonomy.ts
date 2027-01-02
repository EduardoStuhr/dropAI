// Nível de autonomia dos agentes. Decisão do titular em 31/12/2026: subir do nível 1 para o nível 2 no QA.
// Nível 1: tudo espera o titular.
// Nível 2: os agentes fazem sozinhos as tarefas internas (relatórios, checagens, análises,
// rascunhos e distribuição interna de tarefas entre agentes). Continuam exigindo aprovação
// individual do titular: qualquer alteração na Shopify (MERCURY), resposta a cliente (IRIS),
// gasto de dinheiro ou qualquer coisa que envolva pagamento, publicação ou post de marketing
// e contato com fornecedor. Os tetos de IA não mudam.

import { actions, type Action, type Agent } from "./governance.ts";

export type AutonomyEnv = {
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
  QA_AGENT_AUTONOMY_LEVEL?: string;
  PROD_ACCESS_AUTH_ENABLED?: string;
  PROD_AGENT_AUTONOMY_LEVEL?: string;
  PROD_AGENT_ROUTINES_ENABLED?: string;
};

export const AUTONOMY_LEVELS = Object.freeze({
  1: "Nível 1 · tudo espera aprovação do titular.",
  2: "Nível 2 · tarefas internas livres; ações externas continuam com aprovação do titular.",
});

// Ações externas que sempre exigem aprovação do titular, em qualquer nível.
export const OWNER_APPROVAL_REQUIRED: readonly Action[] = Object.freeze([
  "escrever_shopify",
  "enviar_mensagem_cliente",
  "comprar_fornecedor",
  "pagar_fornecedor",
  "reembolsar_cliente",
  "publicar_conteudo",
  "gastar_anuncio",
  "gerar_midia_paga",
  "contatar_fornecedor",
  "ligar_cron",
  "deploy_producao",
]);

export const LEVEL2_INTERNAL: readonly Action[] = Object.freeze(
  (Object.keys(actions) as Action[]).filter((a) =>
    ["leitura", "rascunho"].includes(actions[a]),
  ),
);

export function autonomyLevel(e: AutonomyEnv): 1 | 2 {
  if (e.AGENT_ENV === "qa" && e.QA_ACCESS_AUTH_ENABLED === "true")
    return e.QA_AGENT_AUTONOMY_LEVEL === "2" ? 2 : 1;
  if (
    e.AGENT_ENV === "production" &&
    e.PROD_ACCESS_AUTH_ENABLED === "true" &&
    e.PROD_AGENT_ROUTINES_ENABLED === "true" &&
    e.PROD_AGENT_AUTONOMY_LEVEL === "2"
  )
    return 2;
  return 1;
}

export type AutonomyDecision = {
  actor: string;
  action: string;
  level: 1 | 2;
  mode: "interno_autonomo" | "aguardando_aprovacao" | "bloqueado";
  ownerApprovalRequired: boolean;
  externalEffect: false;
  reason: string;
};

export function autonomyDecision(
  e: AutonomyEnv,
  actor: Agent | string,
  action: string,
): AutonomyDecision {
  const level = autonomyLevel(e);
  const base = { actor: String(actor), action, level, externalEffect: false as const };
  if (!Object.hasOwn(actions, action))
    return {
      ...base,
      mode: "bloqueado",
      ownerApprovalRequired: false,
      reason: "Ação desconhecida.",
    };
  const cls = actions[action as Action];
  if (cls === "proibida")
    return {
      ...base,
      mode: "bloqueado",
      ownerApprovalRequired: false,
      reason: "Ação proibida para qualquer agente.",
    };
  if (cls === "externa" || OWNER_APPROVAL_REQUIRED.includes(action as Action))
    return {
      ...base,
      mode: "aguardando_aprovacao",
      ownerApprovalRequired: true,
      reason: "Ação externa. Continua exigindo aprovação individual do titular.",
    };
  if (level >= 2)
    return {
      ...base,
      mode: "interno_autonomo",
      ownerApprovalRequired: false,
      reason: "Tarefa interna. No nível 2 o agente executa sozinho, sem efeito externo.",
    };
  return {
    ...base,
    mode: "aguardando_aprovacao",
    ownerApprovalRequired: true,
    reason: "Nível 1. Toda tarefa espera o titular.",
  };
}

export function autonomyBoard(e: AutonomyEnv) {
  const level = autonomyLevel(e);
  return {
    level,
    description: AUTONOMY_LEVELS[level],
    internalAutonomous: level >= 2 ? LEVEL2_INTERNAL : [],
    ownerApprovalRequired: OWNER_APPROVAL_REQUIRED,
    rules: [
      "Relatórios, checagens, análises, rascunhos e distribuição interna de tarefas entre agentes: livres no nível 2.",
      "Alteração na Shopify (MERCURY): aprovação do titular.",
      "Resposta a cliente (IRIS): aprovação do titular.",
      "Gasto de dinheiro ou qualquer pagamento: aprovação do titular. O TITAN nunca paga o C7.",
      "Publicação ou post de marketing: aprovação do titular.",
      "Contato com fornecedor: aprovação do titular.",
      "Tetos de IA mantidos: US$ 3,00 por mês, US$ 0,09 por dia, R$ 20 por mês.",
    ],
    productionEnabled:
      e.AGENT_ENV === "production" &&
      e.PROD_ACCESS_AUTH_ENABLED === "true" &&
      e.PROD_AGENT_ROUTINES_ENABLED === "true" &&
      e.PROD_AGENT_AUTONOMY_LEVEL === "2",
  };
}

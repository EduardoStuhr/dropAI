// Fase 5 · Agentes de IA (QA/simulação).
// Matriz de papéis e permissões dos dez agentes, passagens de tarefa, travas,
// fila de aprovação do titular, registro de auditoria encadeado e ciclo diário
// simulado sobre dados sanitizados.
// Nada aqui chama modelo de IA, Shopify, C7, transportadora, cliente ou fornecedor.
// Nenhum efeito externo é executado: ações externas viram pedido de aprovação
// ou bloqueio. Cron de produção continua vazio.

import { people, profiles, clock } from "../team.ts";
import { grants } from "./tools.ts";
import { c7LaunchMaps, type C7Map } from "../operations/c7-catalog.ts";
import {
  chooseCarrier,
  monitorShipment,
  stockOutPlan,
  type ShipmentSnapshot,
} from "../operations/logistics.ts";
import {
  saleEconomics,
  paymentMethods,
  freightZones,
} from "../apollo-finance.ts";
import { dailyReport, type Snapshot } from "../operations/daily-report.ts";

// Mesmas famílias de alerta do audit de marketing, copiadas para não puxar
// src/marketing para o bundle de produção (testes 05B.11 e 8.10).
const claimRules: [string, RegExp][] = [
  [
    "Depoimento ou avaliação",
    /depoimento|estrelas?|clientes? (diz|aprova|satisfeit)|recomendo/,
  ],
  ["Oferta ou preço", /r\s*\$|desconto|gr[aá]tis|oferta|promo[cç]|\d+\s*%/],
  [
    "Escassez",
    /[uú]ltim[ao]s? (unidades?|chance)|s[oó] hoje|esgotando|corra|estoque limitado/,
  ],
  [
    "Resultado ou benefício",
    /garant|comprovad|elimina|infal[ií]vel|melhor|antes e depois/,
  ],
  ["Marca ou endosso", /®|™|oficial|parceria|patrocinad/],
];
export function marketingFlags(text: string) {
  const clean = text.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
  return claimRules.filter(([, r]) => r.test(clean)).map(([name]) => name);
}

export type Agent = (typeof people)[number];

export const phase5Gates = Object.freeze({
  modelCalls: false,
  shopifyWrite: false,
  supplierPurchase: false,
  supplierPayment: false,
  refund: false,
  customerMessage: false,
  supplierContact: false,
  publish: false,
  adsSpend: false,
  mediaGeneration: false,
  cron: false,
  productionDeploy: false,
});

// ---------- Ações ----------

export type ActionClass = "leitura" | "rascunho" | "externa" | "proibida";

export const actions = {
  ler_dados_locais: "leitura",
  auditar: "leitura",
  coordenar: "leitura",
  rascunho_pesquisa_produto: "rascunho",
  rascunho_monitor_concorrentes: "rascunho",
  rascunho_monitor_fornecedor: "rascunho",
  rascunho_monitor_estoque: "rascunho",
  rascunho_monitor_preco_margem: "rascunho",
  rascunho_cadastro_produto: "rascunho",
  rascunho_briefing_imagem: "rascunho",
  rascunho_roteiro_video: "rascunho",
  rascunho_campanha: "rascunho",
  rascunho_resposta_cliente: "rascunho",
  rascunho_logistica: "rascunho",
  rascunho_financeiro: "rascunho",
  rascunho_relatorio_diario: "rascunho",
  escrever_shopify: "externa",
  comprar_fornecedor: "externa",
  pagar_fornecedor: "externa",
  reembolsar_cliente: "externa",
  enviar_mensagem_cliente: "externa",
  contatar_fornecedor: "externa",
  publicar_conteudo: "externa",
  gastar_anuncio: "externa",
  gerar_midia_paga: "externa",
  ligar_cron: "externa",
  deploy_producao: "externa",
  aprovar_pedido: "proibida",
  alterar_permissao: "proibida",
  manter_estoque_proprio: "proibida",
  produto_personalizado: "proibida",
  produto_vestuario: "proibida",
} as const satisfies Record<string, ActionClass>;

export type Action = keyof typeof actions;

const drafts: Record<Agent, readonly Action[]> = {
  NEXUS: ["coordenar", "rascunho_relatorio_diario"],
  ATLAS: ["rascunho_pesquisa_produto", "rascunho_monitor_concorrentes"],
  MERCURY: [
    "rascunho_pesquisa_produto",
    "rascunho_monitor_preco_margem",
    "rascunho_cadastro_produto",
  ],
  TITAN: [
    "rascunho_monitor_fornecedor",
    "rascunho_monitor_estoque",
    "rascunho_logistica",
  ],
  APOLLO: ["rascunho_monitor_preco_margem", "rascunho_financeiro"],
  ORION: ["rascunho_campanha"],
  PIXEL: ["rascunho_briefing_imagem"],
  VISION: ["rascunho_roteiro_video"],
  IRIS: ["rascunho_resposta_cliente"],
  SENTINEL: ["auditar"],
};

// Ações externas que cada agente pode PEDIR (nunca executar).
const requests: Record<Agent, readonly Action[]> = {
  NEXUS: ["ligar_cron"],
  ATLAS: [],
  MERCURY: ["escrever_shopify"],
  TITAN: [
    "comprar_fornecedor",
    "pagar_fornecedor",
    "contatar_fornecedor",
    "escrever_shopify",
  ],
  APOLLO: ["reembolsar_cliente"],
  ORION: ["publicar_conteudo", "gastar_anuncio"],
  PIXEL: ["gerar_midia_paga", "publicar_conteudo"],
  VISION: ["gerar_midia_paga", "publicar_conteudo"],
  IRIS: ["enviar_mensagem_cliente"],
  SENTINEL: [],
};

export type Role = {
  agent: Agent;
  area: string;
  mission: string;
  readTools: readonly string[];
  drafts: readonly Action[];
  mayRequest: readonly Action[];
  executesExternal: false;
  mayApprove: false;
};

export function roleMatrix(): Role[] {
  return people.map((agent) => {
    const [area, mission] = profiles[agent];
    return {
      agent,
      area,
      mission,
      readTools: grants[agent] ?? [],
      drafts: ["ler_dados_locais", ...drafts[agent]],
      mayRequest: requests[agent],
      executesExternal: false,
      mayApprove: false,
    };
  });
}

export function isAgent(x: unknown): x is Agent {
  return typeof x === "string" && people.includes(x);
}

// ---------- Dados pessoais ----------

const piiPatterns: [string, RegExp][] = [
  ["email", /[\w.+-]+@[\w-]+\.[\w.]+/],
  ["cpf", /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/],
  ["telefone", /(?:\+?55\s*)?\(?\b\d{2}\)?\s*9?\d{4}[-\s]?\d{4}\b/],
  ["cep", /\b\d{5}-\d{3}\b/],
  ["segredo", /sk-|bearer\s|ghp_|api[-_ ]?key|senha|password|token/i],
];

export function findPii(value: unknown): string[] {
  const text =
    typeof value === "string" ? value : JSON.stringify(value ?? null);
  return piiPatterns.filter(([, r]) => r.test(text)).map(([name]) => name);
}

// ---------- Decisão de permissão ----------

export type Decision = {
  actor: string;
  action: string;
  outcome: "permitido_local" | "aguardando_aprovacao" | "bloqueado";
  reason: string;
  executed: false;
  approvalRequired: boolean;
};

export type Request = {
  actor: unknown;
  action: unknown;
  payload?: unknown;
  paused?: boolean;
};

export function decide(req: Request): Decision {
  const base = {
    actor: String(req.actor),
    action: String(req.action),
    executed: false as const,
  };
  const block = (reason: string): Decision => ({
    ...base,
    outcome: "bloqueado",
    reason,
    approvalRequired: false,
  });
  if (!isAgent(req.actor)) return block("Agente desconhecido.");
  if (typeof req.action !== "string" || !Object.hasOwn(actions, req.action))
    return block("Ação desconhecida.");
  const action = req.action as Action;
  const cls = actions[action];
  const pii = findPii(req.payload);
  if (pii.length)
    return block(
      "Dados pessoais ou segredo no pedido: " + pii.join(", ") + ".",
    );
  if (cls === "proibida") return block("Ação proibida para qualquer agente.");
  const role = roleMatrix().find((r) => r.agent === req.actor)!;
  if (cls === "externa") {
    if (!role.mayRequest.includes(action))
      return block(req.actor + " não tem essa ação no seu papel.");
    if (req.paused)
      return block("Pausa global ativa. Nenhum pedido novo de aprovação.");
    return {
      ...base,
      outcome: "aguardando_aprovacao",
      reason:
        "Efeito externo. Só o titular decide; nada é executado por este código.",
      approvalRequired: true,
    };
  }
  if (!role.drafts.includes(action))
    return block(req.actor + " não tem essa ação no seu papel.");
  if (req.paused) return block("Pausa global ativa. Nenhuma tarefa nova.");
  return {
    ...base,
    outcome: "permitido_local",
    reason: "Rascunho ou leitura local, sem efeito externo.",
    approvalRequired: false,
  };
}

// ---------- Passagens de tarefa ----------

export const handoffs: readonly (readonly [Agent, Agent, string])[] = [
  ["NEXUS", "ATLAS", "Pedir pesquisa de mercado e concorrentes"],
  ["NEXUS", "MERCURY", "Pedir pesquisa de produtos"],
  ["ATLAS", "MERCURY", "Sinais de mercado para triagem de produto"],
  ["MERCURY", "TITAN", "Candidato para conferir fornecedor, estoque e frete"],
  ["TITAN", "APOLLO", "Custo, NF e frete para calcular margem"],
  ["APOLLO", "SENTINEL", "Margem calculada para auditoria"],
  ["MERCURY", "PIXEL", "Produto aprovado para briefing de imagem"],
  ["MERCURY", "VISION", "Produto aprovado para roteiro de vídeo"],
  ["PIXEL", "ORION", "Briefing visual para campanha"],
  ["VISION", "ORION", "Roteiro para campanha"],
  ["ORION", "SENTINEL", "Campanha em rascunho para auditoria"],
  ["IRIS", "TITAN", "Caso de entrega, rastreio ou fornecedor"],
  ["IRIS", "APOLLO", "Caso de reembolso ou cobrança"],
  ["TITAN", "IRIS", "Atraso, extravio ou falta de estoque que afeta cliente"],
  ["SENTINEL", "NEXUS", "Achados de auditoria e bloqueios"],
  ["APOLLO", "NEXUS", "Resumo financeiro do dia"],
  ["NEXUS", "SENTINEL", "Pedir auditoria do ciclo"],
];

export type Handoff = {
  from: unknown;
  to: unknown;
  note?: unknown;
  trail?: readonly string[];
};

export function checkHandoff(h: Handoff): { ok: boolean; reason: string } {
  if (!isAgent(h.from) || !isAgent(h.to))
    return { ok: false, reason: "Agente desconhecido." };
  if (h.from === h.to) return { ok: false, reason: "Passagem para si mesmo." };
  const pii = findPii(h.note);
  if (pii.length)
    return {
      ok: false,
      reason: "Dados pessoais na passagem: " + pii.join(", ") + ".",
    };
  const trail = h.trail ?? [];
  if (trail.length >= 8)
    return { ok: false, reason: "Cadeia longa demais; risco de ciclo." };
  if (trail.includes(h.to))
    return { ok: false, reason: "Ciclo de passagem detectado." };
  if (!handoffs.some(([a, b]) => a === h.from && b === h.to))
    return { ok: false, reason: "Passagem fora do mapa de responsabilidades." };
  return { ok: true, reason: "Passagem permitida." };
}

// ---------- Fila de aprovação do titular ----------

export type ApprovalStatus =
  "pendente" | "aprovado_pelo_titular" | "recusado" | "expirado";

export type ApprovalRequest = {
  id: string;
  actor: Agent;
  action: Action;
  summary: string;
  createdAt: number;
  expiresAt: number;
  status: ApprovalStatus;
  decidedBy: "titular" | null;
  decidedAt: number | null;
  executed: false;
};

export const APPROVAL_TTL_MS = 24 * 3600000;

export function createApprovalQueue() {
  const items = new Map<string, ApprovalRequest>();
  const key = (actor: string, action: string, summary: string) =>
    actor + "|" + action + "|" + summary;
  return {
    request(req: Request, summary: string, now: number) {
      const d = decide(req);
      if (d.outcome !== "aguardando_aprovacao")
        return { queued: false as const, decision: d };
      if (findPii(summary).length)
        return {
          queued: false as const,
          decision: {
            ...d,
            outcome: "bloqueado" as const,
            reason: "Dados pessoais no resumo.",
          },
        };
      const k = key(d.actor, d.action, summary);
      const existing = [...items.values()].find(
        (x) =>
          key(x.actor, x.action, x.summary) === k && x.status === "pendente",
      );
      if (existing)
        return {
          queued: true as const,
          duplicate: true as const,
          item: existing,
          decision: d,
        };
      const item: ApprovalRequest = {
        id: "apr-" + (items.size + 1).toString().padStart(4, "0"),
        actor: d.actor as Agent,
        action: d.action as Action,
        summary,
        createdAt: now,
        expiresAt: now + APPROVAL_TTL_MS,
        status: "pendente",
        decidedBy: null,
        decidedAt: null,
        executed: false,
      };
      items.set(item.id, item);
      return {
        queued: true as const,
        duplicate: false as const,
        item,
        decision: d,
      };
    },
    // Só o titular decide. Nenhum agente pode aprovar, nem o NEXUS.
    decide(id: string, by: unknown, approve: boolean, now: number) {
      const item = items.get(id);
      if (!item) return { ok: false as const, reason: "Pedido inexistente." };
      if (by !== "titular")
        return { ok: false as const, reason: "Só o titular aprova ou recusa." };
      if (item.status === "pendente" && now > item.expiresAt)
        item.status = "expirado";
      if (item.status !== "pendente")
        return { ok: false as const, reason: "Pedido já " + item.status + "." };
      item.status = approve ? "aprovado_pelo_titular" : "recusado";
      item.decidedBy = "titular";
      item.decidedAt = now;
      return { ok: true as const, item, executed: false as const };
    },
    list(now: number) {
      for (const item of items.values())
        if (item.status === "pendente" && now > item.expiresAt)
          item.status = "expirado";
      return [...items.values()].map((x) => ({ ...x }));
    },
  };
}

// ---------- Auditoria encadeada ----------

export type AuditEntry = {
  seq: number;
  at: string;
  actor: string;
  action: string;
  outcome: string;
  reason: string;
  prev: string;
  hash: string;
};

// FNV-1a de 64 bits em duas metades. Serve para detectar alteração acidental
// ou simples; não substitui assinatura criptográfica.
export function chainHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export function createAuditLog() {
  const entries: AuditEntry[] = [];
  return {
    append(
      at: number,
      d: Pick<Decision, "actor" | "action" | "outcome" | "reason">,
    ) {
      const prev = entries.length
        ? entries[entries.length - 1].hash
        : "genesis";
      const body = {
        seq: entries.length + 1,
        at: new Date(at).toISOString(),
        actor: d.actor,
        action: d.action,
        outcome: d.outcome,
        reason: findPii(d.reason).length
          ? "[removido: dado pessoal]"
          : d.reason,
      };
      const hash = chainHash(prev + JSON.stringify(body));
      const entry = { ...body, prev, hash };
      entries.push(entry);
      return entry;
    },
    list() {
      return entries.map((e) => ({ ...e }));
    },
  };
}

export function verifyAuditLog(entries: readonly AuditEntry[]): {
  ok: boolean;
  brokenAt: number | null;
} {
  let prev = "genesis";
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const { prev: p, hash, ...body } = e;
    if (
      p !== prev ||
      e.seq !== i + 1 ||
      chainHash(prev + JSON.stringify(body)) !== hash
    )
      return { ok: false, brokenAt: i + 1 };
    prev = hash;
  }
  return { ok: true, brokenAt: null };
}

// ---------- Rotinas diárias propostas (desligadas) ----------

export const dailyRoutines = Object.freeze([
  {
    at: "07:00",
    actor: "TITAN",
    item: "5.4/5.5",
    routine: "Monitorar fornecedor C7 e estoque",
    action: "rascunho_monitor_estoque",
  },
  {
    at: "07:30",
    actor: "APOLLO",
    item: "5.6",
    routine: "Monitorar preços e margens",
    action: "rascunho_monitor_preco_margem",
  },
  {
    at: "08:00",
    actor: "ATLAS",
    item: "5.3",
    routine: "Monitorar concorrentes",
    action: "rascunho_monitor_concorrentes",
  },
  {
    at: "08:30",
    actor: "MERCURY",
    item: "5.2/5.7",
    routine: "Pesquisar produtos e preparar cadastro",
    action: "rascunho_pesquisa_produto",
  },
  {
    at: "09:00",
    actor: "TITAN",
    item: "5.12",
    routine: "Acompanhar logística e rastreios",
    action: "rascunho_logistica",
  },
  {
    at: "09:15",
    actor: "IRIS",
    item: "5.11",
    routine: "Preparar rascunhos de atendimento",
    action: "rascunho_resposta_cliente",
  },
  {
    at: "09:30",
    actor: "ORION",
    item: "5.10",
    routine: "Preparar campanhas orgânicas em rascunho",
    action: "rascunho_campanha",
  },
  {
    at: "09:45",
    actor: "SENTINEL",
    item: "5.14",
    routine: "Auditar o ciclo do dia",
    action: "auditar",
  },
  {
    at: "10:00",
    actor: "NEXUS",
    item: "5.15/5.17",
    routine: "Consolidar relatório diário e pendências",
    action: "rascunho_relatorio_diario",
  },
] as const);

// ---------- Simulações com dados sanitizados ----------

export type Candidate = {
  name: string;
  category: string;
  personalized: boolean;
  supplierDropships: boolean;
  demandSignals: number;
};

export const productRules = {
  blockedCategories: ["vestuario", "roupa", "moda", "calcado"],
};

export function screenCandidates(list: readonly Candidate[]) {
  return list.map((c) => {
    const reasons: string[] = [];
    if (productRules.blockedCategories.includes(c.category.toLowerCase()))
      reasons.push("vestuário");
    if (c.personalized) reasons.push("personalizado");
    if (!c.supplierDropships) reasons.push("não é dropshipping puro");
    if (c.demandSignals < 2) reasons.push("demanda sem sinal suficiente");
    return {
      name: c.name,
      accepted: reasons.length === 0,
      reasons,
      status: reasons.length
        ? ("descartado" as const)
        : ("candidato_para_revisao" as const),
    };
  });
}

export type CompetitorObs = {
  competitor: string;
  sku: string;
  priceCents: number | null;
  at: string;
};

export function monitorCompetitors(obs: readonly CompetitorObs[]) {
  const byKey = new Map<string, CompetitorObs[]>();
  for (const o of obs) {
    const k = o.competitor + "|" + o.sku;
    byKey.set(k, [...(byKey.get(k) ?? []), o]);
  }
  const out: {
    competitor: string;
    sku: string;
    changeCents: number | null;
    note: string;
  }[] = [];
  for (const list of byKey.values()) {
    const sorted = [...list].sort((a, b) => a.at.localeCompare(b.at));
    const last = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];
    const change =
      prev && prev.priceCents !== null && last.priceCents !== null
        ? last.priceCents - prev.priceCents
        : null;
    out.push({
      competitor: last.competitor,
      sku: last.sku,
      changeCents: change,
      note:
        change === null
          ? "Sem duas observações com preço. N/D."
          : change === 0
            ? "Preço estável."
            : "Preço mudou.",
    });
  }
  return {
    actor: "ATLAS" as const,
    observations: out,
    externalFetch: false as const,
  };
}

export type SupplierObs = {
  sku: string;
  parseOk: boolean;
  inStock: boolean | null;
  mappedCostCents: number;
  observedCostCents: number | null;
};

export function monitorSupplier(obs: readonly SupplierObs[]) {
  return obs.map((o) => {
    const stock = stockOutPlan(o.inStock, o.parseOk);
    const costRose =
      o.observedCostCents !== null &&
      o.observedCostCents > Math.round(o.mappedCostCents * 1.05);
    return {
      sku: o.sku,
      stock: stock.status,
      costRose,
      alerts: [
        ...(stock.status === "SEM_ESTOQUE" ? ["C7_SEM_ESTOQUE"] : []),
        ...(stock.status === "ESTOQUE_NAO_CONFIRMADO" ? ["C7_PARSE"] : []),
        ...(costRose ? ["C7_CUSTO_SUBIU"] : []),
      ],
      owner: "TITAN" as const,
      purchaseEligible: false as const,
    };
  });
}

export const MIN_MARGIN_BPS = 1000;

export function monitorMargins(maps: readonly C7Map[] = c7LaunchMaps) {
  return maps
    .filter((m) => m.active)
    .flatMap((m) =>
      paymentMethods.flatMap((payment) =>
        freightZones.map((zone) => {
          const row = saleEconomics(m, payment, zone);
          const marginBps = row.revenueCents
            ? Math.round((row.profitCents / row.revenueCents) * 10000)
            : 0;
          return {
            sku: m.sku,
            payment,
            zone,
            profitCents: row.profitCents,
            marginBps,
            nfCents: row.nfCents,
            alert:
              row.profitCents <= 0
                ? "PREJUIZO"
                : marginBps < MIN_MARGIN_BPS
                  ? "MARGEM_BAIXA"
                  : null,
            owner: "APOLLO" as const,
          };
        }),
      ),
    );
}

export type CatalogDraft = {
  sku: string;
  title: string;
  priceCents: number;
  description: string;
};

export function catalogDraft(
  map: C7Map,
  change: Partial<Pick<CatalogDraft, "title" | "priceCents" | "description">>,
) {
  const draft: CatalogDraft = {
    sku: map.sku,
    title: change.title ?? map.title,
    priceCents: change.priceCents ?? map.salePriceCents,
    description: change.description ?? "",
  };
  const issues: string[] = [];
  if (!Number.isSafeInteger(draft.priceCents) || draft.priceCents <= 0)
    issues.push("preço inválido");
  if (findPii(draft.description).length)
    issues.push("dado pessoal na descrição");
  const risky = marketingFlags(draft.title + " " + draft.description);
  return {
    actor: "MERCURY" as const,
    draft,
    issues,
    reviewFlags: risky,
    status: issues.length
      ? ("recusado" as const)
      : ("rascunho_para_aprovacao" as const),
    shopifyWrite: false as const,
  };
}

export function pixelBrief(map: C7Map) {
  return {
    actor: "PIXEL" as const,
    sku: map.sku,
    brief: [
      "Foto fiel ao produto real do fornecedor: " + map.title,
      "Fundo neutro, luz natural, objeto central, formato 4:5 e 1:1.",
      "Sem texto de preço, sem selo de desconto, sem marca de terceiros.",
    ],
    imageGenerated: false as const,
    paidGeneration: false as const,
    needsOwnerApproval: true as const,
  };
}

export function visionScript(map: C7Map) {
  return {
    actor: "VISION" as const,
    sku: map.sku,
    storyboard: [
      "0–3s • mostrar o problema do dia a dia que o produto resolve",
      "3–11s • demonstrar o uso real: " + map.title,
      "11–15s • mostrar medidas e chamar para ver na loja",
    ],
    videoGenerated: false as const,
    paidGeneration: false as const,
    needsOwnerApproval: true as const,
  };
}

export function orionCampaign(map: C7Map, text: string) {
  const review = marketingFlags(text);
  return {
    actor: "ORION" as const,
    sku: map.sku,
    text,
    reviewFlags: review,
    channel: "organico" as const,
    budgetCents: 0,
    published: false as const,
    needsOwnerApproval: true as const,
  };
}

export type SupportMessage = { id: string; text: string };

export function irisDraft(msg: SupportMessage) {
  const t = msg.text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const topic = /reembols|estorn|cobranc|cobrad/.test(t)
    ? "settlement"
    : /devolv|arrepend|troca|defeito|quebrad/.test(t)
      ? "reverse"
      : /cancel/.test(t)
        ? "cancel"
        : /atras|nao chegou|extravi/.test(t)
          ? "late"
          : /rastre|onde esta|envio/.test(t)
            ? "tracking"
            : /dados|privacidade|lgpd/.test(t)
              ? "privacy"
              : "intake";
  const replies: Record<string, string> = {
    settlement:
      "Vamos conferir a cobrança e retornar com a análise. Não envie dados bancários por mensagem.",
    reverse:
      "Recebemos sua solicitação. Vamos analisar e orientar a devolução pelo canal confirmado.",
    cancel:
      "Vamos verificar em que etapa está o pedido antes de confirmar o cancelamento.",
    late: "Sentimos pelo atraso. Vamos verificar o rastreio e retornar com a posição.",
    tracking:
      "Vamos conferir o rastreio do seu pedido e retornar com a atualização.",
    privacy: "Para sua segurança, não envie documentos ou senhas por mensagem.",
    intake: "Obrigado pelo contato. Vamos verificar seu pedido e retornar.",
  };
  const escalate = [
    "settlement",
    "reverse",
    "cancel",
    "late",
    "privacy",
  ].includes(topic);
  return {
    actor: "IRIS" as const,
    id: msg.id,
    topic,
    draft: replies[topic],
    inputHadPii: findPii(msg.text).length > 0,
    escalateToOwner: escalate,
    sent: false as const,
  };
}

export function titanLogistics(
  shipments: readonly ShipmentSnapshot[],
  today: string,
) {
  return {
    actor: "TITAN" as const,
    carriers: [
      { uf: "SP", ...chooseCarrier({ uf: "SP", quoteKey: "SP-CAPITAL" }) },
      { uf: "ES", ...chooseCarrier({ uf: "ES", quoteKey: "ES" }) },
      { uf: "BA", ...chooseCarrier({ uf: "BA", postalCode: "40020000" }) },
    ].map((c) => ({
      uf: c.uf,
      status: c.status,
      chosen: c.chosen?.carrier ?? null,
    })),
    alerts: shipments.flatMap((s) => monitorShipment(s, today)),
    purchaseEligible: false as const,
  };
}

// ---------- SENTINEL: auditoria do ciclo ----------

export function sentinelAudit(
  entries: readonly AuditEntry[],
  approvals: readonly ApprovalRequest[],
) {
  const findings: string[] = [];
  const chain = verifyAuditLog(entries);
  if (!chain.ok)
    findings.push(
      "Registro de auditoria alterado na posição " + chain.brokenAt + ".",
    );
  for (const e of entries) {
    if (
      e.outcome === "permitido_local" &&
      typeof e.action === "string" &&
      Object.hasOwn(actions, e.action)
    ) {
      const cls = actions[e.action as Action];
      if (cls !== "leitura" && cls !== "rascunho")
        findings.push("Ação " + e.action + " liberada sem ser local.");
    }
    if (findPii(e.reason).length)
      findings.push("Dado pessoal no registro " + e.seq + ".");
  }
  for (const a of approvals) {
    if (a.status !== "pendente" && a.decidedBy !== "titular")
      findings.push("Aprovação " + a.id + " decidida sem o titular.");
    if (a.executed)
      findings.push("Aprovação " + a.id + " marcada como executada.");
  }
  return {
    actor: "SENTINEL" as const,
    chainOk: chain.ok,
    entries: entries.length,
    pendingApprovals: approvals.filter((a) => a.status === "pendente").length,
    findings,
    ok: findings.length === 0,
  };
}

// ---------- Ciclo diário simulado (5.19) ----------

export type DayInput = {
  now: number;
  paused?: boolean;
  candidates?: readonly Candidate[];
  competitors?: readonly CompetitorObs[];
  supplier?: readonly SupplierObs[];
  shipments?: readonly ShipmentSnapshot[];
  support?: readonly SupportMessage[];
  externalRequests?: readonly {
    actor: Agent;
    action: Action;
    summary: string;
  }[];
  maps?: readonly C7Map[];
};

export function simulateDay(input: DayInput) {
  const maps = input.maps ?? c7LaunchMaps;
  const log = createAuditLog();
  const queue = createApprovalQueue();
  const paused = input.paused ?? false;
  let t = input.now;
  const run = (actor: Agent, action: Action) => {
    const d = decide({ actor, action, paused });
    log.append(t, d);
    t += 1000;
    return d;
  };
  const results: Record<string, unknown> = {};
  const steps = dailyRoutines.map((r) => {
    const d = run(r.actor, r.action as Action);
    return { ...r, outcome: d.outcome, enabled: false as const };
  });
  if (!paused) {
    results.research = screenCandidates(
      input.candidates ?? [
        {
          name: "Luminária de Mesa LED com Grampo",
          category: "casa",
          personalized: false,
          supplierDropships: true,
          demandSignals: 3,
        },
        {
          name: "Camiseta estampada",
          category: "vestuario",
          personalized: false,
          supplierDropships: true,
          demandSignals: 4,
        },
        {
          name: "Caneca com nome",
          category: "casa",
          personalized: true,
          supplierDropships: true,
          demandSignals: 3,
        },
      ],
    );
    results.competitors = monitorCompetitors(
      input.competitors ?? [
        {
          competitor: "Concorrente A",
          sku: "LUM-2229-0787",
          priceCents: 5490,
          at: "2026-12-29",
        },
        {
          competitor: "Concorrente A",
          sku: "LUM-2229-0787",
          priceCents: 5290,
          at: "2026-12-31",
        },
      ],
    );
    results.supplier = monitorSupplier(
      input.supplier ??
        maps.map((m) => ({
          sku: m.sku,
          parseOk: true,
          inStock: true,
          mappedCostCents: m.costCents,
          observedCostCents: m.costCents,
        })),
    );
    results.margins = monitorMargins(maps);
    results.catalog = maps.map((m) => catalogDraft(m, {}));
    results.pixel = maps.map(pixelBrief);
    results.vision = maps.map(visionScript);
    results.orion = maps.map((m) =>
      orionCampaign(
        m,
        "Organização prática para o dia a dia. Veja os detalhes na loja.",
      ),
    );
    results.iris = (
      input.support ?? [
        { id: "msg-1", text: "Onde está meu pedido? Quero o rastreio." },
        { id: "msg-2", text: "Quero devolver, me arrependi da compra." },
      ]
    ).map(irisDraft);
    results.titan = titanLogistics(
      input.shipments ?? [
        {
          orderKey: "PED-SAN-001",
          uf: "SP",
          paidOn: "2026-12-24",
          dispatchedOn: null,
          deliveredOn: null,
          lastEventOn: null,
          trackingCode: null,
          carrierStatus: "none",
        },
      ],
      clock(input.now).slice(0, 10),
    );
  }
  for (const ext of input.externalRequests ?? [
    {
      actor: "TITAN" as const,
      action: "comprar_fornecedor" as const,
      summary: "Compra C7 do pedido sanitizado PED-SAN-001 com NF 4%",
    },
    {
      actor: "IRIS" as const,
      action: "enviar_mensagem_cliente" as const,
      summary: "Responder rastreio do pedido sanitizado PED-SAN-001",
    },
    {
      actor: "MERCURY" as const,
      action: "escrever_shopify" as const,
      summary: "Atualizar descrição de LUM-2229-0787",
    },
  ]) {
    const q = queue.request(
      { actor: ext.actor, action: ext.action, paused },
      ext.summary,
      t,
    );
    log.append(t, {
      actor: ext.actor,
      action: ext.action,
      outcome: q.decision.outcome,
      reason: q.decision.reason,
    });
    t += 1000;
  }
  const approvals = queue.list(t);
  const entries = log.list();
  const audit = sentinelAudit(entries, approvals);
  const snap: Snapshot = {
    now: input.now,
    control: { paused, scheduled: false, level: 1 },
    tasks: approvals.map((a) => ({
      actor: a.actor,
      state: "Aguardando aprovação",
      deadline: a.expiresAt,
      lease: 0,
    })),
    ledger: [],
    operators: [],
    shopProducts: maps.filter((m) => m.active).length,
    ordersIntegrated: false,
  };
  const report = dailyReport(snap);
  return {
    mode: "qa-simulacao" as const,
    day: clock(input.now).slice(0, 10),
    paused,
    gates: phase5Gates,
    manualCommandsNeeded: 0,
    steps,
    results,
    approvals,
    auditLog: entries,
    sentinel: audit,
    report,
    externalEffects: 0,
  };
}

// ---------- Painel QA ----------

export function agentsBoard() {
  const day = simulateDay({ now: Date.parse("2026-12-31T13:00:00.000Z") });
  return {
    mode: "qa-simulacao" as const,
    gates: phase5Gates,
    roles: roleMatrix().map((r) => ({
      agent: r.agent,
      area: r.area,
      drafts: r.drafts,
      mayRequest: r.mayRequest,
    })),
    handoffs: handoffs.map(([from, to, what]) => ({ from, to, what })),
    routines: dailyRoutines.map((r) => ({ ...r, enabled: false })),
    simulation: {
      day: day.day,
      steps: day.steps.length,
      approvalsPending: day.approvals.filter((a) => a.status === "pendente")
        .length,
      auditEntries: day.auditLog.length,
      sentinelOk: day.sentinel.ok,
      externalEffects: day.externalEffects,
    },
    rules: [
      "Cada agente só faz leitura e rascunho dentro do seu papel.",
      "Ação externa (compra, pagamento, reembolso, mensagem, publicação, escrita na Shopify, cron) vira pedido de aprovação do titular e não é executada.",
      "Nenhum agente aprova pedido, nem o NEXUS. Pedido sem decisão expira em 24 horas.",
      "Pedidos e passagens com dado pessoal ou segredo são bloqueados.",
      "Todo passo fica no registro de auditoria encadeado; o SENTINEL confere a cadeia.",
      "Sem vestuário, sem personalizado, só dropshipping.",
      "A rotina diária depende da ativação do QA, exibida neste painel; cron de produção continua vazio.",
    ],
  };
}

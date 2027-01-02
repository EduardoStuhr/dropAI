// Fase 5 · ativação dos agentes somente no QA (decisão do titular, 31/12/2026 14:24).
// 1. Rotina diária dos agentes ligada só no QA, por cron próprio. Produção continua sem cron.
// 2. Gasto de IA com teto de R$ 20/mês e teto diário, registrado em D1. No teto, volta ao rascunho sem IA e gera alerta.
// 3. MERCURY grava atualização de produto e IRIS envia resposta ao cliente só depois de aprovação
//    individual do titular, e só contra adaptadores simulados no QA.
// 4. Relatório diário e alertas vão para a caixa de saída de e-mail do titular.
// Produção (AGENT_ENV=production) nunca executa nada disto.

import { clock } from "../team.ts";
import {
  chainHash,
  decide,
  findPii,
  simulateDay,
  verifyAuditLog,
  type Action,
  type Agent,
  type AuditEntry,
} from "./governance.ts";
import { price, models } from "../provider.ts";
import { buildAgentPrompt } from "./skill-packs.ts";
import { readLatestC7Alerts } from "../operations/c7-check.ts";
import { autonomyBoard, autonomyDecision, autonomyLevel, type AutonomyEnv } from "./autonomy.ts";
import { handoffs } from "./governance.ts";
import { c7LaunchMaps } from "../operations/c7-catalog.ts";
import { runProductionDailyCycle } from "./production-cycle.ts";

export const QA_DAILY_CRON = "0 10 * * *"; // 07:00 BRT
export const PROD_DAILY_CRON = QA_DAILY_CRON;
export const PROD_POLL_CRON = "*/15 * * * *";
export const PROD_C7_CRON = "0 */6 * * *";
export const OWNER_EMAIL = "eduardostuhr22@gmail.com";
export const OWNER_EMAIL_FROM = "avisos@storeutilities.com.br";

// ---------- Orçamento de IA ----------
// Teto do titular: R$ 20 por mês. Câmbio conservador: R$ 6,50 por US$ 1
// (acima do câmbio de mercado, então o teto em dólar fica menor).
// R$ 20 / 6,50 = US$ 3,0769 → arredondado para baixo: US$ 3,00 por mês.
// Teto diário: US$ 3,00 / 31 = US$ 0,0967 → US$ 0,09 por dia.
export const AI_BUDGET = Object.freeze({
  monthlyBrl: 20,
  brlPerUsd: 6.5,
  monthlyMicroUsd: 3_000_000,
  dailyMicroUsd: 90_000,
  maxOutputTokens: 300,
  maxCallsPerRun: 1,
  model: models[0],
});

export type ActivationEnv = {
  DB: D1Database;
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
  QA_AGENT_ROUTINES_ENABLED?: string;
  QA_AGENT_AI_ENABLED?: string;
  QA_AGENT_EXECUTION_ENABLED?: string;
  QA_AGENT_EMAIL_ENABLED?: string;
  QA_AGENT_EMAIL_FROM?: string;
  QA_AGENT_AUTONOMY_LEVEL?: string;
  PROD_ACCESS_AUTH_ENABLED?: string;
  PROD_AGENT_ROUTINES_ENABLED?: string;
  PROD_AGENT_AI_ENABLED?: string;
  PROD_AGENT_EMAIL_ENABLED?: string;
  PROD_AGENT_EMAIL_FROM?: string;
  PROD_AGENT_AUTONOMY_LEVEL?: string;
  PROD_FULFILLMENT_READ_ENABLED?: string;
  PROD_C7_CHECK_ENABLED?: string;
  PROD_C7_PAYMENT_POLL_ENABLED?: string;
  PROD_FULFILLMENT_WRITES_ENABLED?: string;
  OPENAI_API_KEY?: string;
  EMAIL?: { send(msg: Record<string, unknown>): Promise<unknown> };
};

// Esquema aditivo, criado só no QA na primeira execução. Fica fora de migrations/
// porque o plano de release oficial exige exatamente 0001–0018.
export const activationSchema: readonly string[] = [
  "CREATE TABLE IF NOT EXISTS agent_runs (\n  day TEXT PRIMARY KEY,\n  started_at INTEGER NOT NULL,\n  finished_at INTEGER,\n  trigger TEXT NOT NULL,\n  status TEXT NOT NULL,\n  ai_status TEXT NOT NULL,\n  summary TEXT\n)",
  "CREATE TABLE IF NOT EXISTS agent_approvals (\n  id TEXT PRIMARY KEY,\n  day TEXT NOT NULL,\n  actor TEXT NOT NULL,\n  action TEXT NOT NULL,\n  summary TEXT NOT NULL,\n  payload TEXT NOT NULL,\n  status TEXT NOT NULL,\n  created_at INTEGER NOT NULL,\n  expires_at INTEGER NOT NULL,\n  decided_by TEXT,\n  decided_at INTEGER,\n  executed INTEGER NOT NULL DEFAULT 0,\n  execution TEXT\n)",
  "CREATE INDEX IF NOT EXISTS agent_approvals_status ON agent_approvals(status, day)",
  "CREATE TABLE IF NOT EXISTS agent_audit (\n  seq INTEGER PRIMARY KEY,\n  day TEXT NOT NULL,\n  at TEXT NOT NULL,\n  actor TEXT NOT NULL,\n  action TEXT NOT NULL,\n  outcome TEXT NOT NULL,\n  reason TEXT NOT NULL,\n  prev TEXT NOT NULL,\n  hash TEXT NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS agent_ai_ledger (\n  id TEXT PRIMARY KEY,\n  day TEXT NOT NULL,\n  month TEXT NOT NULL,\n  actor TEXT NOT NULL,\n  model TEXT NOT NULL,\n  reserved_micro INTEGER NOT NULL,\n  charge_micro INTEGER,\n  input_tokens INTEGER,\n  output_tokens INTEGER,\n  status TEXT NOT NULL,\n  created_at INTEGER NOT NULL\n)",
  "CREATE INDEX IF NOT EXISTS agent_ai_ledger_month ON agent_ai_ledger(month, day)",
  "CREATE TABLE IF NOT EXISTS agent_outbox (\n  id TEXT PRIMARY KEY,\n  day TEXT NOT NULL,\n  kind TEXT NOT NULL,\n  recipient TEXT NOT NULL,\n  subject TEXT NOT NULL,\n  body TEXT NOT NULL,\n  status TEXT NOT NULL,\n  detail TEXT,\n  created_at INTEGER NOT NULL,\n  sent_at INTEGER\n)",
  "CREATE TABLE IF NOT EXISTS agent_shop_sim (\n  sku TEXT PRIMARY KEY,\n  title TEXT NOT NULL,\n  description TEXT NOT NULL,\n  price_cents INTEGER NOT NULL,\n  updated_at INTEGER NOT NULL,\n  approval_id TEXT NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS agent_reply_sim (\n  id TEXT PRIMARY KEY,\n  approval_id TEXT NOT NULL,\n  message_id TEXT NOT NULL,\n  body TEXT NOT NULL,\n  created_at INTEGER NOT NULL\n)",
];

export async function ensureActivationSchema(db: D1Database) {
  for (const sql of activationSchema) await db.prepare(sql).run();
}

export function qaOnly(e: ActivationEnv) {
  return e.AGENT_ENV === "qa" && e.QA_ACCESS_AUTH_ENABLED === "true";
}
export function prodOnly(e: ActivationEnv) {
  return e.AGENT_ENV === "production" && e.PROD_ACCESS_AUTH_ENABLED === "true";
}
export function agentsRuntime(e: ActivationEnv) {
  return qaOnly(e) || prodOnly(e);
}
export function routinesAllowed(e: ActivationEnv) {
  if (qaOnly(e)) return e.QA_AGENT_ROUTINES_ENABLED === "true";
  return (
    prodOnly(e) &&
    e.PROD_AGENT_ROUTINES_ENABLED === "true" &&
    e.PROD_AGENT_AUTONOMY_LEVEL === "2"
  );
}
export function emailSendAllowed(e: ActivationEnv) {
  if (qaOnly(e)) return e.QA_AGENT_EMAIL_ENABLED === "true";
  return prodOnly(e) && e.PROD_AGENT_EMAIL_ENABLED === "true";
}
export function emailFrom(e: ActivationEnv) {
  if (qaOnly(e)) return e.QA_AGENT_EMAIL_FROM;
  if (prodOnly(e) && e.PROD_AGENT_EMAIL_FROM === OWNER_EMAIL_FROM)
    return OWNER_EMAIL_FROM;
  return undefined;
}
export function aiAllowed(e: ActivationEnv) {
  if (qaOnly(e)) return e.QA_AGENT_AI_ENABLED === "true";
  return prodOnly(e) && e.PROD_AGENT_AI_ENABLED === "true";
}

const brtDay = (now: number) => clock(now).slice(0, 10);
const brtMonth = (now: number) => clock(now).slice(0, 7);

// ---------- Gasto ----------

export type Spend = { dayMicroUsd: number; monthMicroUsd: number };

export async function readSpend(db: D1Database, now: number): Promise<Spend> {
  const day = brtDay(now);
  const month = brtMonth(now);
  const sum = async (sql: string, key: string) => {
      const r = await db.prepare(sql).bind(key).first<{ v: number | null }>();
    const v = r?.v;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0)
      throw new Error("Gasto de IA indisponível");
    return v;
  };
  // Soma o livro existente dos agentes (ledger) e o livro novo, para o teto valer para a conta toda.
  const own = (col: string) =>
    `SELECT coalesce(sum(CASE WHEN charge_micro IS NULL THEN reserved_micro ELSE charge_micro END),0) v FROM agent_ai_ledger WHERE ${col}=?`;
  const old = (col: string) =>
    `SELECT coalesce(sum(CASE WHEN charge IS NULL THEN reserved ELSE charge END),0) v FROM ledger WHERE ${col}=?`;
  return {
    dayMicroUsd: (await sum(own("day"), day)) + (await sum(old("day"), day)),
    monthMicroUsd:
      (await sum(own("month"), month)) + (await sum(old("month"), month)),
  };
}

export function budgetDecision(spend: Spend, reserveMicroUsd: number) {
  if (spend.monthMicroUsd + reserveMicroUsd > AI_BUDGET.monthlyMicroUsd)
    return {
      allowed: false as const,
      reason: "Teto mensal de IA (R$ 20) atingido.",
    };
  if (spend.dayMicroUsd + reserveMicroUsd > AI_BUDGET.dailyMicroUsd)
    return { allowed: false as const, reason: "Teto diário de IA atingido." };
  return { allowed: true as const, reason: "Dentro do teto." };
}

export type AiOutcome = {
  status: "ia" | "sem_ia_desligada" | "sem_ia_teto" | "sem_ia_falha";
  text: string | null;
  reason: string;
  chargeMicroUsd: number;
};

export function buildAiRequest(context: string) {
  const body = {
    model: AI_BUDGET.model,
    instructions:
      buildAgentPrompt("NEXUS", { compact: true }) +
      "\nTarefa atual: escreva em português brasileiro um resumo curto (até 6 linhas) do ciclo diário para o titular. Use só os dados fornecidos. Não invente números. Não inclua dados pessoais. Não prometa ações.",
    input: context.slice(0, 6000),
    store: false,
    max_output_tokens: AI_BUDGET.maxOutputTokens,
  };
  const reserved = price(
    AI_BUDGET.model,
    new TextEncoder().encode(JSON.stringify(body)).length + 2048,
    AI_BUDGET.maxOutputTokens,
    0,
  );
  return { body, reserved };
}

export async function aiSummary(
  e: ActivationEnv,
  context: string,
  now: number,
  send: typeof fetch = fetch,
): Promise<AiOutcome> {
  if (agentsRuntime(e)) await ensureActivationSchema(e.DB);
  if (!agentsRuntime(e) || !aiAllowed(e) || !e.OPENAI_API_KEY)
    return {
      status: "sem_ia_desligada",
      text: null,
      reason: "IA dos agentes desligada ou sem chave no QA.",
      chargeMicroUsd: 0,
    };
  const req = buildAiRequest(context);
  const id = "ai-" + brtDay(now) + "-" + now + "-" + crypto.randomUUID();
  // A reserva confere os dois tetos na mesma instrução que grava, inclusive
  // entre execuções concorrentes. Falha de leitura nunca libera a chamada.
  const total = (col: "day" | "month") =>
    "(SELECT coalesce(sum(CASE WHEN charge_micro IS NULL THEN reserved_micro ELSE charge_micro END),0) FROM agent_ai_ledger WHERE " +
    col +
    "=?) + (SELECT coalesce(sum(CASE WHEN charge IS NULL THEN reserved ELSE charge END),0) FROM ledger WHERE " +
    col +
    "=?)";
  try {
  const spend = await readSpend(e.DB, now);
  const b = budgetDecision(spend, req.reserved);
    if (!Number.isSafeInteger(req.reserved) || req.reserved < 0)
      throw new Error("Reserva de IA inválida");
  if (!b.allowed)
    return {
      status: "sem_ia_teto",
      text: null,
      reason: b.reason,
      chargeMicroUsd: 0,
    };
    const day = brtDay(now),
      month = brtMonth(now);
    const reservation = await e.DB.prepare(
      "INSERT INTO agent_ai_ledger(id,day,month,actor,model,reserved_micro,status,created_at) SELECT ?,?,?,?,?,?,?,? WHERE " +
        total("day") +
        " + ? <= ? AND " +
        total("month") +
        " + ? <= ?",
  )
    .bind(
      id,
        day,
        month,
      "NEXUS",
      AI_BUDGET.model,
      req.reserved,
      "reservado",
      now,
        day,
        day,
        req.reserved,
        AI_BUDGET.dailyMicroUsd,
        month,
        month,
        req.reserved,
        AI_BUDGET.monthlyMicroUsd,
    )
    .run();
    if (reservation.meta.changes !== 1) {
      const current = budgetDecision(await readSpend(e.DB, now), req.reserved);
      return {
        status: "sem_ia_teto",
        text: null,
        reason: current.allowed
          ? "Reserva de IA não confirmada."
          : current.reason,
        chargeMicroUsd: 0,
      };
    }
  } catch {
    return {
      status: "sem_ia_falha",
      text: null,
      reason:
        "Não foi possível confirmar o gasto de IA. Nenhuma chamada foi feita.",
      chargeMicroUsd: 0,
    };
  }
  try {
    const r = await send("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + e.OPENAI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(req.body),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    const v: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      // 4xx é recusa conhecida. Em erro do servidor, conserva a reserva.
      const rejected = r.status >= 400 && r.status < 500 && r.status !== 408;
      await e.DB.prepare(
        "UPDATE agent_ai_ledger SET status=?, charge_micro=? WHERE id=?",
      )
        .bind("falha_http_" + r.status, rejected ? 0 : null, id)
        .run();
      return {
        status: "sem_ia_falha",
        text: null,
        reason: "OpenAI respondeu HTTP " + r.status + ".",
        chargeMicroUsd: rejected ? 0 : req.reserved,
      };
    }
    const inputs = v?.usage?.input_tokens;
    const outputs = v?.usage?.output_tokens;
    const known =
      Number.isSafeInteger(inputs) &&
      Number.isSafeInteger(outputs) &&
      inputs >= 0 &&
      outputs >= 0;
    const charge = known
      ? price(AI_BUDGET.model, inputs, outputs, 0)
      : req.reserved;
    const text = (Array.isArray(v?.output) ? v.output : [])
      .flatMap((o: any) => o.content || [])
      .filter(
        (p: any) => p.type === "output_text" && typeof p.text === "string",
      )
      .map((p: any) => p.text)
      .join("\n")
      .trim();
    await e.DB.prepare(
      "UPDATE agent_ai_ledger SET status=?, charge_micro=?, input_tokens=?, output_tokens=? WHERE id=?",
    )
      .bind(
        text ? "concluido" : "sem_texto",
        charge,
        known ? inputs : null,
        known ? outputs : null,
        id,
      )
      .run();
    if (!text || findPii(text).length)
      return {
        status: "sem_ia_falha",
        text: null,
        reason: "Resposta da IA vazia ou com dado pessoal.",
        chargeMicroUsd: charge,
      };
    return {
      status: "ia",
      text: text.slice(0, 1500),
      reason: "Resumo gerado pela IA dentro do teto.",
      chargeMicroUsd: charge,
    };
  } catch {
    // Sem confirmação de uso: mantém a reserva como gasto.
    await e.DB.prepare("UPDATE agent_ai_ledger SET status=? WHERE id=?")
      .bind("falha_rede", id)
      .run()
      .catch(() => {});
    return {
      status: "sem_ia_falha",
      text: null,
      reason: "Falha de rede na chamada de IA.",
      chargeMicroUsd: req.reserved,
    };
  }
}

// ---------- Auditoria persistida ----------

async function lastAudit(db: D1Database) {
  const r = await db
    .prepare("SELECT seq, hash FROM agent_audit ORDER BY seq DESC LIMIT 1")
    .first<{ seq: number; hash: string }>();
  return r ?? { seq: 0, hash: "genesis" };
}

export async function appendAudit(
  db: D1Database,
  day: string,
  at: number,
  d: { actor: string; action: string; outcome: string; reason: string },
) {
  // Only retry when another writer took this sequence number.
  for (let attempt = 0; ; attempt++) {
  const last = await lastAudit(db);
  const body = {
    seq: last.seq + 1,
    at: new Date(at).toISOString(),
    actor: d.actor,
    action: d.action,
    outcome: d.outcome,
    reason: findPii(d.reason).length ? "[removido: dado pessoal]" : d.reason,
  };
  const hash = chainHash(last.hash + JSON.stringify(body));
    try {
  await db
    .prepare(
      "INSERT INTO agent_audit(seq,day,at,actor,action,outcome,reason,prev,hash) VALUES(?,?,?,?,?,?,?,?,?)",
    )
    .bind(
      body.seq,
      day,
      body.at,
      body.actor,
      body.action,
      body.outcome,
      body.reason,
      last.hash,
      hash,
    )
    .run();
    } catch (err) {
      if (attempt >= 12) throw err;
      const current = await lastAudit(db);
      if (current.seq === last.seq) throw err;
      continue;
    }
  return { ...body, day, prev: last.hash, hash };
  }
}

export async function readAudit(db: D1Database): Promise<AuditEntry[]> {
  const r = await db
    .prepare(
      "SELECT seq,at,actor,action,outcome,reason,prev,hash FROM agent_audit ORDER BY seq",
    )
    .all<AuditEntry>();
  return r.results ?? [];
}

// ---------- Adaptadores simulados ----------

export const executionRequirements = Object.freeze({
  mercuryShopify: {
    adapter: "shopify-simulada",
    needed: [
      "App Shopify dedicado e novo para o DROP-AI com escopo write_products (e read_products).",
      "Client ID e secret desse app gravados como secrets só no dropai-qa.",
      "Autorização do titular para ligar a escrita real depois de testar no simulado.",
    ],
    currentAppScopes: ["read_products", "read_inventory", "read_locations"],
  },
  irisCustomerReply: {
    adapter: "canal-simulado",
    needed: [
      "Canal de resposta definido pelo titular (e-mail da loja, chat ou Shopify Inbox).",
      "Para e-mail: domínio de envio configurado no Cloudflare Email Service e remetente da loja.",
      "Leitura de pedidos/clientes autorizada, se a resposta precisar do contato do pedido.",
    ],
  },
});

export async function executeApproved(
  e: ActivationEnv,
  row: {
    id: string;
    actor: string;
    action: string;
    status: string;
    executed: number;
    payload: string;
  },
  now: number,
) {
  if (!qaOnly(e) || e.QA_AGENT_EXECUTION_ENABLED !== "true")
    return {
      executed: false as const,
      reason: "Execução de ações aprovadas desligada ou fora do QA.",
    };
  if (row.status !== "aprovado_pelo_titular" || row.executed)
    return {
      executed: false as const,
      reason: "Só executa ação aprovada pelo titular e ainda não executada.",
    };
  let payload: any = {};
  try {
    payload = JSON.parse(row.payload);
  } catch {
    payload = {};
  }
  if (row.action === "comprar_fornecedor")
    return {
      executed: false as const,
      reason: "O sistema nunca paga o fornecedor. O titular paga cada pedido C7.",
    };
  if (row.actor === "MERCURY" && row.action === "escrever_shopify") {
    const sku = String(payload.sku ?? "");
    const map = c7LaunchMaps.find((m) => m.sku === sku);
    if (!map)
      return { executed: false as const, reason: "SKU fora do mapa C7." };
    const description = String(payload.description ?? "").slice(0, 2000);
    if (findPii(description).length)
      return { executed: false as const, reason: "Dado pessoal na descrição." };
    await e.DB.prepare(
      "INSERT INTO agent_shop_sim(sku,title,description,price_cents,updated_at,approval_id) VALUES(?,?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET title=excluded.title, description=excluded.description, price_cents=excluded.price_cents, updated_at=excluded.updated_at, approval_id=excluded.approval_id",
    )
      .bind(
        sku,
        String(payload.title ?? map.title).slice(0, 200),
        description,
        Number(payload.priceCents ?? map.salePriceCents),
        now,
        row.id,
      )
      .run();
    return {
      executed: true as const,
      adapter: "shopify-simulada",
      realStoreWrite: false as const,
      sku,
    };
  }
  if (row.actor === "IRIS" && row.action === "enviar_mensagem_cliente") {
    const body = String(payload.draft ?? "").slice(0, 2000);
    if (!body || findPii(body).length)
      return {
        executed: false as const,
        reason: "Rascunho vazio ou com dado pessoal.",
      };
    await e.DB.prepare(
      "INSERT OR IGNORE INTO agent_reply_sim(id,approval_id,message_id,body,created_at) VALUES(?,?,?,?,?)",
    )
      .bind(
        "reply-" + row.id,
        row.id,
        String(payload.messageId ?? ""),
        body,
        now,
      )
      .run();
    return {
      executed: true as const,
      adapter: "canal-simulado",
      realCustomerSend: false as const,
    };
  }
  return {
    executed: false as const,
    reason: "Ação sem execução automática. Continua manual pelo titular.",
  };
}

// ---------- Caixa de saída de e-mail ----------

export async function queueEmail(
  db: D1Database,
  day: string,
  kind: "relatorio" | "alertas",
  subject: string,
  body: string,
  now: number,
) {
  const id = kind + "-" + day;
  await db
    .prepare(
      "INSERT OR IGNORE INTO agent_outbox(id,day,kind,recipient,subject,body,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .bind(
      id,
      day,
      kind,
      OWNER_EMAIL,
      subject.slice(0, 200),
      body.slice(0, 20000),
      "pendente",
      now,
    )
    .run();
  return id;
}

// Amostras nunca são enviadas. Garante o prefixo [AMOSTRA] no assunto para não confundir com pedido real.
export async function markSampleEmails(db: D1Database) {
  const rows =
    (
      await db
        .prepare(
          "SELECT id,subject FROM agent_outbox WHERE (status='amostra_sem_envio' OR subject LIKE '%AMOSTRA%') AND subject NOT LIKE '[AMOSTRA]%'",
        )
        .all<{ id: string; subject: string }>()
    ).results ?? [];
  for (const row of rows)
    await db
      .prepare("UPDATE agent_outbox SET subject=? WHERE id=?")
      .bind(("[AMOSTRA] " + row.subject).slice(0, 200), row.id)
      .run();
  await db
    .prepare(
      "UPDATE agent_outbox SET status='amostra_sem_envio', detail='Amostra do QA; não enviada.' WHERE status IN ('pendente','bloqueado_configuracao','falhou') AND (subject LIKE '[AMOSTRA]%' OR kind LIKE '%amostra%')",
    )
    .run();
  return rows.length;
}

export async function deliverOutbox(e: ActivationEnv, now: number) {
  await markSampleEmails(e.DB);
  const rows =
    (
      await e.DB.prepare(
        "SELECT id,recipient,subject,body FROM agent_outbox WHERE status IN ('pendente','bloqueado_configuracao','falhou') AND status <> 'amostra_sem_envio' AND subject NOT LIKE '[AMOSTRA]%' ORDER BY created_at LIMIT 10",
      ).all<{ id: string; recipient: string; subject: string; body: string }>()
    ).results ?? [];
  const results: { id: string; status: string; detail: string }[] = [];
  for (const row of rows) {
    let status = "bloqueado_configuracao";
    let detail = "";
    const from = emailFrom(e);
    if (!emailSendAllowed(e))
      detail = "Envio de e-mail desligado ou fora do ambiente autorizado.";
    else if (!e.EMAIL || !from)
      detail = "Sem binding de envio ou remetente configurado.";
    else if (row.recipient !== OWNER_EMAIL)
      detail = "Destinatário fora da lista permitida.";
    else {
      const claimed = await e.DB.prepare(
        "UPDATE agent_outbox SET status='enviando', detail='' WHERE id=? AND status IN ('pendente','bloqueado_configuracao','falhou')",
      )
        .bind(row.id)
        .run();
      if (claimed.meta.changes !== 1) continue;
      try {
        await e.EMAIL.send({
          to: OWNER_EMAIL,
          from: { email: from, name: prodOnly(e) ? "DROP-AI" : "DROP-AI QA" },
          subject: row.subject,
          text: row.body,
        });
        status = "enviado";
      } catch {
        // A resposta perdida pode ocultar um envio concluído: não reenviar sozinho.
        status = "incerto";
        detail = "Envio não confirmado. Conferir antes de reenviar.";
      }
    }
    await e.DB.prepare(
      "UPDATE agent_outbox SET status=?, detail=?, sent_at=? WHERE id=? AND status NOT IN ('enviado')" +
        (status === "bloqueado_configuracao"
          ? " AND status IN ('pendente','bloqueado_configuracao','falhou')"
          : ""),
    )
      .bind(status, detail, status === "enviado" ? now : null, row.id)
      .run();
    results.push({ id: row.id, status, detail });
  }
  return results;
}

// ---------- Ciclo diário ----------

const brl = (micro: number) => "US$ " + (micro / 1e6).toFixed(4);

export async function runDailyCycle(
  e: ActivationEnv,
  trigger: string,
  now = Date.now(),
  send: typeof fetch = fetch,
) {
  if (!routinesAllowed(e))
    return {
      ran: false as const,
      reason: "Rotinas dos agentes desligadas ou fora do ambiente autorizado.",
    };
  if (prodOnly(e)) return runProductionDailyCycle(e, trigger, now, send);
  await ensureActivationSchema(e.DB);
  const day = brtDay(now);
  const claim = await e.DB.prepare(
    "INSERT OR IGNORE INTO agent_runs(day,started_at,trigger,status,ai_status) VALUES(?,?,?,?,?)",
  )
    .bind(day, now, trigger, "em_execucao", "pendente")
    .run();
  if (!claim.meta.changes)
    return { ran: false as const, reason: "Ciclo do dia já executado.", day };

  try {
  // A pausa do motor legado não bloqueia a rotina do QA: ela tem flag própria.
    const c7 = await readLatestC7Alerts(e.DB, true).catch(() => [
      {
        code: "C7_INDISPONIVEL",
        actor: "SENTINEL",
        text: "Não foi possível ler as conferências do C7. Estoque e custo N/D.",
      },
    ]);
  const sim = simulateDay({ now, paused: false });

  // Nível 2: distribuição interna de tarefas entre agentes acontece sem aprovação.
  // Não cria efeito externo; só registra a passagem no log de auditoria.
  if (autonomyLevel(e as AutonomyEnv) >= 2)
    for (const [from, to, note] of handoffs) {
      const d = autonomyDecision(e as AutonomyEnv, from, "coordenar");
      await appendAudit(e.DB, day, now, {
        actor: from,
        action: "distribuir_tarefa_interna",
        outcome: d.mode,
        reason: "Nível 2 · " + from + " → " + to + " · " + note,
      });
    }

  // Rascunhos e pedidos de aprovação do dia.
  for (const s of sim.steps)
    await appendAudit(e.DB, day, now, {
      actor: s.actor,
      action: s.action,
      outcome: s.outcome,
      reason: "Rotina diária " + s.at + " · " + s.routine,
    });

  const iris = ((sim.results as any).iris ?? []) as {
    id: string;
    topic: string;
    draft: string;
  }[];
  const catalog = ((sim.results as any).catalog ?? []) as {
    draft: {
      sku: string;
      title: string;
      priceCents: number;
      description: string;
    };
  }[];
  const proposals: {
    actor: Agent;
    action: Action;
    summary: string;
    payload: unknown;
  }[] = [];
  {
    const lum =
      catalog.find((c) => c.draft.sku === "LUM-2229-0787") ?? catalog[0];
    if (lum)
      proposals.push({
        actor: "MERCURY",
        action: "escrever_shopify",
        summary:
            "Simulação QA · Atualizar descrição de " +
            lum.draft.sku +
            " (rascunho do dia)",
        payload: {
          sku: lum.draft.sku,
          title: lum.draft.title,
          priceCents: lum.draft.priceCents,
          description:
            lum.draft.description ||
            lum.draft.title +
              ". Confira medidas e conteúdo da embalagem antes de comprar.",
        },
      });
    for (const m of iris)
      proposals.push({
        actor: "IRIS",
        action: "enviar_mensagem_cliente",
          summary:
            "Simulação QA · Responder mensagem sanitizada " +
            m.id +
            " (" +
            m.topic +
            ")",
        payload: { messageId: m.id, draft: m.draft },
      });
  }
  let n = 0;
  for (const p of proposals) {
    n++;
      const d = decide({
        actor: p.actor,
        action: p.action,
        payload: p.payload,
      });
    const id = "apr-" + day + "-" + String(n).padStart(2, "0");
    if (d.outcome === "aguardando_aprovacao")
      await e.DB.prepare(
        "INSERT OR IGNORE INTO agent_approvals(id,day,actor,action,summary,payload,status,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)",
      )
        .bind(
          id,
          day,
          p.actor,
          p.action,
          p.summary,
          JSON.stringify(p.payload),
          "pendente",
          now,
          now + 24 * 3600000,
        )
        .run();
    await appendAudit(e.DB, day, now, {
      actor: p.actor,
      action: p.action,
      outcome: d.outcome,
      reason: d.reason,
    });
  }

  await e.DB.prepare(
    "UPDATE agent_approvals SET status='expirado' WHERE status='pendente' AND expires_at<?",
  )
    .bind(now)
    .run();
  const pending =
    (
      await e.DB.prepare(
        "SELECT id,actor,action,summary FROM agent_approvals WHERE status='pendente' ORDER BY id",
      ).all<{ id: string; actor: string; action: string; summary: string }>()
    ).results ?? [];

  // Resumo por IA, com teto. A contagem é a mesma da lista do relatório.
  const context = JSON.stringify({
    dia: day,
    rotinas: sim.steps.map(
      (s) => s.at + " " + s.actor + " " + s.routine + " " + s.outcome,
    ),
    alertas: [
      ...sim.report.alerts.map((a) => a.code + ": " + a.text),
      ...c7.map((a) => a.code + ": " + a.text),
    ],
    aprovacoesPendentes: pending.length,
  });
  const ai = await aiSummary(e, context, now, send);
  await appendAudit(e.DB, day, now, {
    actor: "NEXUS",
    action: "resumo_ia",
    outcome: ai.status,
    reason: ai.reason,
  });
    const spend = await readSpend(e.DB, now).catch(() => null);
  const alerts = [
      ...(!spend
        ? [
            "IA_GASTO_INDISPONIVEL · Gasto de IA N/D. Conferir o livro de gastos.",
          ]
        : []),
    ...sim.report.alerts.map((a) => a.code + " · " + a.text),
    ...c7.map((a) => a.code + " · " + a.text),
    ...(ai.status === "sem_ia_teto"
      ? [
          "IA_TETO · " +
            ai.reason +
            " Os agentes seguiram com rascunhos sem IA.",
        ]
      : []),
  ];
  const reportText = [
    "DROP-AI QA · Relatório diário dos agentes · " + day + " (BRT)",
    "",
      "Simulação com dados sanitizados: rotinas e aprovações não representam pedidos ou mensagens reais.",
      "",
    "Rotinas:",
    ...sim.steps.map(
      (s) => "- " + s.at + " " + s.actor + ": " + s.routine + " → " + s.outcome,
    ),
    "",
    "Resumo: " + (ai.text ?? "sem IA (" + ai.reason + ")"),
    "",
    "Aprovações pendentes (" + pending.length + "):",
    ...pending.map(
      (p) =>
        "- " + p.id + " · " + p.actor + " · " + p.action + " · " + p.summary,
    ),
    "",
    "Gasto de IA hoje: " +
        (spend ? brl(spend.dayMicroUsd) : "N/D") +
      " · no mês: " +
        (spend ? brl(spend.monthMicroUsd) : "N/D") +
      " · teto mensal R$ 20 (US$ 3,00).",
    "Pedidos, receita e margem reais: N/D.",
    "",
    "Alertas (" + alerts.length + "):",
    ...(alerts.length ? alerts.map((a) => "- " + a) : ["- nenhum"]),
    "",
    "Nenhuma ação externa foi executada sem aprovação. Produção continua desligada.",
  ].join("\n");
  await queueEmail(
    e.DB,
    day,
    "relatorio",
    "[DROP-AI QA] Relatório diário " + day,
    reportText,
    now,
  );
  if (alerts.length)
    await queueEmail(
      e.DB,
      day,
      "alertas",
      "[DROP-AI QA] " + alerts.length + " alerta(s) em " + day,
      alerts.map((a) => "- " + a).join("\n"),
      now,
    );
  const delivery = await deliverOutbox(e, now);

  const audit = verifyAuditLog(await readAudit(e.DB));
  const summary = {
    steps: sim.steps.length,
    proposals: n,
    pending: pending.length,
    ai: ai.status,
    emails: delivery,
    auditOk: audit.ok,
  };
  await e.DB.prepare(
    "UPDATE agent_runs SET finished_at=?, status=?, ai_status=?, summary=? WHERE day=?",
  )
    .bind(Date.now(), "concluido", ai.status, JSON.stringify(summary), day)
    .run();
  return { ran: true as const, day, ...summary };
  } catch (err) {
    // Não repete automaticamente: a execução pode já ter chamado a IA ou enviado e-mail.
    await e.DB.prepare(
      "UPDATE agent_runs SET finished_at=?, status='falhou', summary=? WHERE day=? AND status='em_execucao'",
    )
      .bind(
        Date.now(),
        JSON.stringify({
          error:
            "Ciclo interrompido. Conferir auditoria, gastos e caixa de saída antes de qualquer nova execução.",
        }),
        day,
      )
      .run()
      .catch(() => {});
    throw err;
  }
}

// ---------- Painel e decisões do titular ----------

export async function activationBoard(e: ActivationEnv, now = Date.now()) {
  if (agentsRuntime(e)) await ensureActivationSchema(e.DB).catch(() => {});
  const unavailable: string[] = [];
  const q = async <T>(label: string, sql: string, ...args: unknown[]) => {
    try {
      return ((
        await e.DB.prepare(sql)
          .bind(...args)
          .all<T>()
      ).results ?? []) as T[];
    } catch {
      unavailable.push(label);
      return [] as T[];
    }
  };
  await e.DB.prepare(
    "UPDATE agent_approvals SET status='expirado' WHERE status='pendente' AND expires_at<?",
  )
    .bind(now)
    .run()
    .catch(() => {});
  const spend = await readSpend(e.DB, now).catch(() => null);
  if (!spend) unavailable.push("gasto de IA");
  const audit = await readAudit(e.DB)
    .then((entries) => verifyAuditLog(entries))
    .catch(() => {
      unavailable.push("auditoria");
      return { ok: false, brokenAt: null };
    });
  const runs = await q(
    "ciclos",
    "SELECT day,trigger,status,ai_status,summary FROM agent_runs ORDER BY day DESC LIMIT 7",
  );
  const approvals = await q(
    "aprovações",
    "SELECT id,day,actor,action,summary,status,decided_by,executed,execution FROM agent_approvals ORDER BY created_at DESC LIMIT 40",
  );
  const outbox = await q(
    "e-mails",
    "SELECT id,day,kind,recipient,subject,status,detail FROM agent_outbox ORDER BY created_at DESC LIMIT 14",
  );
  return {
    mode: prodOnly(e) ? ("producao" as const) : ("qa" as const),
    unavailable,
    enabled: routinesAllowed(e),
    flags: {
      routines: qaOnly(e)
        ? e.QA_AGENT_ROUTINES_ENABLED === "true"
        : e.PROD_AGENT_ROUTINES_ENABLED === "true",
      ai: aiAllowed(e),
      execution: qaOnly(e) && e.QA_AGENT_EXECUTION_ENABLED === "true",
      email: emailSendAllowed(e),
    },
    cron: QA_DAILY_CRON,
    autonomy: autonomyBoard(e as AutonomyEnv),
    budget: {
      ...AI_BUDGET,
      spentTodayMicroUsd: spend ? spend.dayMicroUsd : null,
      spentMonthMicroUsd: spend ? spend.monthMicroUsd : null,
    },
    runs,
    approvals,
    outbox,
    audit,
    requirements: executionRequirements,
  };
}

export async function decideApproval(
  e: ActivationEnv,
  b: { id?: unknown; decision?: unknown },
  now = Date.now(),
) {
  if (!agentsRuntime(e)) return { ok: false as const, error: "Ambiente não autorizado." };
  await ensureActivationSchema(e.DB);
  if (
    typeof b.id !== "string" ||
    !/^apr-\d{4}-\d{2}-\d{2}-\d{2}$/.test(b.id) ||
    !["aprovar", "recusar"].includes(String(b.decision))
  )
    return { ok: false as const, error: "Pedido inválido." };
  await e.DB.prepare(
    "UPDATE agent_approvals SET status='expirado' WHERE status='pendente' AND expires_at<?",
  )
    .bind(now)
    .run();
  const row = await e.DB.prepare(
    "SELECT id,actor,action,status,executed,payload FROM agent_approvals WHERE id=?",
  )
    .bind(b.id)
    .first<any>();
  if (!row) return { ok: false as const, error: "Pedido inexistente." };
  if (row.status !== "pendente")
    return { ok: false as const, error: "Pedido já " + row.status + "." };
  const approve = b.decision === "aprovar";
  const upd = await e.DB.prepare(
    "UPDATE agent_approvals SET status=?, decided_by='titular', decided_at=? WHERE id=? AND status='pendente'",
  )
    .bind(approve ? "aprovado_pelo_titular" : "recusado", now, b.id)
    .run();
  if (!upd.meta.changes)
    return { ok: false as const, error: "Pedido já decidido." };
  await appendAudit(e.DB, brtDay(now), now, {
    actor: "titular",
    action: row.action,
    outcome: approve ? "aprovado_pelo_titular" : "recusado",
    reason: "Decisão do titular sobre " + b.id + ".",
  });
  let execution: unknown = null;
  if (approve) {
    execution = await executeApproved(
      e,
      { ...row, status: "aprovado_pelo_titular" },
      now,
    );
    const done = (execution as any).executed === true;
    await e.DB.prepare(
      "UPDATE agent_approvals SET executed=?, execution=? WHERE id=?",
    )
      .bind(done ? 1 : 0, JSON.stringify(execution), b.id)
      .run();
    await appendAudit(e.DB, brtDay(now), now, {
      actor: row.actor,
      action: row.action,
      outcome: done ? "executado_simulado" : "nao_executado",
      reason: String(
        (execution as any).reason ?? (execution as any).adapter ?? "",
      ),
    });
  }
  return {
    ok: true as const,
    id: b.id,
    status: approve ? "aprovado_pelo_titular" : "recusado",
    execution,
  };
}

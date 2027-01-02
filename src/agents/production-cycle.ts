// Ciclo diário de produção: só dados reais. Sem simulação, sem amostra, sem compra TITAN.
import { readLatestC7Alerts } from "../operations/c7-check.ts";
import { productionOrdersSummary } from "../operations/shopify-fulfillment.ts";
import { c7PaymentBoard } from "../operations/c7-payment-request.ts";
import { findPii } from "./governance.ts";
import {
  AI_BUDGET,
  OWNER_EMAIL,
  aiSummary,
  appendAudit,
  deliverOutbox,
  ensureActivationSchema,
  queueEmail,
  readAudit,
  readSpend,
  routinesAllowed,
  type ActivationEnv,
} from "./activation.ts";
import { verifyAuditLog } from "./governance.ts";
import { autonomyBoard, autonomyDecision, type AutonomyEnv } from "./autonomy.ts";
import { handoffs } from "./governance.ts";
import { clock } from "../team.ts";

const money = (cents: number) => "R$ " + (cents / 100).toFixed(2).replace(".", ",");
const usd = (micro: number) => "US$ " + (micro / 1e6).toFixed(4);
const ALERT_KEY = "production/agent-alerts/v1";

async function priorAlerts(db: D1Database) {
  try {
    const raw = await db.prepare("SELECT value FROM records WHERE name=?").bind(ALERT_KEY).first<string>("value");
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

async function saveAlerts(db: D1Database, alerts: string[]) {
  await db
    .prepare("INSERT OR REPLACE INTO records(name,value) VALUES(?,?)")
    .bind(ALERT_KEY, JSON.stringify(alerts))
    .run();
}

export async function runProductionDailyCycle(
  e: ActivationEnv,
  trigger: string,
  now = Date.now(),
  send: typeof fetch = fetch,
) {
  if (!routinesAllowed(e) || e.AGENT_ENV !== "production")
    return { ran: false as const, reason: "Rotinas de produção desligadas." };
  await ensureActivationSchema(e.DB);
  const day = clock(now).slice(0, 10);
  const claim = await e.DB.prepare(
    "INSERT OR IGNORE INTO agent_runs(day,started_at,trigger,status,ai_status) VALUES(?,?,?,?,?)",
  )
    .bind(day, now, trigger, "em_execucao", "pendente")
    .run();
  if (!claim.meta.changes)
    return { ran: false as const, reason: "Ciclo do dia já executado.", day };

  try {
    if (autonomyDecision(e as AutonomyEnv, "NEXUS", "coordenar").mode === "interno_autonomo")
      for (const [from, to, note] of handoffs) {
        await appendAudit(e.DB, day, now, {
          actor: from,
          action: "distribuir_tarefa_interna",
          outcome: "interno_autonomo",
          reason: "Nível 2 · " + from + " → " + to + " · " + note,
        });
      }

    const commercial = await productionOrdersSummary(e as any, send);
    const c7 = await readLatestC7Alerts(e.DB, true).catch(() => [
      {
        code: "C7_INDISPONIVEL",
        actor: "SENTINEL",
        text: "Não foi possível ler as conferências do C7.",
      },
    ]);
    const payments = await c7PaymentBoard(e).catch(() => ({ requests: [] as any[] }));
    const waiting = (payments.requests ?? []).filter(
      (r: any) => r.status === "aguardando_pagamento_titular" && !r.sample,
    );

    const readOff = commercial.orders === null;
    const orders = readOff ? 0 : commercial.orders;
    const revenue = readOff ? 0 : (commercial.revenueCents ?? 0);
    const margin = readOff ? 0 : (commercial.marginCents ?? 0);
    const alerts = [
      ...c7.map((a) => a.code + " · " + a.text),
      ...(waiting.length
        ? ["C7_PAGAMENTO · " + waiting.length + " pedido(s) aguardando seu pagamento no C7."]
        : []),
    ].filter((text) => !findPii(text).length);

    const previous = await priorAlerts(e.DB);
    const fresh = alerts.filter((a) => !previous.includes(a));
    await saveAlerts(e.DB, alerts);

    const pending =
      (
        await e.DB.prepare(
          "SELECT id,actor,action,summary FROM agent_approvals WHERE status='pendente' ORDER BY id",
        ).all<{ id: string; actor: string; action: string; summary: string }>()
      ).results ?? [];

    const context = JSON.stringify({
      dia: day,
      pedidos: orders,
      receita: revenue,
      margemEstimada: margin,
      alertas: fresh,
      aprovacoesPendentes: pending.length,
      pagamentosC7Pendentes: waiting.length,
    });
    const ai = await aiSummary(e, context, now, send);
    await appendAudit(e.DB, day, now, {
      actor: "NEXUS",
      action: "resumo_ia",
      outcome: ai.status,
      reason: ai.reason,
    });

    const spend = await readSpend(e.DB, now).catch(() => null);
    const reportText = [
      "DROP-AI · Relatório diário dos agentes · " + day + " (BRT)",
      "",
      readOff
        ? "Leitura de pedidos desligada. Ligue PROD_FULFILLMENT_READ_ENABLED para números reais."
        : "Pedidos reais: " + orders,
      readOff ? "Receita: leitura desligada." : "Receita: " + money(revenue),
      readOff ? "Margem estimada: leitura desligada." : "Margem estimada: " + money(margin),
      commercial.reason,
      "",
      "Resumo: " + (ai.text ?? "sem IA (" + ai.reason + ")"),
      "",
      "Aprovações pendentes (" + pending.length + "):",
      ...(pending.length
        ? pending.map((p) => "- " + p.id + " · " + p.actor + " · " + p.action + " · " + p.summary)
        : ["- nenhuma"]),
      "",
      "Pagamentos C7 aguardando o titular: " + waiting.length,
      "O TITAN nunca compra nem paga o C7. O pagamento é sempre do Eduardo.",
      "",
      "Gasto de IA hoje: " +
        (spend ? usd(spend.dayMicroUsd) : "N/D") +
        " · no mês: " +
        (spend ? usd(spend.monthMicroUsd) : "N/D") +
        " · teto mensal R$ 20 (US$ 3,00) · teto diário US$ 0,09.",
      "",
      "Alertas novos (" + fresh.length + "):",
      ...(fresh.length ? fresh.map((a) => "- " + a) : ["- nenhum alerta novo"]),
      previous.length && !fresh.length
        ? "Os alertas já enviados em dia anterior não foram repetidos."
        : "",
      "",
      "Nível 2: relatórios e checagens internas. Shopify, cliente, gasto, publicação e fornecedor continuam com aprovação do titular.",
      "Destino de e-mail: " + OWNER_EMAIL,
    ]
      .filter((line) => line !== "")
      .join("\n");

    await queueEmail(e.DB, day, "relatorio", "[DROP-AI] Relatório diário " + day, reportText, now);
    if (fresh.length)
      await queueEmail(
        e.DB,
        day,
        "alertas",
        "[DROP-AI] " + fresh.length + " alerta(s) novo(s) em " + day,
        fresh.map((a) => "- " + a).join("\n"),
        now,
      );
    const delivery = await deliverOutbox(e, now);
    const audit = verifyAuditLog(await readAudit(e.DB));
    const summary = {
      orders,
      revenueCents: revenue,
      marginCents: margin,
      pending: pending.length,
      alerts: fresh.length,
      ai: ai.status,
      emails: delivery,
      auditOk: audit.ok,
      autonomy: autonomyBoard(e as AutonomyEnv).level,
      budget: AI_BUDGET.monthlyMicroUsd,
    };
    await e.DB.prepare(
      "UPDATE agent_runs SET finished_at=?, status=?, ai_status=?, summary=? WHERE day=?",
    )
      .bind(Date.now(), "concluido", ai.status, JSON.stringify(summary), day)
      .run();
    return { ran: true as const, day, ...summary };
  } catch (err) {
    await e.DB.prepare(
      "UPDATE agent_runs SET finished_at=?, status='falhou', summary=? WHERE day=? AND status='em_execucao'",
    )
      .bind(
        Date.now(),
        JSON.stringify({
          error: "Ciclo interrompido. Conferir auditoria, gastos e caixa de saída.",
        }),
        day,
      )
      .run()
      .catch(() => {});
    throw err;
  }
}

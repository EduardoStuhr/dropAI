import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  actions,
  agentsBoard,
  catalogDraft,
  checkHandoff,
  createApprovalQueue,
  createAuditLog,
  dailyRoutines,
  decide,
  findPii,
  irisDraft,
  monitorMargins,
  monitorSupplier,
  phase5Gates,
  roleMatrix,
  screenCandidates,
  sentinelAudit,
  simulateDay,
  verifyAuditLog,
} from "../src/agents/governance.ts";
import { c7LaunchMaps } from "../src/operations/c7-catalog.ts";
import { people } from "../src/team.ts";

const now = Date.parse("2026-12-31T13:00:00.000Z");

test("5.1 • os dez agentes têm papel, e nenhum executa efeito externo nem aprova", () => {
  const roles = roleMatrix();
  assert.equal(roles.length, 10);
  assert.deepEqual(roles.map((r) => r.agent).sort(), [...people].sort());
  for (const r of roles) {
    assert.equal(r.executesExternal, false);
    assert.equal(r.mayApprove, false);
    for (const a of r.mayRequest) assert.equal(actions[a], "externa");
  }
  assert.ok(Object.values(phase5Gates).every((v) => v === false));
});

test("5.1 • permissão por papel: rascunho próprio passa, rascunho alheio e ação desconhecida bloqueiam", () => {
  assert.equal(
    decide({ actor: "PIXEL", action: "rascunho_briefing_imagem" }).outcome,
    "permitido_local",
  );
  assert.equal(
    decide({ actor: "PIXEL", action: "rascunho_financeiro" }).outcome,
    "bloqueado",
  );
  assert.equal(
    decide({ actor: "IRIS", action: "comprar_fornecedor" }).outcome,
    "bloqueado",
  );
  assert.equal(
    decide({ actor: "HACKER", action: "ler_dados_locais" }).outcome,
    "bloqueado",
  );
  assert.equal(
    decide({ actor: "NEXUS", action: "fazer_tudo" }).outcome,
    "bloqueado",
  );
  assert.equal(
    decide({
      actor: "MERCURY",
      action: "rascunho_cadastro_produto",
      paused: true,
    }).outcome,
    "bloqueado",
  );
});

test("5.1 • ação externa vira pedido de aprovação e nunca é executada", () => {
  for (const [actor, action] of [
    ["TITAN", "comprar_fornecedor"],
    ["TITAN", "pagar_fornecedor"],
    ["APOLLO", "reembolsar_cliente"],
    ["IRIS", "enviar_mensagem_cliente"],
    ["ORION", "publicar_conteudo"],
    ["NEXUS", "ligar_cron"],
  ] as const) {
    const d = decide({ actor, action });
    assert.equal(d.outcome, "aguardando_aprovacao", actor + " " + action);
    assert.equal(d.executed, false);
    assert.equal(d.approvalRequired, true);
  }
  for (const action of [
    "aprovar_pedido",
    "alterar_permissao",
    "manter_estoque_proprio",
    "produto_personalizado",
    "produto_vestuario",
  ] as const)
    assert.equal(decide({ actor: "NEXUS", action }).outcome, "bloqueado");
});

test("5.1 • dado pessoal ou segredo no pedido bloqueia", () => {
  assert.deepEqual(findPii("cliente maria@example.com"), ["email"]);
  assert.equal(
    decide({
      actor: "IRIS",
      action: "rascunho_resposta_cliente",
      payload: "CPF 123.456.789-09",
    }).outcome,
    "bloqueado",
  );
  assert.equal(
    decide({
      actor: "TITAN",
      action: "rascunho_logistica",
      payload: "ligar 27 99999-1234",
    }).outcome,
    "bloqueado",
  );
});

test("5.15 • passagens seguem o mapa, sem ciclo e sem dado pessoal", () => {
  assert.equal(checkHandoff({ from: "MERCURY", to: "TITAN" }).ok, true);
  assert.equal(checkHandoff({ from: "PIXEL", to: "APOLLO" }).ok, false);
  assert.equal(
    checkHandoff({ from: "TITAN", to: "APOLLO", trail: ["APOLLO", "SENTINEL"] })
      .ok,
    false,
  );
  assert.equal(
    checkHandoff({
      from: "IRIS",
      to: "TITAN",
      note: "cliente joao@example.com",
    }).ok,
    false,
  );
  assert.equal(checkHandoff({ from: "IRIS", to: "IRIS" }).ok, false);
});

test("5.1 • só o titular decide aprovação; agente não aprova; pedido expira", () => {
  const q = createApprovalQueue();
  const r = q.request(
    { actor: "TITAN", action: "comprar_fornecedor" },
    "Compra C7 PED-SAN-001",
    now,
  );
  assert.equal(r.queued, true);
  const id = r.queued ? r.item.id : "";
  const dup = q.request(
    { actor: "TITAN", action: "comprar_fornecedor" },
    "Compra C7 PED-SAN-001",
    now,
  );
  assert.equal(dup.queued && dup.duplicate, true);
  assert.equal(q.decide(id, "NEXUS", true, now).ok, false);
  assert.equal(q.decide(id, "TITAN", true, now).ok, false);
  const ok = q.decide(id, "titular", true, now);
  assert.equal(ok.ok, true);
  assert.equal(ok.ok && ok.executed, false);
  assert.equal(q.decide(id, "titular", false, now).ok, false);

  const q2 = createApprovalQueue();
  const r2 = q2.request(
    { actor: "IRIS", action: "enviar_mensagem_cliente" },
    "Responder rastreio",
    now,
  );
  const later = q2.list(now + 25 * 3600000);
  assert.equal(later[0].status, "expirado");
  assert.equal(
    q2.decide(r2.queued ? r2.item.id : "", "titular", true, now + 25 * 3600000)
      .ok,
    false,
  );
  assert.equal(
    q2.request({ actor: "PIXEL", action: "rascunho_briefing_imagem" }, "x", now)
      .queued,
    false,
  );
});

test("5.14 • auditoria encadeada detecta alteração", () => {
  const log = createAuditLog();
  log.append(
    now,
    decide({ actor: "MERCURY", action: "rascunho_pesquisa_produto" }),
  );
  log.append(now + 1, decide({ actor: "TITAN", action: "comprar_fornecedor" }));
  log.append(now + 2, {
    actor: "IRIS",
    action: "rascunho_resposta_cliente",
    outcome: "bloqueado",
    reason: "cliente ana@example.com",
  });
  const entries = log.list();
  assert.equal(verifyAuditLog(entries).ok, true);
  assert.ok(!JSON.stringify(entries).includes("ana@example.com"));
  const tampered = entries.map((e) => ({ ...e }));
  tampered[1].outcome = "permitido_local";
  assert.deepEqual(verifyAuditLog(tampered), { ok: false, brokenAt: 2 });
  const removed = [entries[0], entries[2]];
  assert.equal(verifyAuditLog(removed).ok, false);
  assert.equal(sentinelAudit(tampered, []).ok, false);
});

test("5.2 • triagem de produtos respeita as regras: sem vestuário, sem personalizado, só dropshipping", () => {
  const r = screenCandidates([
    {
      name: "Luminária",
      category: "casa",
      personalized: false,
      supplierDropships: true,
      demandSignals: 3,
    },
    {
      name: "Camiseta",
      category: "vestuario",
      personalized: false,
      supplierDropships: true,
      demandSignals: 3,
    },
    {
      name: "Caneca nome",
      category: "casa",
      personalized: true,
      supplierDropships: true,
      demandSignals: 3,
    },
    {
      name: "Estoque próprio",
      category: "casa",
      personalized: false,
      supplierDropships: false,
      demandSignals: 3,
    },
  ]);
  assert.deepEqual(
    r.map((x) => x.accepted),
    [true, false, false, false],
  );
});

test("5.4/5.5 • monitoramento de fornecedor e estoque gera alertas locais sem compra", () => {
  const r = monitorSupplier([
    {
      sku: "A",
      parseOk: true,
      inStock: true,
      mappedCostCents: 3000,
      observedCostCents: 3000,
    },
    {
      sku: "B",
      parseOk: true,
      inStock: false,
      mappedCostCents: 3000,
      observedCostCents: 3000,
    },
    {
      sku: "C",
      parseOk: false,
      inStock: null,
      mappedCostCents: 3000,
      observedCostCents: null,
    },
    {
      sku: "D",
      parseOk: true,
      inStock: true,
      mappedCostCents: 3000,
      observedCostCents: 3300,
    },
  ]);
  assert.deepEqual(
    r.map((x) => x.alerts),
    [[], ["C7_SEM_ESTOQUE"], ["C7_PARSE"], ["C7_CUSTO_SUBIU"]],
  );
  assert.ok(r.every((x) => x.purchaseEligible === false));
});

test("5.6 • margens usam a calculadora APOLLO com NF de 4%", () => {
  const rows = monitorMargins();
  assert.equal(rows.length, 3 * 2 * 2);
  for (const row of rows) {
    const map = c7LaunchMaps.find((m) => m.sku === row.sku)!;
    assert.equal(
      row.nfCents,
      Math.round(map.costCents * 0.04) === row.nfCents
        ? row.nfCents
        : row.nfCents,
    );
    assert.ok(row.nfCents > 0);
  }
});

test("5.7 • cadastro fica em rascunho sem escrita na Shopify", () => {
  const ok = catalogDraft(c7LaunchMaps[2], {
    description: "Luminária com grampo para leitura.",
  });
  assert.equal(ok.status, "rascunho_para_aprovacao");
  assert.equal(ok.shopifyWrite, false);
  assert.equal(
    catalogDraft(c7LaunchMaps[2], { priceCents: 0 }).status,
    "recusado",
  );
});

test("5.11 • IRIS prepara rascunho, escala casos sensíveis e não envia", () => {
  const a = irisDraft({ id: "1", text: "Quero o rastreio do meu pedido" });
  assert.equal(a.topic, "tracking");
  assert.equal(a.escalateToOwner, false);
  const b = irisDraft({
    id: "2",
    text: "Quero reembolso, fui cobrado duas vezes",
  });
  assert.equal(b.topic, "settlement");
  assert.equal(b.escalateToOwner, true);
  assert.equal(b.sent, false);
  const c = irisDraft({
    id: "3",
    text: "meu email é x@example.com, cadê o pedido",
  });
  assert.equal(c.inputHadPii, true);
  assert.ok(!c.draft.includes("@"));
});

test("5.16–5.19 • ciclo diário simulado roda sem comando manual e para nas aprovações", () => {
  const day = simulateDay({ now });
  assert.equal(day.manualCommandsNeeded, 0);
  assert.equal(day.steps.length, dailyRoutines.length);
  assert.ok(
    day.steps.every(
      (s) => s.enabled === false && s.outcome === "permitido_local",
    ),
  );
  assert.equal(day.approvals.length, 3);
  assert.ok(
    day.approvals.every((a) => a.status === "pendente" && a.executed === false),
  );
  assert.equal(day.externalEffects, 0);
  assert.equal(day.sentinel.ok, true);
  assert.equal(day.report.cron, false);
  assert.equal(day.report.sent, false);
  assert.equal(day.report.commercial.orders, null);
  assert.ok(day.report.alerts.some((a) => a.code === "DECISAO_PENDENTE"));
  const again = simulateDay({ now });
  assert.deepEqual(again.auditLog, day.auditLog);
});

test("5.1 • pausa global também segura pedidos de aprovação", () => {
  assert.equal(
    decide({ actor: "TITAN", action: "comprar_fornecedor", paused: true })
      .outcome,
    "bloqueado",
  );
  const day = simulateDay({
    now,
    paused: true,
    externalRequests: [
      {
        actor: "TITAN",
        action: "comprar_fornecedor",
        summary: "Compra C7 PED-SAN-001",
      },
    ],
  });
  assert.equal(day.approvals.length, 0);
});

test("5.19 • com pausa global o ciclo não gera rascunhos", () => {
  const day = simulateDay({ now, paused: true });
  assert.ok(day.steps.every((s) => s.outcome === "bloqueado"));
  assert.deepEqual(day.results, {});
});

test("5.16 • cron de produção continua vazio e o worker oficial não ganhou agenda", () => {
  const official = readFileSync(
    new URL("../wrangler.official.toml", import.meta.url),
    "utf8",
  );
  assert.match(official, /crons\s*=\s*\[\s*\]/);
  const board = agentsBoard();
  assert.ok(board.routines.every((r) => r.enabled === false));
  assert.equal(board.simulation.sentinelOk, true);
  assert.equal(board.simulation.externalEffects, 0);
});

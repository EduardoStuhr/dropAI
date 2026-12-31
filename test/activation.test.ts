import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  AI_BUDGET,
  activationBoard,
  aiSummary,
  budgetDecision,
  decideApproval,
  deliverOutbox,
  readAudit,
  readSpend,
  runDailyCycle,
  type ActivationEnv,
} from "../src/agents/activation.ts";
import { verifyAuditLog } from "../src/agents/governance.ts";

function d1() {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i <= 18; i++)
    db.exec(
      readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"),
    );
  return {
    raw: db,
    prepare(sql: string) {
      let args: any[] = [];
      const stmt = () => db.prepare(sql);
      return {
        bind(...x: any[]) {
          args = x;
          return this;
        },
        async first() {
          return stmt().get(...args) ?? null;
        },
        async all() {
          return { results: stmt().all(...args) };
        },
        async run() {
          const r = stmt().run(...args);
          return { meta: { changes: Number(r.changes) } };
        },
      };
    },
  } as any;
}

const now = Date.parse("2026-12-31T10:00:00.000Z");
const qa = (DB: any, extra: Partial<ActivationEnv> = {}): ActivationEnv => ({
  DB,
  AGENT_ENV: "qa",
  QA_ACCESS_AUTH_ENABLED: "true",
  QA_AGENT_ROUTINES_ENABLED: "true",
  QA_AGENT_AI_ENABLED: "false",
  QA_AGENT_EXECUTION_ENABLED: "true",
  QA_AGENT_EMAIL_ENABLED: "false",
  ...extra,
});

test("ativação • ciclo diário só roda no QA com a flag ligada, uma vez por dia", async () => {
  const db = d1();
  assert.equal(
    (await runDailyCycle(qa(db, { AGENT_ENV: "production" }), "cron", now)).ran,
    false,
  );
  assert.equal(
    (
      await runDailyCycle(
        qa(db, { QA_AGENT_ROUTINES_ENABLED: "false" }),
        "cron",
        now,
      )
    ).ran,
    false,
  );
  const first = await runDailyCycle(qa(db), "cron", now);
  assert.equal(first.ran, true);
  const second = await runDailyCycle(qa(db), "cron", now + 60000);
  assert.equal(second.ran, false);
  const approvals = db.raw
    .prepare(
      "SELECT actor, action, status, executed FROM agent_approvals ORDER BY id",
    )
    .all();
  assert.ok(approvals.length >= 3);
  assert.ok(
    approvals.every((a: any) => a.status === "pendente" && a.executed === 0),
  );
  assert.ok(
    approvals.some(
      (a: any) => a.actor === "MERCURY" && a.action === "escrever_shopify",
    ),
  );
  assert.ok(
    approvals.some(
      (a: any) => a.actor === "IRIS" && a.action === "enviar_mensagem_cliente",
    ),
  );
  const outbox = db.raw
    .prepare("SELECT kind, recipient, status FROM agent_outbox ORDER BY kind")
    .all();
  assert.ok(outbox.some((o: any) => o.kind === "relatorio"));
  assert.ok(
    outbox.every(
      (o: any) =>
        o.recipient === "eduardostuhr22@gmail.com" &&
        o.status === "bloqueado_configuracao",
    ),
  );
  assert.equal(verifyAuditLog(await readAudit(db)).ok, true);
});

test("ativação • aprovação do titular executa MERCURY e IRIS só no adaptador simulado", async () => {
  const db = d1();
  await runDailyCycle(qa(db), "cron", now);
  const rows = db.raw
    .prepare("SELECT id, actor, action FROM agent_approvals ORDER BY id")
    .all() as any[];
  const mercury = rows.find((r) => r.actor === "MERCURY");
  const iris = rows.find((r) => r.actor === "IRIS");
  const titan = rows.find((r) => r.actor === "TITAN");
  const m = await decideApproval(
    qa(db),
    { id: mercury.id, decision: "aprovar" },
    now + 1000,
  );
  assert.equal(m.ok, true);
  assert.equal((m as any).execution.executed, true);
  assert.equal((m as any).execution.realStoreWrite, false);
  assert.equal(
    db.raw.prepare("SELECT count(*) n FROM agent_shop_sim").get()!.n,
    1,
  );
  const again = await decideApproval(
    qa(db),
    { id: mercury.id, decision: "aprovar" },
    now + 2000,
  );
  assert.equal(again.ok, false);
  const i = await decideApproval(
    qa(db),
    { id: iris.id, decision: "recusar" },
    now + 3000,
  );
  assert.equal(i.ok, true);
  assert.equal(
    db.raw.prepare("SELECT count(*) n FROM agent_reply_sim").get()!.n,
    0,
  );
  const t = await decideApproval(
    qa(db),
    { id: titan.id, decision: "aprovar" },
    now + 4000,
  );
  assert.equal((t as any).execution.executed, false);
  const off = await decideApproval(
    qa(db, { AGENT_ENV: "production" }),
    { id: iris.id, decision: "aprovar" },
    now,
  );
  assert.equal(off.ok, false);
  assert.equal(verifyAuditLog(await readAudit(db)).ok, true);
});

test("ativação • IRIS aprovado grava resposta simulada; execução desligada não grava", async () => {
  const db = d1();
  await runDailyCycle(qa(db), "cron", now);
  const iris = (
    db.raw
      .prepare("SELECT id FROM agent_approvals WHERE actor='IRIS' ORDER BY id")
      .all() as any[]
  )[0];
  const r = await decideApproval(
    qa(db, { QA_AGENT_EXECUTION_ENABLED: "false" }),
    { id: iris.id, decision: "aprovar" },
    now + 1000,
  );
  assert.equal((r as any).execution.executed, false);
  assert.equal(
    db.raw.prepare("SELECT count(*) n FROM agent_reply_sim").get()!.n,
    0,
  );

  const db2 = d1();
  await runDailyCycle(qa(db2), "cron", now);
  const iris2 = (
    db2.raw
      .prepare("SELECT id FROM agent_approvals WHERE actor='IRIS' ORDER BY id")
      .all() as any[]
  )[0];
  const r2 = await decideApproval(
    qa(db2),
    { id: iris2.id, decision: "aprovar" },
    now + 1000,
  );
  assert.equal((r2 as any).execution.executed, true);
  assert.equal((r2 as any).execution.realCustomerSend, false);
  assert.equal(
    db2.raw.prepare("SELECT count(*) n FROM agent_reply_sim").get()!.n,
    1,
  );
});

test("ativação • teto de IA: R$ 20/mês a R$ 6,50/US$ e teto diário", () => {
  assert.equal(AI_BUDGET.monthlyMicroUsd, 3_000_000);
  assert.ok(AI_BUDGET.monthlyMicroUsd <= (20 / 6.5) * 1e6);
  assert.ok(AI_BUDGET.dailyMicroUsd * 31 <= AI_BUDGET.monthlyMicroUsd);
  assert.equal(
    budgetDecision({ dayMicroUsd: 0, monthMicroUsd: 0 }, 1000).allowed,
    true,
  );
  assert.equal(
    budgetDecision({ dayMicroUsd: 89_500, monthMicroUsd: 0 }, 1000).allowed,
    false,
  );
  assert.equal(
    budgetDecision({ dayMicroUsd: 0, monthMicroUsd: 2_999_500 }, 1000).allowed,
    false,
  );
});

test("ativação • IA desligada, sem chave ou no teto volta ao rascunho sem IA sem chamar a API", async () => {
  const db = d1();
  let calls = 0;
  const fake = (async () => {
    calls++;
    throw Error("não deveria chamar");
  }) as any;
  const off = await aiSummary(
    qa(db, { OPENAI_API_KEY: "x" }),
    "ctx",
    now,
    fake,
  );
  assert.equal(off.status, "sem_ia_desligada");
  const noKey = await aiSummary(
    qa(db, { QA_AGENT_AI_ENABLED: "true" }),
    "ctx",
    now,
    fake,
  );
  assert.equal(noKey.status, "sem_ia_desligada");
  db.raw
    .prepare(
      "INSERT INTO agent_ai_ledger(id,day,month,actor,model,reserved_micro,charge_micro,status,created_at) VALUES('a','2026-12-31','2026-12','NEXUS','m',3000000,3000000,'concluido',1)",
    )
    .run();
  const capped = await aiSummary(
    qa(db, { QA_AGENT_AI_ENABLED: "true", OPENAI_API_KEY: "x" }),
    "ctx",
    now,
    fake,
  );
  assert.equal(capped.status, "sem_ia_teto");
  assert.equal(calls, 0);
});

test("ativação • IA dentro do teto registra reserva e custo real no livro", async () => {
  const db = d1();
  const fake = (async () =>
    new Response(
      JSON.stringify({
        status: "completed",
        usage: { input_tokens: 400, output_tokens: 80 },
        output: [
          {
            content: [
              {
                type: "output_text",
                text: "Ciclo concluído com rascunhos e aprovações pendentes.",
              },
            ],
          },
        ],
      }),
      { status: 200 },
    )) as any;
  const r = await aiSummary(
    qa(db, { QA_AGENT_AI_ENABLED: "true", OPENAI_API_KEY: "x" }),
    "ctx",
    now,
    fake,
  );
  assert.equal(r.status, "ia");
  assert.ok(r.chargeMicroUsd > 0);
  const spend = await readSpend(db, now);
  assert.equal(spend.dayMicroUsd, r.chargeMicroUsd);
  const row = db.raw
    .prepare("SELECT status, reserved_micro, charge_micro FROM agent_ai_ledger")
    .get() as any;
  assert.equal(row.status, "concluido");
  assert.ok(row.charge_micro <= row.reserved_micro);
});

test("ativação • ciclo no teto gera alerta IA_TETO e segue sem IA", async () => {
  const db = d1();
  db.raw
    .prepare(
      "INSERT INTO ledger(task,run,actor,model,web,day,month,fx,reserved,charge,status,created) VALUES('t','r','NEXUS','gpt-6-luna',0,'2026-12-31','2026-12',5,0,3000000,'ok',1)",
    )
    .run();
  let calls = 0;
  const fake = (async () => {
    calls++;
    return new Response("{}", { status: 500 });
  }) as any;
  const r = await runDailyCycle(
    qa(db, { QA_AGENT_AI_ENABLED: "true", OPENAI_API_KEY: "x" }),
    "cron",
    now,
    fake,
  );
  assert.equal(r.ran, true);
  assert.equal((r as any).ai, "sem_ia_teto");
  assert.equal(calls, 0);
  const alert = db.raw
    .prepare("SELECT body FROM agent_outbox WHERE kind='alertas'")
    .get() as any;
  assert.match(alert.body, /IA_TETO/);
});

test("ativação • e-mail só sai com envio ligado, binding e remetente; destinatário fixo", async () => {
  const db = d1();
  await runDailyCycle(qa(db), "cron", now);
  const sent: any[] = [];
  const EMAIL = { send: async (m: any) => (sent.push(m), { messageId: "x" }) };
  await deliverOutbox(qa(db, { EMAIL }), now);
  assert.equal(sent.length, 0);
  const r = await deliverOutbox(
    qa(db, {
      EMAIL,
      QA_AGENT_EMAIL_ENABLED: "true",
      QA_AGENT_EMAIL_FROM: "qa@example.com",
    }),
    now,
  );
  assert.ok(r.length >= 1 && r.every((x) => x.status === "enviado"));
  assert.ok(sent.every((m) => m.to === "eduardostuhr22@gmail.com"));
  const board = await activationBoard(qa(db), now);
  assert.equal(board.audit.ok, true);
});

test("ativação • cron de produção continua vazio", () => {
  const official = readFileSync("wrangler.official.toml", "utf8");
  assert.match(official, /crons\s*=\s*\[\s*\]/);
});

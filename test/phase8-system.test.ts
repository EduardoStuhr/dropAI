import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  AI_BUDGET,
  activationBoard,
  aiSummary,
  appendAudit,
  deliverOutbox,
  readAudit,
  readSpend,
  runDailyCycle,
  type ActivationEnv,
} from "../src/agents/activation.ts";
import { verifyAuditLog } from "../src/agents/governance.ts";
import { operations } from "../src/operations/api.ts";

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
const now = Date.parse("2026-12-31T15:00:00.000Z");
const qa = (DB: any, extra: Partial<ActivationEnv> = {}): ActivationEnv => ({
  DB,
  AGENT_ENV: "qa",
  QA_ACCESS_AUTH_ENABLED: "true",
  QA_AGENT_ROUTINES_ENABLED: "true",
  QA_AGENT_AI_ENABLED: "true",
  QA_AGENT_EXECUTION_ENABLED: "true",
  QA_AGENT_EMAIL_ENABLED: "false",
  OPENAI_API_KEY: "test-only",
  ...extra,
});

test("8.7 • falha ao ler gasto bloqueia IA e não aparece como gasto zero", async () => {
  const db = d1();
  db.raw.exec("DROP TABLE ledger");
  let calls = 0;
  const result = await aiSummary(qa(db), "contexto", now, (async () => {
    calls++;
    return new Response("{}");
  }) as typeof fetch);
  assert.equal(result.status, "sem_ia_falha");
  assert.equal(calls, 0);
  await assert.rejects(readSpend(db, now));
  const board = await activationBoard(qa(db), now);
  assert.equal(board.budget.spentMonthMicroUsd, null);
  assert.ok(board.unavailable.includes("gasto de IA"));
});

test("8.7 • reservas concorrentes não ultrapassam o teto diário", async () => {
  const db = d1();
  const env = qa(db);
  await runDailyCycle({ ...env, QA_AGENT_AI_ENABLED: "false" }, "setup", now);
  db.raw.prepare("DELETE FROM agent_runs").run();
  const reserved = (await import("../src/agents/activation.ts")).buildAiRequest(
    "contexto",
  ).reserved;
  db.raw
    .prepare(
      "INSERT INTO ledger(task,run,actor,model,web,day,month,fx,reserved,charge,status,created) VALUES('seed','r','NEXUS','gpt-6-luna',0,'2026-12-31','2026-12',5,0,?,'ok',1)",
    )
    .run(AI_BUDGET.dailyMicroUsd - reserved);
  let calls = 0;
  const fake = (async () => {
    calls++;
    return Response.json({
      usage: { input_tokens: 10, output_tokens: 10 },
      output: [
        { content: [{ type: "output_text", text: "Resumo do ciclo." }] },
      ],
    });
  }) as typeof fetch;
  const results = await Promise.all([
    aiSummary(env, "contexto", now, fake),
    aiSummary(env, "contexto", now + 1, fake),
  ]);
  assert.equal(calls, 1);
  assert.equal(results.filter((r) => r.status === "ia").length, 1);
  assert.equal(results.filter((r) => r.status === "sem_ia_teto").length, 1);
  assert.ok((await readSpend(db, now)).dayMicroUsd <= AI_BUDGET.dailyMicroUsd);
});

test("8.8 • falha do ciclo fica registrada e não repete efeitos automaticamente", async () => {
  const db = d1();
  const env = qa(db, { QA_AGENT_AI_ENABLED: "false" });
  const original = db.prepare.bind(db);
  let fail = true;
  db.prepare = (sql: string) => {
    if (fail && sql.includes("INSERT OR IGNORE INTO agent_approvals"))
      throw new Error("falha simulada");
    return original(sql);
  };
  await assert.rejects(runDailyCycle(env, "cron", now));
  fail = false;
  assert.equal(
    db.raw.prepare("SELECT status FROM agent_runs").get().status,
    "falhou",
  );
  const again = await runDailyCycle(env, "manual-titular", now + 1000);
  assert.equal(again.ran, false);
});

test("8.8 • auditoria concorrente preserva a cadeia", async () => {
  const db = d1();
  await activationBoard(qa(db), now);
  await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      appendAudit(db, "2026-12-31", now + i, {
        actor: "SENTINEL",
        action: "teste",
        outcome: "ok",
        reason: "registro " + i,
      }),
    ),
  );
  const audit = await readAudit(db);
  assert.equal(audit.length, 6);
  assert.equal(verifyAuditLog(audit).ok, true);
});

test("8.8 • envio incerto não é repetido automaticamente", async () => {
  const db = d1();
  const env = qa(db, { QA_AGENT_AI_ENABLED: "false" });
  await runDailyCycle(env, "cron", now);
  let sends = 0;
  const EMAIL = {
    send: async () => {
      sends++;
      throw new Error("resposta perdida");
    },
  };
  const enabled = qa(db, {
    EMAIL,
    QA_AGENT_EMAIL_ENABLED: "true",
    QA_AGENT_EMAIL_FROM: "qa@example.com",
  });
  await deliverOutbox(enabled, now);
  const first = sends;
  assert.ok(first > 0);
  await deliverOutbox(enabled, now + 1);
  assert.equal(sends, first);
  assert.equal(
    db.raw
      .prepare("SELECT count(*) n FROM agent_outbox WHERE status='incerto'")
      .get().n,
    first,
  );
});

test("8.6 • falha no mapa C7 não substitui o banco por custos anteriores", async () => {
  const db = d1();
  db.raw.exec("DROP TABLE supplier_skus");
  const response = await operations(
    { ...qa(db), DB: db },
    null,
    true,
    (async () => {
      throw new Error("egress blocked");
    }) as typeof fetch,
  );
  const body: any = await response.json();
  assert.equal(body.supplierData, "indisponivel");
  assert.deepEqual(body.titanC7, []);
  assert.deepEqual(body.logistics.costs, []);
});

test("8.3 • painel financeiro identifica estimativas e mantém produção vazia", async () => {
  const { build } = await import("esbuild");
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const result = await build({
    entryPoints: ["src/ApolloFinancePanel.tsx"],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    packages: "external",
    jsx: "automatic",
  });
  const { createRequire } = await import("node:module");
  const module = { exports: {} as any };
  const require = createRequire(process.cwd() + "/package.json");
  new Function("require", "module", "exports", result.outputFiles[0].text)(
    require,
    module,
    module.exports,
  );
  const Panel = module.exports.ApolloFinancePanel;
  const qaHtml = renderToStaticMarkup(React.createElement(Panel, { official: false }));
  assert.match(qaHtml, /Não representa vendas, receita ou lucro realizado/);
  assert.match(qaHtml, /Frete estimado/);
  assert.doesNotMatch(qaHtml, /Custo real/);
  const prodHtml = renderToStaticMarkup(React.createElement(Panel, { official: true }));
  assert.match(prodHtml, /Produção · N\/D/);
  assert.doesNotMatch(prodHtml, /Estimativa de lucro/);
});

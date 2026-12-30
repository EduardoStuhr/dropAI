import { metered } from "./billing-fixture.ts";
// Responses contract tests with no network. The in-memory SQLite adapter exercises
// the same SQL as D1. Local workerd tests cover the real binding separately.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  limits,
  models,
  requestFor,
  respond,
  price,
  risky,
} from "../src/provider.ts";
import { engine, tick, reserveSQL } from "../src/engine.ts";
import { lab } from "./laboratory.ts";
import { schedule, clock, people } from "../src/team.ts";
function sandbox() {
  const db = new DatabaseSync(":memory:");
  for (const v of [1, 2, 10])
    db.exec(
      readFileSync("migrations/" + String(v).padStart(4, "0") + ".sql", "utf8"),
    );
  function prepare(sql: string) {
    let vals: any[] = [];
    const run = (method: string) => {
      const named = sql.includes("?1");
      const args = named
        ? [Object.fromEntries(vals.map((v, i) => ["?" + (i + 1), v]))]
        : vals;
      return db.prepare(sql)[method](...args);
    };
    return {
      bind(...args: any[]) {
        vals = args;
        return this;
      },
      first(k?: string) {
        const r = run("get");
        return k ? r?.[k] : r;
      },
      all() {
        return { results: run("all") };
      },
      run() {
        return { meta: run("run") };
      },
    };
  }
  const DB = {
    prepare,
    batch: (list: any[]) =>
      list.map((x) => ({
        ...x.all(),
        meta: db.prepare("SELECT changes() as changes").get(),
      })),
  };
  const e = { DB, AGENT_ENV: "fixture", testTransport: () => true, lab };
  const one = (sql: string) => db.prepare(sql).get();
  const run = (op: string, args = {}) =>
    engine(e, { op, ...args }, new URLSearchParams());
  const create = (actor = "IRIS", mode = "Local") =>
    run("create", {
      actor,
      mode,
      id: crypto.randomUUID(),
      goal: "Reclamação de defeito",
      priority: 1,
    });
  return { db, e, one, create, run };
}
const req = requestFor(
  { actor: "ATLAS", mode: "Web", goal: "Tendências" },
  models[0],
  500,
  {},
  [],
  [],
);
const mock = (status: number, body: any) => async () =>
  Response.json(body, { status });
test("Defaults fechados, dados sensíveis e tarifa conservadora", () => {
  assert.equal(limits({}).enabled, false);
  assert.equal(limits({}).calls, 0);
  assert.equal(price(models[0], 1000, 1000, 1), 10950);
  assert.throws(() => price("other", 1, 1, 0));
  assert.ok(risky("Bearer teste"));
  assert.equal(req.body.store, false);
  assert.equal(req.body.max_tool_calls, 1);
  assert.ok(
    !requestFor({ actor: "IRIS", mode: "Web" }, models[0], 500, {}, [], []).web,
  );
});
for (const [status, code, message] of [
  [401, "invalid_api_key", "Credencial inválida"],
  [429, "insufficient_quota", "Cota ou faturamento indisponível"],
  [404, "model_not_found", "Modelo indisponível"],
  [429, "rate_limit_exceeded", "Limite atingido"],
  [500, "", "Falha da API"],
] as const) {
  test("Adaptador sem rede • " + message, async () => {
    const r = await respond(
      "",
      req,
      mock(status, { error: { code, message: "never-copy" } }),
    );
    assert.equal(r.error, message);
    assert.ok(!JSON.stringify(r).includes("never-copy"));
    if (status === 500) assert.equal(r.charge, undefined);
  });
}
test("Citação exigida e uso reconciliado no contrato de busca", async () => {
  const part: any = {
    type: "output_text",
    text: "material de teste",
    annotations: [{ type: "url_citation", url: "javascript:void(0)" }],
  };
  const body = {
    status: "completed",
    output: [{ type: "web_search_call" }, { type: "message", content: [part] }],
    tool_usage: { web_search: { num_requests: 1 } },
    ...metered(400, 80),
  };
  assert.equal(
    (await respond("", req, mock(200, body))).error,
    "Pesquisa sem evidência citada",
  );
  part.annotations.push({
    type: "url_citation",
    url: "https://example.org/",
    start_index: 0,
    end_index: 10,
  });
  const r = await respond("", req, mock(200, body));
  assert.equal(r.sources.length, 1);
  assert.equal(r.charge, 10140);
  assert.ok(
    (
      await respond("", req, async () => {
        throw Error();
      })
    ).error,
  );
});
test("Rotina de Brasília, paralelismo lógico, ordenação e deduplicação", async () => {
  const { db, e, one } = sandbox();
  const ops = db.prepare("select * from operators").all();
  assert.equal(ops.length, people.length);
  const now = Date.parse("2026-01-02T09:00Z"),
    items = schedule(ops, now);
  assert.equal(clock(now), "2026-01-02T06:00");
  assert.equal(items[0].due, now);
  assert.equal(items.filter((x) => x.at === "08:30").length, 3);
  assert.equal(items.at(-1)?.parents.length, 9);
  db.exec(
    `UPDATE records SET value=json_set(value,'$.scheduled',1) WHERE name='control';INSERT INTO records VALUES('since','1')`,
  );
  await tick(e, true);
  assert.equal(one("select count(*) n from tasks").n, 10);
  db.exec("DELETE FROM records WHERE name='scheduledDay'");
  await tick(e, true);
  assert.equal(one("select count(*) n from tasks").n, 10);
});
test("Recupera lease expirado e nunca repete uma chamada incerta", async () => {
  const { e, db, create, one } = sandbox();
  await create();
  db.exec("update tasks set state='Em execução',attempts=1,lease=1");
  await tick(e, true);
  assert.equal(one("select state from tasks").state, "Concluída");
  db.exec(
    "update tasks set state='Em execução',lease=1; insert into ledger(task,reserved) select id,500 from tasks",
  );
  await tick(e, true);
  assert.equal(one("select state from tasks").state, "Falhou");
});
test("Autonomia supervisionada exige decisão explícita, falta de chave bloqueia", async () => {
  const { e, db, run, create, one } = sandbox();
  db.exec(
    "UPDATE records SET value=json_set(value,'$.level',3) WHERE name='control'",
  );
  await create("IRIS", "IA");
  await tick(e, false);
  const { state, id } = one("select state,id from tasks");
  assert.equal(state, "Aguardando aprovação");
  await run("approve", { id });
  await tick(e, false);
  assert.equal(one("select state from tasks").state, "Aguardando integração");
});
test("Reserva condicional aplica todos os tetos, retém saldo incerto e impede repetição", async () => {
  const { db, create } = sandbox();
  await create();
  await create();
  db.exec(
    "UPDATE records SET value=json_set(value,'$.level',2) WHERE name='control';UPDATE operators SET cap=100;UPDATE engine_config SET daily=100,monthly=100,calls=2;UPDATE tasks SET owner='x',state='Em execução'",
  );
  const ids = db.prepare("select id from tasks").all();
  const insert = (i: number, amount: number, changes = {}) => {
    const v = [
      ids[i].id,
      "run",
      "IRIS",
      models[0],
      1,
      "2026-01-02",
      "2026-01",
      5,
      amount,
      1,
      "x",
      2,
      100,
      100,
      100,
      100,
      100,
    ];
    return db.prepare(reserveSQL).run({
      ...Object.fromEntries(v.map((val, j) => ["?" + (j + 1), val])),
      ...changes,
    }).changes;
  };
  for (const index of [12, 13, 14, 15, 16, 17])
    assert.equal(insert(0, 60, { ["?" + index]: 0 }), 0);
  assert.equal(insert(0, 60), 1);
  assert.equal(insert(0, 20), 0);
  assert.equal(insert(1, 60), 0);
  // Even a second affordable request cannot race an unsettled one.
  assert.equal(insert(1, 10), 0);
  db.exec("update ledger set charge=30,status='Conectado'");
  assert.equal(insert(1, 60), 1);
});
test("Pipeline IA isolado • contrato HTTP, contexto seletivo, razão e bloqueio por cota", async () => {
  const { db, e, create, one, run } = sandbox();
  db.exec(
    "UPDATE records SET value=json_set(value,'$.level',2) WHERE name='control';UPDATE operators SET cap=100000;UPDATE engine_config SET daily=100000,monthly=100000,calls=1",
  );
  const original = globalThis.fetch;
  const cfg = {
    ...e,
    OPENAI_API_KEY: crypto.randomUUID(),
    AI_ENABLED: "true",
    AI_DAILY_BUDGET: "0.1",
    AI_MONTHLY_BUDGET: "0.1",
    MAX_LEVEL: "2",
    AI_MAX_CALLS_PER_DAY: "1",
  };
  await run("remember", { actor: "*", body: "contexto comum" });
  await run("remember", {
    actor: "ATLAS",
    body: "nota privada de outro perfil",
  });
  await create("IRIS", "IA");
  let calls = 0;
  try {
    globalThis.fetch = async (url, opts) => {
      calls++;
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.match(String(opts?.body), /contexto comum/);
      assert.doesNotMatch(String(opts?.body), /nota privada de outro perfil/);
      assert.ok(!String(opts?.body).includes(cfg.OPENAI_API_KEY));
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: "resposta do teste" }],
          },
        ],
        ...metered(200, 40),
      });
    };
    await tick(cfg, false);
    assert.equal(one("select charge from ledger").charge, 70);
    assert.equal(one("select state from tasks").state, "Concluída");
    await create("IRIS", "IA");
    await tick(cfg, false);
    assert.equal(calls, 1);
    assert.equal(
      one("select count(*) n from tasks where state='Aguardando integração'").n,
      1,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("Mesmo identificador não aceita outra tarefa nem converte chat em lote", async () => {
  const { run, one } = sandbox();
  const body = {
    id: crypto.randomUUID(),
    priority: 2,
    goal: "Teste local",
    actor: "NEXUS",
    mode: "Local",
  };
  assert.equal((await run("create", body)).status, 200);
  assert.equal((await run("create", body)).status, 200);
  for (const edit of [
    { flow: true },
    { goal: "Outro objetivo" },
    { mode: "IA" },
    { priority: 1 },
  ]) {
    assert.equal((await run("create", { ...body, ...edit })).status, 409);
  }
  assert.equal(one("SELECT count(*) n FROM tasks").n, 1);
  assert.equal(one("SELECT count(*) n FROM transitions").n, 1);
});
test("Sem verba, nenhuma tentativa de rede mesmo com provedor fictício ligado", async (t) => {
  const stop = t.mock.method(globalThis, "fetch", async () => {
    throw Error("Rede proibida no teste");
  });
  for (const [actor, mode] of [
    ["IRIS", "IA"],
    ["ATLAS", "Web"],
  ]) {
    const { db, one, create, e } = sandbox();
    db.exec(
      "UPDATE records SET value=json_set(value,'$.level',2) WHERE name='control'",
    );
    await create(actor, mode);
    await tick(
      {
        ...e,
        AI_ENABLED: "true",
        AI_WEB_ENABLED: "true",
        MAX_LEVEL: "2",
        OPENAI_API_KEY: crypto.randomUUID(),
        AI_DAILY_BUDGET: "0",
        AI_MONTHLY_BUDGET: "0",
        AI_MAX_CALLS_PER_DAY: "0",
      },
      false,
    );
    assert.equal(one("select state from tasks").state, "Aguardando integração");
    assert.equal(one("select count(*) n from ledger").n, 0);
  }
  assert.equal(stop.mock.callCount(), 0);
});
test("Falha de dados local respeita espera progressiva e encerra na terceira tentativa", async () => {
  const { db, e, create, one } = sandbox();
  await create();
  db.exec("INSERT INTO records VALUES('study/Riscos/0000','invalid fixture')");
  for (let i = 1; i <= 3; i++) {
    const start = Date.now();
    await tick(e, false);
    const task = one("select state,attempts,due from tasks");
    assert.equal(task.attempts, i);
    if (i === 3) {
      assert.equal(task.state, "Falhou");
      break;
    }
    assert.ok(task.due >= start + 30000 * i);
    assert.equal(task.state, "Pendente");
    assert.equal(await tick(e, false), null);
    db.exec("UPDATE tasks SET due=0");
  }
  assert.equal(await tick(e, false), null);
  assert.equal(one("select count(*) n from memory").n, 0);
});
test("Instâncias isoladas, emergência global e retomada única", async () => {
  const a = sandbox(),
    b = sandbox();
  await a.create();
  await a.run("remember", { actor: "*", body: "Informação de teste" });
  assert.equal(b.one("select count(*) n from memory").n, 0);
  assert.equal(b.one("select count(*) n from tasks").n, 0);
  a.db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  assert.equal((await a.create()).status, 400);
  assert.equal(await tick(a.e, true), null);
  assert.equal(await tick(a.e, false), null);
  assert.equal(a.one("select attempts from tasks").attempts, 0);
  a.db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',0) WHERE name='control'",
  );
  await tick(a.e, true);
  assert.equal(await tick(a.e, true), null);
  assert.equal(a.one("select attempts from tasks").attempts, 1);
});

test("Login local limita falhas e não grava senhas na auditoria", async () => {
  const worker = (await import("../src/worker.ts")).default;
  const { e, one } = sandbox();
  const env = { ...e, ADMIN_HASH: crypto.randomUUID() };
  const password = crypto.randomUUID();
  for (let i = 0; i < 13; i++) {
    const r = await worker.fetch(
      new Request("https://fixture.test/api/login", {
        method: "POST",
        headers: {
          Origin: "https://fixture.test",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password }),
      }),
      env,
    );
    assert.equal(r.status, i < 12 ? 401 : 429);
    assert.ok(!r.headers.has("set-cookie"));
  }
  assert.equal(one("select count(*) n from sessions").n, 0);
  assert.equal(
    one("select count(*) n from activity where status='Recusado'").n,
    12,
  );
  assert.ok(
    !one("select group_concat(result) r from activity").r.includes(password),
  );
});

test("Desativação do agente bloqueia a fila até reativação", async () => {
  const { create, run, e, one } = sandbox();
  await create();
  const body = {
    actor: "IRIS",
    enabled: false,
    model: "",
    frequency: 1,
    times: "",
    cap: 0,
  };
  await run("operator", body);
  assert.equal(await tick(e, true), null);
  assert.equal(one("select attempts from tasks").attempts, 0);
  assert.equal((await create()).status, 400);
  await run("operator", { ...body, enabled: true });
  await tick(e, true);
  assert.equal(one("select state from tasks").state, "Concluída");
});

test("Dois envios conflitantes simultâneos não misturam lotes", async () => {
  const { run, one } = sandbox();
  const body = {
    id: crypto.randomUUID(),
    priority: 1,
    goal: "Teste",
    actor: "NEXUS",
    mode: "Local",
  };
  const res = await Promise.all([
    run("create", body),
    run("create", { ...body, flow: true }),
  ]);
  assert.deepEqual(res.map((x) => x.status).sort(), [200, 409]);
  assert.equal(
    one("select count(*) n from tasks").n,
    res[0].status === 200 ? 1 : 7,
  );
});

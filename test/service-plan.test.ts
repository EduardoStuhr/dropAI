import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { service } from "../src/operations/service.ts";
import { exercise, trainingBoundary } from "../src/operations/exercise.ts";
import { activityReport } from "../src/operations/service-report.ts";
import { clock } from "../src/team.ts";

let sent = 0;
globalThis.fetch = async () => {
  sent++;
  throw Error("offline");
};
test.after(() => assert.equal(sent, 0));

function setup(t: TestContext) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e = {
    ...env,
    AGENT_ENV: "qa",
    QA_ACCESS_AUTH_ENABLED: "true",
    testTransport: undefined,
  };
  const cmd = {
    id: randomUUID(),
    edition: 1,
    topic: "tracking",
    voice: "warm",
    action: "save",
    version: 0,
  };
  const send = (change = {}) => service(e, { ...cmd, ...change }, true);
  const read = async () => {
    const r = await service(e, null, true);
    assert.equal(r.status, 200, await r.clone().text());
    assert.match(r.headers.get("Cache-Control")!, /no-store/);
    return r.json() as any;
  };
  return { e, db, cmd, read, send };
}
test("Atendimento · nove roteiros privados, sem caso, consentimento, aprovação ou integração", async (t) => {
  const { read, db } = setup(t);
  db.prepare(
    "INSERT INTO procedure_reviews(id,edition,stage,version,decision,reviewer,at) VALUES(?,1,'delivery',1,'review','owner-access',?)",
  ).run(randomUUID(), Date.now());
  db.exec("UPDATE operators SET enabled=0 WHERE name='TITAN'");
  const x = await read();
  assert.equal(x.guides.length, 9);
  assert.equal(x.verdict, "NO-GO");
  assert.deepEqual(
    [x.publication, x.send, x.transaction, x.orders, x.fiscal, x.consent],
    [false, false, false, null, null, null],
  );
  const actors = new Set();
  for (const g of x.guides) {
    assert.equal(g.saved, null);
    assert.equal(g.approval, false);
    assert.ok(
      g.policy && g.risk && g.needs && g.copies.warm !== g.copies.direct,
    );
    for (const step of g.steps) {
      actors.add(step.actor);
      assert.equal(step.proofStatus, "N/D");
      assert.ok(step.proof.length && step.stop);
      if (step.actor === "TITAN") assert.equal(step.enabled, false);
    }
  }
  for (const name of ["IRIS", "TITAN", "APOLLO", "SENTINEL", "NEXUS"])
    assert.ok(actors.has(name));
  const route = x.guides.find((v: any) => v.key === "tracking");
  assert.ok(route.steps.some((s: any) => s.readAt && s.proofStatus === "N/D"));
  assert.match(route.next, /Perfil desligado · TITAN/);
  assert.match(route.needs, /não comprova cotação/);
  assert.match(x.guides.find((v: any) => v.key === "reverse").risk, /inspeção/);
  assert.doesNotMatch(JSON.stringify(x), /https?:|@|R\$|checkout-pix|gid:\/\//);
});
test("Atendimento · papéis, escopo fechado, sem comandos externos, conteúdo livre ou PII", async (t) => {
  const { e, db, cmd, send } = setup(t);
  for (const cfg of [
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { viewer: true },
    { testTransport: () => true },
  ]) {
    for (const b of [null, cmd])
      assert.equal((await service({ ...e, ...cfg }, b, true)).status, 403);
  }
  assert.equal((await service(e, cmd, false)).status, 403);
  for (const patch of [
    { action: "send" },
    { action: "notify" },
    { action: "refund" },
    { action: "publish" },
    { action: "approve" },
    { voice: "__proto__" },
    { topic: "constructor" },
    { action: "archive", voice: null },
    { edition: 2 },
    { version: 40 },
    { address: "PRIVATE" },
    { email: "PRIVATE" },
    { order: "PRIVATE" },
    { price: 1 },
    { consent: true },
    { body: "PRIVATE" },
    { url: "PRIVATE" },
    { tracking: "PRIVATE" },
  ])
    assert.equal((await send(patch)).status, 409);
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM records WHERE name GLOB 'qa/service/*'")
      .get()?.n,
    0,
  );
});
test("Atendimento · conflito atômico, reuso, histórico e arquivamento em pausa", async (t) => {
  const { db, cmd, send, read } = setup(t);
  const items = [cmd, { ...cmd, id: randomUUID(), voice: "direct" }];
  const race = await Promise.all(items.map(send));
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  const winner = items[race.findIndex((r) => r.ok)];
  assert.equal(((await (await send(winner)).json()) as any).replayed, true);
  assert.equal((await send({ ...winner, topic: "privacy" })).status, 409);
  const saved = (await read()).guides.find((x: any) => x.key === "tracking");
  assert.equal(saved.version, 1);
  assert.equal(saved.saved.voice, winner.voice);
  const next = {
    id: randomUUID(),
    version: 1,
    voice: winner.voice === "direct" ? "warm" : "direct",
  };
  db.exec(
    "UPDATE records SET value=json_set(value,'$.scheduled',json('true')) WHERE name='control'",
  );
  assert.equal((await send(next)).status, 409);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('true'),'$.scheduled',json('false')) WHERE name='control'",
  );
  assert.equal((await read()).blocked, true);
  assert.equal((await send(next)).status, 409);
  assert.equal(
    (await send({ ...next, voice: null, action: "archive" })).status,
    200,
  );
  assert.equal(
    (await read()).guides.find((x: any) => x.key === "tracking").saved,
    null,
  );
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM records WHERE name GLOB 'qa/service/*'")
      .get()?.n,
    2,
  );
  for (const table of [
    "tasks",
    "memory",
    "ledger",
    "procedure_reviews",
    "supplier_reads",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()?.n, 0);
});
test("Atendimento · relatório por perfil, duas rodadas por tarefa, BRT, alertas, origem e reservas", async (t) => {
  const { e, db } = setup(t);
  const now = Date.parse("2026-12-30T02:59:59Z"),
    day = clock(now).slice(0, 10);
  const task = db.prepare(
    "INSERT INTO tasks(id,run,actor,mode,state,input_policy,goal,result,deadline,approval) VALUES(?,?,'IRIS',?,?,?,'PRIVATE',?,?,1)",
  );
  const ledger = db.prepare(
    "INSERT INTO ledger(task,run,actor,day,reserved,charge,inputs,outputs,model,status) VALUES(?,?,'IRIS',?,700,?,40,20,'model',?)",
  );
  for (const [id, mode, state, scope] of [
    ["a", "Assistida", "Concluída", "live-v1"],
    ["b", "Local", "Concluída", "live-v1"],
    ["c", "Assistida", "Concluída", "live-v1"],
    ["d", "Pesquisa", "Falhou", "live-v1"],
    ["e", "Local", "Concluída", "lab"],
    ["f", "Assistida", "Em execução", "live-v1"],
    ["g", "Assistida", "Aguardando aprovação", "live-v1"],
    ["h", "Assistida", "Concluída", "live-v1"],
  ]) {
    task.run(
      id,
      id,
      mode,
      state,
      scope,
      JSON.stringify({
        run: id,
        skill: { actor: "IRIS", channel: id === "c" ? "offline" : "qa" },
        origin: "Externo • QA",
        model: "model",
        answer: "PRIVATE",
      }),
      now - 1,
    );
  }
  for (const id of ["a", "c", "h"]) {
    ledger.run(id, id, day, 120, "Ferramenta solicitada");
    if (id !== "h") ledger.run(id + ":2", id, day, 90, "Resposta validada");
  }
  ledger.run("d", "d", day, 50, "PRIVATE");
  ledger.run("f", "f", day, null, "PRIVATE");
  const report = await activityReport(e, now);
  assert.equal(report.day, "2026-12-29");
  assert.equal(report.profiles.length, 10);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE|model|Assistida/);
  const iris: any = report.profiles.find((x) => x.actor === "IRIS");
  assert.deepEqual(
    [
      iris.external,
      iris.local,
      iris.offline,
      iris.unclassified,
      iris.failed,
      iris.running,
      iris.overdue,
      iris.waiting,
    ],
    [1, 1, 1, 1, 1, 1, 2, 1],
  );
  assert.deepEqual(
    [iris.entries, iris.pending, iris.estimate, iris.held],
    [7, 1, 590, 700],
  );
  assert.ok(iris.alerts.length >= 4);
  const midnight: any = (await activityReport(e, now + 1000)).profiles.find(
    (x) => x.actor === "IRIS",
  );
  assert.deepEqual(
    [midnight.external, midnight.entries, midnight.held],
    [1, 0, 0],
  );
  db.exec("UPDATE ledger SET reserved=-1");
  await assert.rejects(activityReport(e, now));
});
test("Pix · transação de teste sem processamento financeiro ou comprovação de inbox", () => {
  const { observation: o, actual } = exercise();
  assert.equal(o.transactionTest, true);
  assert.match(o.banner, /Nenhum pagamento foi processado/);
  assert.deepEqual(
    [
      o.paymentProcessed,
      o.debitConfirmed,
      o.creditConfirmed,
      o.inboxConfirmed,
      actual.revenue,
      actual.transaction,
    ],
    [false, false, false, false, false, false],
  );
  assert.match(
    trainingBoundary("APOLLO")!.observed,
    /Nenhum pagamento foi processado/,
  );
});
test("NEXUS · retirada priorizada, leitura integral jamais libera atendimento", async (t) => {
  const { db, read } = setup(t);
  const put = db.prepare(
    "INSERT INTO procedure_reviews(id,edition,stage,version,decision,reviewer,at) VALUES(?,1,?,?,?,'owner-access',?)",
  );
  const get = async () =>
    (await read()).guides.find((x: any) => x.key === "tracking");
  assert.match((await get()).next, /Próxima conferência/);
  for (const stage of ["intake", "dispatch", "delivery", "service"])
    put.run(randomUUID(), stage, 1, "review", Date.now());
  const complete = await get();
  assert.match(complete.next, /Aguardar provas/);
  assert.equal(complete.approval, false);
  assert.ok(complete.steps.every((x: any) => x.proofStatus === "N/D"));
  put.run(randomUUID(), "dispatch", 2, "revoke", Date.now());
  assert.match((await get()).next, /retirada · TITAN/);
});

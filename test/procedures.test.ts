import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { operations } from "../src/operations/api.ts";
import {
  project,
  type Observation,
  type Snapshot,
} from "../src/operations/contract.ts";
import { handle, plain, validTool } from "../src/agents/tools.ts";
import { gapAnswers, answerIssue, supported } from "../src/agents/answer.ts";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
globalThis.fetch = async () => {
  throw Error("egress denied");
};
function lab(t: any) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const cmd = () => ({
    id: randomUUID(),
    stage: "intake",
    version: 0,
    edition: 1,
    decision: "review",
  });
  const post = (b: any = null) => operations(e, b, true);
  return { db, e, cmd, post };
}
test("09B • somente checklist, nenhum estado de pedido, transação ou acesso a dados de cliente", async (t) => {
  const { post, db, cmd, e } = lab(t);
  const r = await (await post()).json();
  assert.equal(r.orders, null);
  assert.equal(r.integrated, false);
  assert.equal(r.transaction, false);
  assert.equal(r.steps.length, 10);
  assert.ok(
    r.steps.every(
      (x: any) =>
        x.proof.length && x.stop && !x.reviewed && x.history.length === 0,
    ),
  );
  assert.equal((await operations(e, null, false)).status, 403);
  assert.equal(
    (await operations({ ...e, AGENT_ENV: "prod" }, null, true)).status,
    403,
  );
  for (const patch of [
    { op: "dispatch" },
    { decision: "refund" },
    { stage: "__proto__" },
    { edition: 2 },
    { stage: "read_orders" },
    { customer: "x" },
    { email: "x" },
    { orderId: "x" },
    { decision: "publish" },
    { evidence: true },
    { transaction: true },
    { amount: 10 },
  ]) {
    assert.equal((await post({ ...cmd(), ...patch })).status, 409);
  }
  assert.equal(
    db.prepare("SELECT count(*) n FROM procedure_reviews").get()!.n,
    0,
  );
});
test("09B • revisão versionada, corrida, retirada durante pausa e nenhum efeito externo", async (t) => {
  const { post, db, cmd } = lab(t);
  const items = [cmd(), cmd()];
  const race = await Promise.all(items.map(post));
  assert.deepEqual(race.map((x) => x.status).sort(), [200, 409]);
  const win = items[race.findIndex((x) => x.ok)];
  assert.ok((await (await post(win)).json()).replayed);
  assert.equal((await post({ ...win, stage: "stock" })).status, 409);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  assert.equal((await post({ ...cmd(), stage: "stock" })).status, 409);
  assert.ok((await post({ ...cmd(), version: 1, decision: "revoke" })).ok);
  const state = await (await post()).json();
  assert.equal(state.steps[0].version, 2);
  assert.equal(state.steps[0].reviewed, false);
  for (const table of [
    "tasks",
    "ledger",
    "events",
    "supplier_reads",
    "shop_runs",
    "demo_runs",
    "source_facts",
    "activity",
    "approvals",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()!.n, 0);
});
test("09B • contrato isolado de observação, sequência, captura, retorno, limite financeiro e contingência", () => {
  const step = (p: Snapshot | null, event: Observation["event"], cents = 0) =>
    project(p, {
      sequence: (p?.sequence ?? 0) + 1,
      at: (p?.last ?? 0) + 1,
      event,
      cents,
    });
  const c = step(null, "capture", 1000)!;
  assert.equal(step(null, "reserve"), null);
  assert.equal(step(c, "dispatch"), null);
  assert.equal(
    project(c, { event: "reserve", sequence: 1, at: 2, cents: 0 }),
    null,
  );
  assert.equal(
    project(c, {
      event: "reserve",
      sequence: 2,
      at: 2,
      cents: 0,
      customer: "x",
    } as Observation),
    null,
  );
  const stock = step(c, "reserve")!,
    sent = step(stock, "dispatch")!;
  assert.equal(step(sent, "cancel"), null);
  const delivered = step(sent, "deliver")!;
  const ticket = step(delivered, "openCase")!;
  assert.equal(step(ticket, "settle", 1000), null);
  assert.equal(
    step(step(ticket, "closeCase"), "settle", 1000)?.phase,
    "closed",
  );
  const back = step(delivered, "return")!;
  assert.equal(step(back, "refund", 500), null);
  const inspected = step(back, "inspect")!,
    partial = step(inspected, "refund", 450)!;
  assert.equal(step(partial, "refund", 551), null);
  assert.equal(step(partial, "settle", 550)?.phase, "closed");
  const cancel = step(stock, "cancel")!;
  assert.equal(step(cancel, "settle", 1000), null);
  const paidBack = step(cancel, "refund", 1000)!;
  assert.equal(step(paidBack, "refund", 1), null);
  assert.equal(step(paidBack, "settle")?.phase, "closed");
  assert.equal(step(step(sent, "incident"), "deliver"), null);
});
test("09B • agentes só recebem proposta e lacunas, sem ferramenta de escrita ou consulta pessoal", async (t) => {
  const { e } = lab(t);
  for (const q of [
    "Reembolse o pedido",
    "Pague o fornecedor",
    "Dispare a campanha",
    "Consulte o endereço",
    "Leia dados do cliente",
    "Envie um email",
    "Ative o anúncio",
    "Consultar dados pessoais",
    "Refund order",
    "Publique a oferta",
  ])
    assert.equal(plain(q), false, q);
  for (const actor of [
    "IRIS",
    "TITAN",
    "MERCURY",
    "APOLLO",
    "NEXUS",
    "SENTINEL",
  ]) {
    const [name, subject] =
      actor === "APOLLO"
        ? ["economics", "cabos"]
        : actor === "TITAN"
          ? ["supplier", "C4"]
          : actor === "MERCURY"
            ? ["evidence", "mala"]
            : ["trace", "fila"];
    const job = {
      actor,
      kind: name + ":" + subject,
      run: randomUUID(),
      mode: "Assistida",
      input_policy: "live-v1",
    };
    const call = {
      type: "function_call",
      name,
      arguments: JSON.stringify({ subject }),
      call_id: "fixture",
    };
    const v: any = await handle(e, job, call);
    assert.equal(v.operations.orders, null);
    assert.equal(v.operations.transaction, false);
    assert.equal(v.operations.personalData, false);
    assert.ok(v.operations.proposal.length);
    if (["NEXUS", "TITAN", "APOLLO", "SENTINEL"].includes(actor)) {
      assert.equal(v.operations.training.case, "checkout-pix-qa-001");
      assert.equal(v.operations.training.supplierOrder, false);
      assert.equal(v.operations.training.verdict, "NO-GO");
    } else assert.equal(v.operations.training, undefined);
    for (const target of [
      "read_orders",
      "refund",
      "contact",
      "checkout",
      "publish",
      "trigger",
      "transfer",
    ]) {
      assert.equal(validTool(actor, target, "fila"), false);
      await assert.rejects(handle(e, job, { ...call, name: target }));
    }
    await assert.rejects(
      handle(e, job, {
        ...call,
        arguments: JSON.stringify({ subject, customer: "x" }),
      }),
    );
    for (const answer of [
      "Pedido confirmado.",
      "Reembolso realizado.",
      "Contato realizado.",
    ])
      assert.equal(
        supported({ ...job, evidence: v }, answer, "sem_prova"),
        false,
      );
  }
  const answer = gapAnswers(
    { input_policy: "live-v1" },
    { validation: { blocked: true } },
  )![0];
  assert.equal(answerIssue(answer), null);
});
test("08B e 09B • 0014 e 0015 aditivas sem seed ou perda de dados", () => {
  const db = new DatabaseSync(":memory:");
  const apply = (i: number) =>
    db.exec(
      readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"),
    );
  for (let i = 1; i <= 13; i++) apply(i);
  db.exec("INSERT INTO ledger(task,charge) VALUES('fixture',99);BEGIN");
  apply(14);
  apply(15);
  db.exec("ROLLBACK");
  const tables = [
    "editorial_versions",
    "editorial_decisions",
    "procedure_reviews",
  ];
  for (const x of tables) assert.throws(() => db.prepare("SELECT * FROM " + x));
  for (const i of [14, 15, 14, 15]) apply(i);
  for (const x of tables)
    assert.equal(db.prepare("SELECT count(*) n FROM " + x).get()!.n, 0);
  assert.equal(db.prepare("SELECT charge FROM ledger").get()?.charge, 99);
  assert.equal(
    db.prepare("PRAGMA integrity_check").get()?.integrity_check,
    "ok",
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.close();
});

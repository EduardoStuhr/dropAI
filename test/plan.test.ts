import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { board } from "../src/readiness/board.ts";
import { plan, items } from "../src/readiness/plan.ts";
import { reconcile } from "../src/readiness/settlement.ts";
import { seedDraft, domain } from "./desk-fixture.ts";
import { clock } from "../src/team.ts";
let egress = 0;
globalThis.fetch = async () => {
  egress++;
  throw Error("denied");
};
test.after(() => assert.equal(egress, 0));
function setup(t: import("node:test").TestContext) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e = {
    ...env,
    testTransport: undefined,
    AGENT_ENV: "qa",
    QA_ACCESS_AUTH_ENABLED: "true",
    SHOP_DOMAIN: domain,
  };
  const cmd = {
    id: randomUUID(),
    edition: 1,
    item: "1.4",
    version: 0,
    action: "review",
  };
  const read = async () => {
    const r = await board(e, null, true);
    assert.equal(r.status, 200);
    return r.json() as any;
  };
  const send = (extra = {}) => board(e, { ...cmd, ...extra }, true);
  return { e, db, cmd, read, send };
}
test("Plano privado · 120 critérios, nove áreas, quatro decisões conjuntas não delegáveis", async (t) => {
  const { send, read } = setup(t);
  assert.deepEqual(
    plan.map((x) => x.items.length),
    [11, 11, 14, 16, 19, 14, 9, 10, 16],
  );
  assert.equal(new Set(items.map((x) => x.id)).size, 120);
  const joint = items.filter((x) => x.owner === "Eduardo e Dot");
  assert.deepEqual(
    joint.map((x) => x.title.match(/\d\d\.\d\d/)?.[0]),
    ["05.08", "08.02", "08.04", "11.04"],
  );
  for (const row of joint)
    assert.equal((await send({ item: row.id })).status, 409);
  for (const patch of [
    { action: "publish" },
    { action: "approve" },
    { item: "__proto__" },
    { amount: 0 },
    { notes: "private" },
    { edition: 2 },
    { item: "1.4", owner: true },
  ])
    assert.equal((await send(patch)).status, 409);
  const view = await read();
  assert.equal(view.verdict, "NO-GO");
  assert.equal(view.release, false);
  assert.deepEqual(view.state, {});
});
test("Plano · revisão idempotente, concorrência, persistência, reabertura e pausa", async (t) => {
  const { db, cmd, read, send } = setup(t);
  const other = { ...cmd, id: randomUUID() };
  const pair = await Promise.all([send(), send(other)]);
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
  const win = pair[0].ok ? cmd : other;
  assert.ok((await (await send(win)).json()).replayed);
  assert.equal((await send({ ...win, item: "1.3" })).status, 409);
  assert.equal((await read()).state["1.4"].reviewed, true);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('true')) WHERE name='control'",
  );
  assert.equal((await send({ id: randomUUID(), item: "1.5" })).status, 409);
  assert.ok(
    (await send({ id: randomUUID(), action: "reopen", version: 1 })).ok,
  );
  const view = await read();
  assert.equal(view.state["1.4"].version, 2);
  assert.equal(view.state["1.4"].reviewed, false);
  assert.equal(
    db
      .prepare("SELECT COUNT(*) n FROM records WHERE name GLOB 'qa/plan/*'")
      .get()?.n,
    2,
  );
  db.exec("UPDATE records SET value='{}' WHERE name GLOB 'qa/plan/*'");
  assert.equal((await send({ item: "1.2" })).status, 409);
});
test("Plano · acesso, isolamento e nenhuma tarefa, dado sensível ou cobrança", async (t) => {
  const { db, e, read } = setup(t);
  for (const patch of [
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { testTransport: () => true },
    { viewer: true },
  ])
    assert.equal((await board({ ...e, ...patch }, null, true)).status, 403);
  assert.equal((await board(e, null, false)).status, 403);
  db.prepare("INSERT INTO records VALUES('study/canary',?)").run(
    JSON.stringify({ profit: 123456, customer: "PRIVATE" }),
  );
  const r = await read();
  assert.equal(r.signals.logistics.orders, null);
  assert.equal(r.signals.logistics.fulfillment, false);
  assert.doesNotMatch(
    JSON.stringify(r),
    /123456|PRIVATE|customer|myshopify|https:/,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM tasks").get()?.n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM ledger").get()?.n, 0);
});
test("Plano · contabilidade BRT, retenção de reserva, logística pendente e alertas reais do D1 local", async (t) => {
  const { db, read } = setup(t);
  const day = clock(Date.now()).slice(0, 10),
    month = day.slice(0, 7);
  seedDraft(db);
  const put = db.prepare(
    "INSERT INTO ledger(task,day,month,reserved,charge) VALUES(?,?,?,?,?)",
  );
  put.run("a", day, month, 230600, 13000);
  db.exec("UPDATE ledger SET web=1 WHERE task='a'");
  put.run("b", day, month, 12000, null);
  put.run("c", "1999-11-01", "1999-11", 20000, 20000);
  const { signals: s } = await read();
  assert.equal(s.usage.webUnreconciled, 1);
  assert.equal(s.usage.billed, null);
  assert.equal(s.usage.webAllowed, false);
  assert.match(s.alerts.join(), /Costs/);
  assert.equal(s.usage.held, 12000);
  assert.equal(s.usage.settled, 13000);
  assert.equal(s.usage.daily, 150000);
  assert.equal(s.usage.remaining, 125000);
  assert.equal(s.usage.calls, 2);
  assert.equal(s.usage.monthUsage, 25000);
  assert.match(s.alerts.join(), /APOLLO.*ATLAS/);
  assert.ok(s.logistics.snapshotAt);
  db.exec(
    "INSERT INTO events(id,topic,synced) VALUES('isolated.myshopify.com|x','products/update',0)",
  );
  const changed = (await read()).signals;
  assert.equal(changed.logistics.snapshotAt, null);
  assert.match(changed.alerts.join(), /TITAN/);
});
test("APOLLO · conciliação em centavos, sem inferir taxas, entrada, lucro ou confirmação", () => {
  const values = {
    captured: "120,71",
    fees: "4,05",
    refunded: "10",
    disputes: "0",
    withheld: "1,70",
    released: "0.05",
    received: "105,00",
  };
  assert.deepEqual(reconcile(values), {
    expected: 10501,
    difference: -1,
    received: 10500,
    profit: null,
    approved: false,
  });
  for (const value of ["", "0.001", "-1", "1e5", "2,0,1", "123456789"])
    assert.equal(reconcile({ ...values, fees: value }), null);
  assert.equal(reconcile({}), null);
  assert.equal(reconcile({ ...values, received: "105,01" })?.difference, 0);
});

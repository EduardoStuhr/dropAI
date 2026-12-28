import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { sourceAPI } from "../src/sources/api.ts";
import { validationAPI } from "../src/validation/api.ts";
import { reconciled, type Line } from "../src/validation/finance.ts";
import { assess } from "../src/validation/matrix.ts";
import { handle } from "../src/agents/tools.ts";

globalThis.fetch = async () => {
  throw Error("egress denied");
};
function local(t: any) {
  const { db, env } = sandbox();
  t.after(() => db.close());
  const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const run = (b: any = null) => validationAPI(e, b, true);
  const load = async () => {
    const r = await run();
    assert.equal(r.status, 200);
    return (await r.json()).list;
  };
  const candidate = randomUUID();
  const source = (body: any) => sourceAPI(e, body, true);
  const cmd = (c: any, action = "review", reason = "gaps") => ({
    id: randomUUID(),
    candidate,
    snapshot: c.snapshot,
    version: c.version,
    action,
    reason,
  });
  const register = async () => {
    assert.ok(
      (
        await source({
          op: "collect",
          id: candidate,
          kind: "candidate",
          topic: "cabos",
          parent: null,
          confirm: true,
        })
      ).ok,
    );
    assert.ok(
      (
        await source({
          op: "review",
          fact: candidate,
          id: randomUUID(),
          version: 0,
          decision: "approve",
          reason: "checked",
        })
      ).ok,
    );
    return (await load())[0];
  };
  return { db, e, run, load, source, cmd, register, candidate };
}
test("06B • vazio sem proposta, nenhuma concessão via cliente ou ambiente", async (t) => {
  const { load, register, cmd, run, e, db } = local(t);
  assert.deepEqual(await load(), []);
  for (const [patch, owner] of [
    [{}, false],
    [{ AGENT_ENV: "prod" }, true],
    [{ QA_ACCESS_AUTH_ENABLED: "false" }, true],
  ] as const) {
    assert.equal(
      (await validationAPI({ ...e, ...patch }, null, owner)).status,
      403,
    );
  }
  const c = await register();
  assert.equal(c.eligible, false);
  assert.equal(c.financial, null);
  assert.equal(c.checks.length, 14);
  assert.ok(c.checks.every((x: any) => x.next && x.risk));
  for (const patch of [
    { action: "approve" },
    { reason: "profit" },
    { snapshot: "0".repeat(64) },
    { version: 1 },
    { margin: 1 },
    { eligible: true },
    { owner: true },
    { op: "publish" },
    { action: "__proto__" },
  ])
    assert.equal((await run({ ...cmd(c), ...patch })).status, 409);
  assert.equal(
    db.prepare("SELECT count(*) n FROM candidate_checks").get()!.n,
    0,
  );
});
test("06B • concorrência, replay, reprovação, retenção e retirada em pausa", async (t) => {
  const { db, run, cmd, load, register } = local(t);
  const c = await register();
  const payloads = [cmd(c), cmd(c)];
  const both = await Promise.all(payloads.map(run));
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
  const yes = payloads[both.findIndex((x) => x.ok)];
  assert.equal((await (await run(yes)).json()).replayed, true);
  assert.equal(
    (await run({ ...yes, action: "reject", reason: "risk" })).status,
    409,
  );
  let [r] = await load();
  assert.ok(r.current && !r.eligible);
  assert.ok((await run(cmd(r, "reject", "market"))).ok);
  [r] = await load();
  assert.ok(r.rejected);
  assert.equal((await run(cmd(r))).status, 409);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  assert.ok((await run(cmd(r, "revoke", "withdraw"))).ok);
  [r] = await load();
  assert.equal(r.history.length, 3);
  assert.equal(r.decision, "Revogada");
  assert.equal((await run(cmd(r))).status, 409);
});
test("06B • mudança de evidência e revogação invalidam a revisão, sem reativação por retorno ao conjunto anterior", async (t) => {
  const { register, load, run, source, cmd, candidate } = local(t);
  const c = await register();
  assert.ok((await run(cmd(c))).ok);
  const [first] = await load();
  const date = new Date(Date.now() - 10800000).toISOString().slice(0, 10);
  const id = randomUUID();
  assert.ok(
    (
      await source({
        id,
        op: "collect",
        kind: "operator",
        topic: "cabos",
        parent: candidate,
        confirm: true,
        date,
        price: 1234,
      })
    ).ok,
  );
  const review = (v: number) =>
    source({
      id: randomUUID(),
      op: "review",
      fact: id,
      version: v,
      decision: v ? "revoke" : "approve",
      reason: v ? "withdraw" : "checked",
    });
  assert.ok((await review(0)).ok);
  const [updated] = await load();
  assert.equal(updated.current, false);
  assert.equal((await run(cmd(first, "reject", "cost"))).status, 409);
  assert.ok((await review(1)).ok);
  assert.equal((await load())[0].current, false);
});
test("06B • expiração e revogação da fonte, sem elegibilidade ou promoção de dados manuais", async (t) => {
  const { register, load, run, cmd, source, candidate } = local(t);
  const c = await register();
  assert.ok((await run(cmd(c))).ok);
  const real = Date.now;
  t.after(() => (Date.now = real));
  Date.now = () => c.until + 1;
  const [old] = await load();
  assert.ok(!old.current && !old.valid);
  Date.now = real;
  assert.ok(
    (
      await source({
        op: "review",
        id: randomUUID(),
        fact: candidate,
        version: 1,
        decision: "revoke",
        reason: "withdraw",
      })
    ).ok,
  );
  const [rev] = await load();
  assert.ok(!rev.current && !rev.eligible && !rev.valid);
  assert.equal((await run(cmd(rev))).status, 409);
});
test("06B • ATLAS, MERCURY, NEXUS, APOLLO e TITAN respeitam reprovação sem propagar identificadores", async (t) => {
  const { e, register, run, cmd } = local(t);
  const c = await register();
  for (const blocked of [false, true]) {
    if (blocked) assert.ok((await run(cmd(c, "reject", "identity"))).ok);
    for (const actor of ["ATLAS", "MERCURY", "NEXUS", "APOLLO", "TITAN"]) {
      const name =
        actor === "APOLLO"
          ? "economics"
          : actor === "TITAN"
            ? "supplier"
            : "evidence";
      const subject = actor === "TITAN" ? "C4" : "cabos";
      const v: any = await handle(
        e,
        { input_policy: "live-v1", actor, kind: name + ":" + subject },
        {
          type: "function_call",
          call_id: "local",
          name,
          arguments: JSON.stringify({ subject }),
        },
      );
      assert.equal(v.validation.blocked, blocked);
      assert.equal(v.validation.cac, null);
      assert.ok(v.validation.gaps.length);
      assert.ok(!JSON.stringify(v).includes(c.id));
    }
  }
});
test("06B • contrato contábil do mesmo item, moeda, período e mercado", () => {
  const a = [
    ["revenue", 10000],
    ["goods", 3000],
    ["carriage", 900],
    ["duties", 800],
    ["fees", 200],
    ["returns", 0],
    ["processing", 100],
    ["marketing", 101],
    ["newCustomers", 2],
  ].map(([metric, amount]) => ({
    metric,
    amount,
    sourceId: randomUUID(),
    currency: "BRL",
    market: "BR",
    sku: "T",
    unit: metric === "newCustomers" ? "customers" : "cents",
    method: "settled",
    start: 1,
    end: 5,
    reviewedAt: 6,
    state: "reviewed",
    validUntil: 9,
  })) as Line[];
  const run = (v: Line[]) => reconciled(v, "T", 8);
  assert.deepEqual(run(a), {
    contributionCents: 5000,
    marginBps: 5000,
    cacCents: 51,
  });
  for (const patch of [
    { state: "revoked" },
    { method: "manual" },
    { method: "projection" },
    { currency: "USD" },
    { market: "US" },
    { sku: "t" },
    { start: 2 },
    { end: 4 },
    { unit: "USD" },
    { amount: null },
    { amount: 1.2 },
    { validUntil: 8 },
    { amount: 0 },
    { sourceId: a[1].sourceId },
  ])
    assert.equal(run([{ ...a[0], ...patch } as Line, ...a.slice(1)]), null);
  assert.equal(run(a.slice(1)), null);
  assert.equal(run([...a.slice(0, -1), { ...a.at(-1)!, amount: 0 }]), null);
  assert.equal(
    run([{ ...a[0], amount: 4000 }, ...a.slice(1)])!.marginBps,
    -2500,
  );
});
test("06B • SKU, escopo e moeda divergentes não preenchem a identidade", () => {
  const c = {
    id: randomUUID(),
    kind: "candidate",
    status: "Revisada",
    topic: "cabos",
    observed: 1,
    expires: 10,
  };
  for (const v of [
    { currency: "USD", scope: "outro" },
    { currency: "BRL", scope: "CJGJ1734054-Gray" },
  ]) {
    const m = assess(
      [c, { ...c, ...v, kind: "variant", id: randomUUID(), parent: c.id }],
      c,
      5,
    );
    assert.equal(m.checks.find((x) => x.key === "identity")!.evidence, null);
    assert.equal(m.financial, null);
  }
});

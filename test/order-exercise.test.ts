import { test } from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import {
  exercise,
  assessExercise,
  trainingBoundary,
} from "../src/operations/exercise.ts";
import { operations } from "../src/operations/api.ts";
import { operationalBoundary } from "../src/operations/protocol.ts";

test("sanitized observed Pix test is excluded; all hypothetical cases stay NO-GO", () => {
  const x = exercise();
  assert.equal(x.id, "checkout-pix-qa-001");
  assert.equal(x.observation.test, true);
  assert.equal(x.observation.amountCents, 1000);
  assert.equal(x.observation.processing, "Não processado");
  assert.equal(x.observation.commercialItem, false);
  assert.equal(x.actual.decision, "TESTE EXCLUÍDO");
  assert.equal(x.providerCalls, 0);
  assert.equal(x.weightsTrained, false);
  for (const c of [x.actual, ...x.counterfactuals]) {
    assert.equal(c.verdict, "NO-GO");
    assert.ok(c.alerts.length);
    assert.ok(
      c.alerts.every((a) =>
        ["NEXUS", "TITAN", "APOLLO", "SENTINEL"].includes(a.actor),
      ),
    );
    for (const key of [
      "revenue",
      "dispatch",
      "transaction",
      "supplierOrder",
    ] as const)
      assert.equal(c[key], false);
  }
  assert.equal(x.counterfactuals.length, 12);
  assert.equal(x.actual.alerts[0].actor, "SENTINEL");
  assert.equal(x.counterfactuals[3].alerts[0].actor, "TITAN");
  assert.equal(x.counterfactuals[8].alerts[0].actor, "SENTINEL");
  assert.equal(x.counterfactuals[0].decision, "ORIGEM INDETERMINADA");
  assert.equal(x.counterfactuals[7].decision, "DUPLICADO · NÃO REPETIR");
  assert.match(x.counterfactuals[8].decision, /CONCILIAR/);
  assert.equal(x.counterfactuals[9].decision, "REVISÃO HUMANA");
  assert.match(x.counterfactuals[10].decision, /NÃO COMPROVA/);
  assert.match(x.counterfactuals[11].decision, /CONFERIR/);
  assert.ok(!/gid:\/\/|@[a-z]+\.|https?:\/\//i.test(JSON.stringify(x)));
  const full = {
    test: true,
    displayedPaid: true,
    duplicate: false,
    uncertainSubmission: false,
    accepted: true,
    tracking: true,
    proof: true,
    reconciled: true,
    skuMatched: true,
    stockCurrent: true,
    quoteCurrent: true,
    approvedCost: true,
    approvedDispatch: true,
  };
  assert.equal(assessExercise(full).decision, "TESTE EXCLUÍDO");
  for (const key of [
    "reconciled",
    "skuMatched",
    "stockCurrent",
    "quoteCurrent",
    "approvedCost",
    "approvedDispatch",
  ] as const) {
    const r = assessExercise({
      ...full,
      test: false,
      accepted: false,
      [key]: false,
    });
    assert.equal(r.decision, "EVIDÊNCIAS PENDENTES");
    assert.equal(r.missing.length, 1);
  }
});
test("four actual agent context boundaries include rules; no expansion of tool grants", () => {
  for (const actor of ["NEXUS", "TITAN", "APOLLO", "SENTINEL"]) {
    const b = operationalBoundary(actor)!;
    assert.equal(b.orders, null);
    assert.equal(b.transaction, false);
    assert.equal(b.training?.case, "checkout-pix-qa-001");
    assert.equal(b.training?.supplierOrder, false);
    assert.equal(b.training?.required.length, 6);
  }
  for (const actor of ["MERCURY", "IRIS", "PIXEL", "ATLAS"])
    assert.equal(trainingBoundary(actor), undefined);
});
test("private checklist provides drill without new records or provider calls; no execution action", async () => {
  const { env, db } = sandbox();
  try {
    const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
    const send: typeof fetch = async () => {
      throw Error("unexpected egress");
    };
    const res = await operations(e, null, true, send);
    assert.equal(res.status, 200);
    const d = (await res.json()) as any;
    assert.equal(d.training.id, exercise().id);
    assert.equal(d.orders, null);
    assert.equal(d.integrated, false);
    assert.equal(d.transaction, false);
    assert.equal(d.titanC7.length, 3);
    assert.ok(d.titanC7.every((t: { actor: string; status: string }) => t.actor === "TITAN" && t.status === "Bloqueado"));
    assert.ok(!JSON.stringify(d.titanC7).includes("https://"));
    assert.equal((await operations(e, null, false, send)).status, 403);
    for (const op of ["train", "supplierOrder", "dispatch", "approve", "retry"])
      assert.equal((await operations(e, { op }, true, send)).status, 409);
    for (const table of [
      "tasks",
      "ledger",
      "supplier_reads",
      "shop_runs",
      "demo_runs",
      "procedure_reviews",
      "activity",
      "approvals",
    ])
      assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()!.n, 0);
  } finally {
    db.close();
  }
});

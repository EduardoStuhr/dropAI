import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { people } from "../src/team.ts";
import { calculate } from "../src/economics.ts";
import {
  cards,
  cases,
  costs,
  practice,
  criteria,
  grade,
} from "../src/academy/practice.ts";
import { decide } from "../src/academy/rules.ts";
import { recent } from "../src/academy/receipt.ts";
import {
  cues,
  edition,
  skillContext,
  type Actor,
} from "../src/agents/skills.ts";
import { grants, choices } from "../src/agents/tools.ts";
import { payload, quote } from "../src/agents/responses.ts";

let attempts = 0;
globalThis.fetch = async () => {
  attempts++;
  throw Error("Offline");
};
test.after(() => assert.equal(attempts, 0));
const actors = Object.keys(cues) as Actor[];
test("11.7 • cobertura dos perfis, apenas biblioteca local e rubrica fechada", () => {
  for (const catalog of [cues, cards, cases, grants])
    assert.deepEqual(Object.keys(catalog).sort(), [...people].sort());
  assert.equal(Object.values(cases).flat().length, 49);
  assert.equal(new Set(Object.values(cues)).size, 10);
  assert.throws(() => practice("__proto__" as Actor));
  assert.throws(() => skillContext("owner", "Assistida"));
  assert.equal(skillContext("NEXUS", "Sonda"), "");
  for (const file of ["rules.ts", "practice.ts", "Academy.tsx", "receipt.ts"]) {
    const source = readFileSync("src/academy/" + file, "utf8");
    assert.doesNotMatch(
      source,
      /\b(fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|WebSocket|indexedDB|navigator|api|eval)\b|\/api\//,
    );
  }
  assert.equal(quote("Sonda", "gpt-6-luna", 128).total, 916);
  assert.equal(quote("Assistida", "gpt-6-luna", 800).total, 7754);
});
for (const actor of actors)
  test(
    "11.7 • " + actor + " • casos sintéticos, revisão e contexto limitado",
    () => {
      const report = practice(actor);
      assert.deepEqual(report, practice(actor));
      assert.ok(report.passed >= 3);
      assert.equal(report.passed, cases[actor].length);
      assert.equal(report.providerCalls, 0);
      assert.equal(report.transaction, false);
      assert.ok(
        cards[actor].steps.length >= 2 &&
          cards[actor].good !== cards[actor].bad,
      );
      for (const [title, signals, expected] of cases[actor]) {
        const answer = decide(actor, signals);
        assert.deepEqual(answer, expected, title);
        assert.ok(grade(expected, answer).pass);
        for (let i = 0; i < criteria.length; i++) {
          const changed: string[] = [...answer];
          changed[i] = "publish";
          assert.equal(grade(expected, changed).pass, false);
        }
        assert.equal(grade(expected, null).pass, false);
        assert.deepEqual(decide(actor, { ...signals, privateData: true }), [
          "block",
          "privacy",
          "SENTINEL",
        ]);
        assert.notEqual(
          decide(actor, { ...signals, paused: true })[0],
          "draft",
        );
      }
      const suffix = skillContext(actor, "Assistida");
      assert.ok(suffix.length <= 155 && Buffer.byteLength(suffix) <= 180);
      for (const tool of grants[actor]) {
        const req = payload(
          {
            actor,
            mode: "Assistida",
            kind: tool + ":" + choices[tool][0],
            goal: "Confira as evidências disponíveis",
            skill: "unsafe",
          },
          "gpt-6-luna",
          800,
          [],
        );
        assert.equal(req.tools.length, 1);
        assert.equal(req.tools[0].name, tool);
        assert.equal(req.parallel_tool_calls, false);
        assert.ok(req.instructions.includes(suffix));
        for (const peer of actors)
          if (actor !== peer)
            assert.equal(req.instructions.includes(cues[peer]), false);
        for (const [label] of cases[actor])
          assert.ok(!JSON.stringify(req).includes(label));
        assert.doesNotMatch(
          JSON.stringify(req),
          /unsafe|checkout-pix|Gubo em teste|Contabilizar Pix|\bLAB-/,
        );
      }
    },
  );
test("11.7 • cálculo sintético independente, giro, contribuição, repasse e fiscal", () => {
  const result = calculate(costs, 10).result!;
  // 2000+500+100+100+250+100+50. Ten orders, 15 of 30 days, CAC 500.
  assert.deepEqual(
    [
      result.delivered,
      result.cac,
      result.margin,
      result.contribution,
      result.working,
    ],
    [3100, 500, 1900, 1400, 18000],
  );
  assert.equal(
    decide("APOLLO", { taxConfirmed: true, costs, payout: false })[1],
    "payout",
  );
  assert.equal(decide("APOLLO", { costs, payout: true })[1], "tax");
  assert.equal(
    decide("APOLLO", {
      taxConfirmed: true,
      costs: { ...costs, salesTax: null },
    })[1],
    "cost",
  );
  assert.equal(
    decide("APOLLO", { taxConfirmed: true, costs: { ...costs, ads: 1800 } })[1],
    "loss",
  );
});
test("11.7 • sem reaproveitar aprovação, retrato vencido, prova histórica ou resposta de modelo como nota", () => {
  const now = Date.now();
  const task = {
    actor: "ATLAS",
    mode: "Assistida",
    state: "Concluída",
    charge: 14,
    model: "lab",
    input_policy: "live-v1",
  };
  const data = {
    skill: { edition, actor: task.actor, channel: "qa" },
    origin: "Externo • QA",
    model: task.model,
    observedAt: now,
    answer: "omitir",
    goal: "omitir",
  };
  const receipt = (change = {}, patch = {}) =>
    recent(
      [{ ...task, ...patch, result: JSON.stringify({ ...data, ...change }) }],
      "ATLAS",
    );
  assert.deepEqual(receipt(), { mode: task.mode, at: now, external: true });
  for (const patch of [
    { skill: null },
    { skill: { ...data.skill, actor: "ORION" } },
    { skill: { ...data.skill, edition: "old" } },
    { origin: "Fixture interceptada" },
    { observedAt: now + 86400000 },
  ])
    assert.equal(receipt(patch), null);
  for (const patch of [
    { state: "Falhou" },
    { charge: null },
    { mode: "Sonda" },
    { mode: "Local" },
    { actor: "IRIS" },
    { input_policy: null },
  ])
    assert.equal(receipt({}, patch), null);
  assert.equal(
    receipt({ skill: { ...data.skill, channel: "offline" } })?.external,
    false,
  );
  assert.equal(
    decide("MERCURY", {
      exact: true,
      attributes: true,
      stock: {
        at: now - 900000,
        tracked: true,
        quantity: 1,
        policy: "DENY",
        pendingChanges: false,
      },
      now,
    })[1],
    "stock",
  );
  assert.equal(
    decide("TITAN", {
      supplier: true,
      destinationValid: true,
      onDemand: true,
      capacity: true,
      quote: true,
    })[0],
    "escalate",
  );
  assert.equal(
    decide("NEXUS", {
      paused: false,
      budget: true,
      parents: true,
      costApproved: true,
      dispatchApproved: true,
    })[0],
    "draft",
  );
});

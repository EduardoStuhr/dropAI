// Leitura das fixtures públicas desta revisão. Sem ambiente, HTTP ou banco.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { products, observations, consulted } from "../../src/research.ts";
import { dossier } from "../../src/assessment.ts";
import { calendar, angles, formats, scenes } from "../../src/marketing/plan.ts";
import { actors, scenarios, projects, runId } from "../../src/sim/fixtures.ts";
import { init, advance, options, report } from "../../src/sim/engine.ts";
import { people } from "../../src/team.ts";

const dir = process.argv[2];
assert(dir, "Informe o diretório gerado por tools/sim-report.mjs");
assert.equal(observations.length, 10);
assert.equal(new Set(observations.map((x) => x.id)).size, 10);
assert.equal(consulted, "2026-12-28");
assert.equal(products.length, 3);
for (const p of products) {
  const d = dossier(p.id, consulted);
  assert.equal(d.eligible, false);
  assert.equal(d.blockers.length, 11);
  assert.equal(d.status, "Aguardando fornecedor");
  console.log(p.id, d.status, d.blockers.length, d.range);
}
assert.equal(calendar.length, 90);
assert.equal(new Set(calendar.map((x) => x.id)).size, 90);
for (const b of ["A", "B", "C"])
  assert.equal(
    new Set(calendar.filter((x) => x.brand === b).map((x) => x.day)).size,
    30,
  );
assert(calendar.every((x) => x.synthetic && !x.canPublish && !x.evidence));
assert.deepEqual([angles.length, formats.length], [9, 5]);
assert.deepEqual(
  [...new Set(calendar.map((x) => scenes(x).at(-1).end))].sort((a, b) => a - b),
  [15, 30, 45, 60],
);
assert.equal(readdirSync(dir).filter((p) => p.endsWith(".json")).length, 35);
assert.equal(scenarios.length, 35);
assert.deepEqual([...actors].sort(), [...people].sort());
assert.equal(actors.length, 10);
const totals = {
  events: 0,
  tasks: 0,
  tickets: 0,
  lines: 0,
  pending: 0,
  dead: 0,
};
const pending = {};
for (const [i, d] of scenarios.entries()) {
  let s = init(projects[0], runId(i + 1), d.id);
  for (const _ of d.moves) s = advance(s, options(s)[0], true);
  const item = JSON.parse(readFileSync(join(dir, d.id + ".json"), "utf8"));
  assert.deepEqual(item, report(s));
  assert(item.complete && item.orders.length <= 2);
  if (item.pending.length) pending[d.id] = item.pending.length;
  if (d.id === "DEMO-OK")
    assert.equal(new Set(item.tasks.map((t) => t.actor)).size, 10);
  for (const key of Object.keys(totals))
    totals[key] += (key === "lines" ? item.summary.list : item[key]).length;
}
assert.deepEqual(totals, {
  events: 318,
  tasks: 1434,
  tickets: 37,
  lines: 319,
  pending: 5,
  dead: 1,
});
assert.deepEqual(pending, {
  "DEMO-AMOUNT": 1,
  "DEMO-RACE": 2,
  "DEMO-DLQ": 1,
  "DEMO-INCOMPLETE": 1,
});
console.log(totals, pending);
const root = dirname(fileURLToPath(import.meta.url));
const matrix = readFileSync(join(root, "matriz.csv"), "utf8")
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((l) => l.split(";"));
assert.equal(new Set(matrix.map((r) => r[0])).size, matrix.length);
assert(matrix.length >= 20);
for (const row of matrix) {
  assert(
    row.length === 10 &&
      row.every((x) => x.trim().length && !/^[=+@-]/.test(x)),
    row[0],
  );
  assert(
    [
      "Comprovado",
      "Implementado não homologado",
      "Testado local",
      "Simulado",
      "Pendente",
      "Bloqueado",
      "N/A",
    ].includes(row[4]),
  );
}
console.log("Linhas de decisão", matrix.length);
for (const cap of [300, 500, 1000, 2000, 5000]) {
  const amounts = [20, 20, 40, 20].map((p) => (cap * p) / 100);
  assert.equal(
    amounts.reduce((a, b) => a + b, 0),
    cap,
  );
  console.log("Hipótese BRL", cap, ...amounts);
}

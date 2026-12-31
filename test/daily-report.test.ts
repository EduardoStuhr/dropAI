import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  dailyReport,
  readSnapshot,
  type Snapshot,
} from "../src/operations/daily-report.ts";

const now = Date.parse("2026-12-31T15:00:00.000Z");
const base: Snapshot = {
  now,
  control: { paused: true, scheduled: false, level: 1 },
  tasks: [],
  ledger: [],
  operators: [{ name: "APOLLO", cap: 15000, enabled: true }],
  shopProducts: null,
  ordersIntegrated: false,
};

test("5.17 • relatório diário é datado em BRT e não inventa receita", () => {
  const report = dailyReport(base);
  assert.equal(report.day, "2026-12-31");
  assert.equal(report.timezone, "America/Sao_Paulo");
  assert.equal(report.cron, false);
  assert.equal(report.sent, false);
  assert.equal(report.commercial.orders, null);
  assert.equal(report.commercial.revenueCents, null);
  assert.match(report.commercial.reason, /N\/D/);
  assert.deepEqual(dailyReport(base), report);
});

test("5.18 • alertas cobrem agenda, prazo, falha, reserva e limite sem enviar aviso", () => {
  const report = dailyReport({
    ...base,
    control: { paused: false, scheduled: true, level: 2 },
    tasks: [
      { actor: "NEXUS", state: "Em execução", deadline: now + 1000, lease: now - 1 },
      { actor: "IRIS", state: "Falhou", deadline: now + 1000, lease: 0 },
      { actor: "APOLLO", state: "Aguardando aprovação", deadline: now + 1000, lease: 0 },
    ],
    ledger: [
      { actor: "APOLLO", day: "2026-12-31", charge: null, reserved: 15000 },
    ],
    shopProducts: 0,
  });
  const codes = report.alerts.map((a) => a.code);
  for (const code of [
    "AGENDA_LIGADA",
    "TAREFA_VENCIDA",
    "TAREFA_FALHOU",
    "DECISAO_PENDENTE",
    "RESERVA_ABERTA",
    "LIMITE_PERFIL",
    "PEDIDOS_NAO_INTEGRADOS",
    "CATALOGO_VAZIO",
  ])
    assert.ok(codes.includes(code), code);
  assert.equal(report.sent, false);
  assert.equal(report.counts.overdue, 1);
});

test("5.16 • leitura D1 local monta o retrato sem ligar cron de produção", () => {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i <= 17; i++)
    db.exec(readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"));
  db.exec(
    "UPDATE records SET value='{\"paused\":true,\"scheduled\":false,\"level\":1}' WHERE name='control'",
  );
  const snap = readSnapshot(db, now);
  const report = dailyReport(snap);
  assert.equal(snap.control.paused, true);
  assert.equal(snap.control.scheduled, false);
  assert.equal(snap.shopProducts, null);
  assert.equal(snap.operators.length, 10);
  assert.equal(report.cron, false);
  assert.ok(report.alerts.some((a) => a.code === "CATALOGO_ND"));
  const official = readFileSync("src/official.ts", "utf8");
  const wrangler = readFileSync("wrangler.official.toml", "utf8");
  assert.doesNotMatch(official, /async scheduled/);
  assert.match(wrangler, /crons = \[\]/);
  db.close();
});

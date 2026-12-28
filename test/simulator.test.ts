import test from "node:test";
import assert from "node:assert/strict";
import {
  actions,
  actors,
  scenarios,
  limits,
  projects,
  version,
} from "../src/sim/fixtures.ts";
import {
  advance,
  check,
  options,
  report,
  init,
  control,
  finished,
  Conflict,
  type Run,
} from "../src/sim/engine.ts";
import { summarize } from "../src/sim/ledger.ts";
import { people } from "../src/team.ts";
const start = (slug: string) =>
  init(projects[0], "DEMO-RUN-001", "DEMO-" + slug);
function until(s: Run, n = limits.events) {
  for (let i = 0; i < n && !finished(s); i++)
    s = advance(s, options(s)[0], true);
  return s;
}
// Independent, fixed cents from the fixture. No production formula or rate helper is imported.
// Tuple is cash, carrying result, available, units lost, total returned funds, shipment count.
const oracle: Record<string, number[]> = {
  OK: [1930, 1930, 3, 0, 0, 1],
  DECLINE: [0, 0, 4, 0, 0, 0],
  CAPTURE: [1930, 1930, 3, 0, 0, 1],
  EMPTY: [-270, -270, 0, 0, 5000, 0],
  SUPPLIER: [-270, -270, 4, 0, 5000, 0],
  DELAY: [1930, 1930, 3, 0, 0, 1],
  LOST: [-2770, -2770, 3, 1, 5000, 1],
  CANCEL: [-270, -270, 4, 0, 5000, 0],
  RECALL: [-3220, -1420, 4, 0, 5000, 1],
  RETURN: [-3220, -1420, 4, 0, 5000, 1],
  PART: [3270, 3270, 2, 0, 1500, 1],
  REPLAY: [-3220, -1420, 4, 0, 5000, 1],
  DAMAGE: [-3220, -3220, 3, 1, 5000, 1],
  DISPUTE: [-2770, -2770, 3, 0, 5000, 1],
  AMOUNT: [4430, 4430, 4, 0, 0, 0],
  EVENT: [1930, 1930, 3, 0, 0, 1],
  TIMEOUT: [1930, 1930, 3, 0, 0, 1],
  STOP: [1930, 1930, 3, 0, 0, 1],
  RECOVER: [1930, 1930, 3, 0, 0, 1],
  RACE: [8860, 8860, 0, 0, 0, 0],
  EXPIRE: [-270, -270, 4, 0, 5000, 0],
  INVALID: [1930, 1930, 3, 0, 0, 1],
  DLQ: [4430, 4430, 4, 0, 0, 0],
  PENDING: [1930, 1930, 3, 0, 0, 1],
  VOID: [0, 0, 4, 0, 0, 0],
  PRICE: [-270, -270, 4, 0, 5000, 0],
  SHORT: [-270, -270, 4, 0, 5000, 0],
  WRONG: [-3220, -1420, 4, 0, 5000, 1],
  INCOMPLETE: [3270, 3270, 2, 1, 1500, 1],
  REPLACE: [-570, -570, 2, 1, 0, 2],
  ORDER: [1930, 1930, 3, 0, 0, 1],
  ALERT: [0, 0, 4, 0, 0, 0],
  LIMIT: [-2770, -2770, 3, 0, 5000, 1],
  FULL: [4680, 4680, 2, 0, 0, 1],
  ZERO: [0, 0, 4, 0, 0, 0],
};
test("009A • 35 oráculos independentes de caixa, resultado, estoque e estorno", () => {
  assert.equal(Object.keys(oracle).length, 35);
  assert.equal(scenarios.length, 35);
  for (const d of scenarios) {
    const slug = d.id.slice(5);
    let s = start(slug);
    for (const [index, m] of d.moves.entries()) {
      const before = s,
        cmd = options(s)[0];
      s = advance(s, cmd, true);
      assert.equal(s.seq, index + 1);
      assert.equal(cmd.packet.kind, m.kind);
      assert.strictEqual(s, advance(s, cmd, true));
      assert.equal(
        s.stock.initial,
        s.stock.available +
          s.stock.reserved +
          s.stock.committed +
          s.stock.out +
          s.stock.inspection +
          s.stock.lost,
      );
      for (const o of s.orders) {
        assert.ok(o.captured >= 0 && o.captured >= o.refunded + o.chargedBack);
        const net = o.captured - o.refunded - o.chargedBack;
        const expected =
          net -
          (o.captured ? Math.round(o.captured * 0.03) + 120 : 0) -
          Math.round(net * 0.06) -
          o.sent * (1800 * o.qty + 700) -
          (o.delivery === "Retornada" ? 450 : 0);
        assert.equal(summarize(s.lines, o.id).cash, expected, d.id);
      }
      if (["Duplicado", "Rejeitado"].includes(s.events.at(-1)!.status)) {
        for (const k of ["stock", "orders", "lines", "tickets"] as const)
          assert.deepEqual(s[k], before[k]);
      }
    }
    assert.ok(finished(s));
    assert.deepEqual(s, until(start(slug)));
    const { cash, profit, sums } = summarize(s.lines);
    assert.deepEqual(
      [
        cash,
        profit,
        s.stock.available,
        s.stock.lost,
        sums.refund + sums.chargeback,
        s.orders.reduce((n, o) => n + o.sent, 0),
      ],
      oracle[slug],
      d.id,
    );
    assert.equal(sums.loss, s.stock.lost * 1800);
    assert.equal(sums.asset, s.stock.returned * 1800);
    assert.equal(new Set(s.lines.map((x) => x.id)).size, s.lines.length);
    assert.equal(new Set(s.events.map((e) => e.seq)).size, s.events.length);
  }
});
test("009A • reservas e retornos só liberam unidades nos marcos permitidos", () => {
  for (const slug of ["RETURN", "RECALL", "DAMAGE"]) {
    let s = start(slug);
    while (!finished(s)) {
      s = advance(s, options(s)[0]);
      const o = s.orders[0];
      if (o?.returned === "Em retorno") assert.equal(s.stock.available, 3);
      if (o?.stock === "Em inspeção") {
        assert.equal(s.stock.available, 3);
        assert.equal(s.stock.inspection, 1);
      }
    }
  }
  const s = until(start("EXPIRE"), 4);
  assert.ok(until(s, 1).hour >= s.orders[0].expires);
  assert.equal(until(start("DELAY")).orders[0].attempts, 2);
});
test("009A • rodada única, papéis, versão, limite de controle e chave do projeto", () => {
  let s = start("OK");
  const c = options(s)[0];
  for (const bad of [
    null,
    [],
    {},
    { ...c, price: 1 },
    { ...c, version: "v0" },
    { ...c, project: projects[1] },
    { ...c, packet: { ...c.packet, source: "DEMO-X" } },
    { ...c, packet: { ...c.packet, amount: -1 } },
  ])
    assert.throws(() => advance(s, bad), Conflict);
  for (let i = 0; i < limits.controls; i++) s = advance(s, control(s));
  assert.throws(() => advance(s, control(s)), Conflict);
  assert.ok(finished(until(s)));
  assert.throws(() => init("DEMO-OUT", "DEMO-RUN-001", "DEMO-OK"));
  for (const slug of ["REPLACE", "DISPUTE"]) {
    let x = start(slug);
    while (!["chargeback", "replace"].includes(options(x)[0].packet.kind))
      x = advance(x, options(x)[0]);
    assert.throws(() => advance(x, options(x)[0]), Conflict);
  }
});
test("009A • relógio, tentativas, fila de falhas e reserva única", () => {
  const q = until(start("DLQ"));
  assert.deepEqual(
    q.events.slice(-3).map((e) => [e.hour, e.packet.attempt, e.nextHour]),
    [
      [5, 1, 7],
      [7, 2, 11],
      [11, 3, 0],
    ],
  );
  assert.equal(q.dead.length, 1);
  assert.equal(options(q).length, 0);
  assert.equal(
    until(start("TIMEOUT")).events.find((e) => e.packet.kind === "confirm")
      ?.packet.attempt,
    2,
  );
  const s = until(start("RACE"), 6),
    [a, b] = options(s);
  for (const winner of [a, b]) {
    const won = advance(s, winner);
    assert.throws(() => advance(won, winner === a ? b : a), Conflict);
    const end = until(won);
    assert.equal(end.winner, winner.packet.order);
    assert.equal(end.stock.reserved, 1);
    assert.equal(end.stock.available, 0);
  }
});
test("009A • reconciliação, período, categoria e falha fechada", () => {
  const s = until(start("RETURN"));
  const sum = summarize(s.lines);
  assert.equal(sum.sums.gross, 5000);
  assert.equal(sum.sums.discount, 500);
  assert.equal(sum.sums.shipping, 500);
  assert.equal(sum.sums.capture, 5000);
  assert.equal(sum.sums.tax, 0);
  assert.equal(sum.sums.refund, 5000);
  assert.equal(sum.net, 0);
  assert.equal(
    summarize(s.lines, "", 1).cash + summarize(s.lines, "", 2).cash,
    sum.cash,
  );
  assert.equal(summarize(s.lines, "", 0, "purchase").cash, -1800);
  const invalid = structuredClone(s);
  invalid.stock.available = -1;
  assert.throws(() => check(invalid));
  const money = structuredClone(s);
  money.lines[0].amount++;
  assert.throws(() => report(money));
});
test("009A • perfis, respostas sem envio e saída reproduzível sem rede", () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error("Offline");
  };
  try {
    assert.deepEqual([...actors].sort(), [...people].sort());
    const ok = until(start("OK"));
    assert.equal(new Set(ok.tasks.map((t) => t.actor)).size, 10);
    for (const d of scenarios) {
      const run = until(start(d.id.slice(5)));
      run.tasks.forEach((t, i) => {
        assert.equal(t.parent, run.tasks[i - 1]?.id ?? null);
        assert.equal(t.version, version);
        assert.ok(run.events.some((e) => e.id === t.event));
      });
      assert.ok(run.tickets.every((t) => t.status.includes("sem envio")));
      assert.doesNotMatch(
        JSON.stringify(report(run)),
        /https?:|@|cookie|password|token|authorization/i,
      );
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});
test("009A • encerramento não quita pendências e contrapartidas são verificadas", () => {
  for (const [id, n] of [
    ["OK", 0],
    ["RACE", 2],
    ["DLQ", 1],
    ["INCOMPLETE", 1],
    ["AMOUNT", 1],
    ["ZERO", 0],
  ] as const)
    assert.equal(report(until(start(id))).pending.length, n);
  const run = until(start("OK"));
  for (const key of ["amount", "cash", "profit", "day"] as const) {
    const copy = structuredClone(run);
    copy.lines.find((l) => l.category === "fees")![key]++;
    assert.throws(() => check(copy));
  }
});

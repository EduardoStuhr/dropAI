import assert from "node:assert/strict";
import { scenarios, runId, version, limits } from "../src/sim/fixtures.ts";
import { options, control, finished, advance } from "../src/sim/engine.ts";
export async function simulateHTTP({
  t,
  db,
  local,
  post,
  host,
  a,
  v,
  restart,
}) {
  const project = "DEMO-LAB",
    other = "DEMO-ENSAIO";
  const route = (n, p = project) => "sim?project=" + p + "&run=" + runId(n);
  const begin = (n, slug, p = project) => ({
    project: p,
    run: runId(n),
    version,
    op: "start",
    scenario: "DEMO-" + slug,
  });
  const read = async (n, p = project) =>
    (
      await local(host + "/api/" + route(n, p), { headers: { cookie: a } })
    ).json();
  const send = (n, c, cert = "valid") => post(route(n), c, a, cert);
  const start = async (n, slug) =>
    (await (await send(n, begin(n, slug))).json()).state;
  async function apply(n, c) {
    const res = await send(n, c);
    assert.equal(res.status, 200, "run " + n + " • " + c.packet.kind);
    return (await res.json()).state;
  }
  const advanceBy = async (n, s, times) => {
    for (let i = 0; i < times; i++) s = await apply(n, options(s)[0]);
    return s;
  };
  const rows = async (sql) => (await db().prepare(sql).all()).results;
  const existing = async () =>
    Promise.all(
      [
        "tasks",
        "activity",
        "operators",
        "memory",
        "ledger",
        "events",
        "approvals",
        "shop_runs",
        "shop_rows",
        "shop_active",
        "shop_pages",
        "marketing_reviews",
        "design_reviews",
        "product_decisions",
        "engine_config",
        "transitions",
        "records",
      ].map((k) => rows("SELECT * FROM " + k + " ORDER BY rowid")),
    );
  const original = JSON.stringify(await existing());
  await t.test(
    "009A • HTTP, sessão, origem, chaves, isolamento, pausa e limites de rejeição",
    async () => {
      const path = route(70),
        cmd = begin(70, "OK");
      assert.equal((await local(host + "/api/" + path)).status, 401);
      assert.equal((await post(path, cmd, v)).status, 403);
      assert.equal(
        (await post(path, cmd, a, "", "https://example.invalid")).status,
        403,
      );
      assert.equal((await send(70, { ...cmd, op: "publish" })).status, 404);
      const s = await start(70, "OK");
      assert.equal((await send(70, begin(70, "EMPTY"))).status, 409);
      assert.equal(
        (await post(route(70, other), begin(70, "ZERO", other), a)).status,
        200,
      );
      assert.equal((await read(70, other)).state.scenario, "DEMO-ZERO");
      const first = options(s)[0],
        next = await apply(70, first);
      assert.equal((await (await send(70, first)).json()).replayed, true);
      assert.equal((await (await send(70, cmd)).json()).state.seq, 1);
      for (const c of [
        { ...first, packet: { ...first.packet, amount: 1 } },
        { ...first, expected: 2 },
        { ...options(next)[0], owner: true },
        { ...options(next)[0], project: other },
        { ...options(next)[0], version: "DEMO-OLD" },
        ...["source", "order", "key", "kind"].map((k) => ({
          ...options(next)[0],
          packet: { ...options(next)[0].packet, [k]: "DEMO-INVALID" },
        })),
      ]) {
        assert.equal((await send(70, c)).status, 409);
      }
      const paused = await apply(70, control(next));
      assert.equal((await send(70, options(next)[0])).status, 409);
      const resumed = await apply(70, control(paused));
      for (let i = 0; i < 35; i++)
        assert.equal((await send(70, { op: "publish" })).status, 409);
      const history = await read(70);
      assert.deepEqual(history.state, resumed);
      assert.equal(history.rejected.length, limits.rejections);
      assert.equal((await read(70, other)).state.seq, 0);
      assert.equal((await start(71, "OK")).seq, 0);
      assert.equal((await read(70)).state.seq, 3);
    },
  );
  await t.test(
    "009A • disputa real no D1 pela última unidade e repetição simultânea",
    async () => {
      const n = 72,
        s = await start(n, "RACE");
      const pair = await Promise.all([
        send(n, options(s)[0]),
        send(n, options(s)[0]),
      ]);
      const replay = await Promise.all(pair.map((x) => x.json()));
      assert.equal(replay.filter((x) => x.replayed).length, 1);
      const ready = await advanceBy(n, replay[0].state, 5),
        both = options(ready);
      assert.equal(both.length, 2);
      const race = await Promise.all(both.map((c) => send(n, c)));
      assert.deepEqual(race.map((x) => x.status).sort(), [200, 409]);
      const won = (await read(n)).state;
      assert.equal(won.winner, both[race.findIndex((x) => x.ok)].packet.order);
      const end = await apply(n, options(won)[0]);
      assert.equal(end.stock.reserved, 1);
      assert.equal(end.stock.available, 0);
      assert.equal(
        end.orders.filter((o) => o.state === "Sem estoque").length,
        1,
      );
    },
  );
  await t.test(
    "009A • erro injetado em lançamento após saída, rollback e novo processo local",
    async () => {
      const n = 73,
        s = await advanceBy(n, await start(n, "OK"), 6);
      const ship = options(s)[0];
      assert.equal(ship.packet.kind, "ship");
      const tables = async () =>
        JSON.stringify(
          await Promise.all(
            ["demo_runs", "demo_lines", "demo_events"].map((k) =>
              rows("SELECT * FROM " + k + " ORDER BY rowid"),
            ),
          ),
        );
      const before = await tables();
      // Trigger exists only inside this disposable test database.
      await db()
        .prepare(
          "CREATE TRIGGER demo_fixture_fault BEFORE INSERT ON demo_lines WHEN NEW.run='DEMO-RUN-073' AND json_extract(NEW.entry,'$.category')='freight' BEGIN SELECT RAISE(ABORT,'DEMO test'); END;",
        )
        .run();
      assert.equal((await send(n, ship)).status, 500);
      assert.ok(before === (await tables()));
      await db().prepare("DROP TRIGGER demo_fixture_fault").run();
      const waiting = await advanceBy(74, await start(74, "DLQ"), 5);
      assert.equal(waiting.nextHour, waiting.hour + 2);
      await restart();
      assert.deepEqual((await read(n)).state, s);
      assert.deepEqual((await read(74)).state, waiting);
      const recovered = await apply(n, ship);
      assert.equal(recovered.stock.out, 1);
      assert.equal(
        recovered.lines.filter((x) => x.category === "purchase").length,
        1,
      );
      assert.equal((await (await send(n, ship)).json()).replayed, true);
      assert.equal((await advanceBy(74, waiting, 2)).dead.length, 1);
    },
  );
  await t.test(
    "009A • 35 cenários completos no Worker local, titular simulado e trilha espelhada",
    async () => {
      const initial = Number(
        (
          await local(host + "/api/" + route(70), { headers: { cookie: a } })
        ).headers.get("x-test-requests"),
      );
      for (const [i, d] of scenarios.entries()) {
        const n = i + 1;
        let s = await start(n, d.id.slice(5));
        for (let j = 0; !finished(s) && j < limits.events; j++) {
          const c = options(s)[0];
          if (["chargeback", "replace"].includes(c.packet.kind)) {
            for (const cert of ["", "wrong", "revoked"])
              assert.equal((await send(n, c, cert)).status, 403);
          }
          const next = await apply(n, c);
          assert.deepEqual(next, advance(s, c, true));
          s = next;
        }
        assert.ok(finished(s));
        const id = runId(n);
        const query = async (k, f) =>
          (
            await db()
              .prepare(
                "SELECT " +
                  f +
                  " body FROM " +
                  k +
                  " WHERE project=? AND run=? ORDER BY rowid",
              )
              .bind(project, id)
              .all()
          ).results.map((r) => JSON.parse(r.body));
        assert.deepEqual(await query("demo_events", "event"), s.events);
        assert.deepEqual(await query("demo_lines", "entry"), s.lines);
      }
      const res = await local(host + "/api/" + route(70), {
        headers: { cookie: a },
      });
      assert.equal(Number(res.headers.get("x-test-requests")), initial);
      assert.ok(
        JSON.stringify(await existing()) === original,
        "tabelas anteriores intactas",
      );
    },
  );
  // Existing control endpoint used only by fixtures on the local D1.
  await t.test("009A • interrupção global prevalece na gravação", async () => {
    const n = 75,
      s = await start(n, "OK");
    await post("control", { key: "paused", value: true }, a);
    assert.equal((await send(n, options(s)[0])).status, 409);
    assert.equal((await send(76, begin(76, "OK"))).status, 409);
    assert.equal((await read(n)).state.seq, 0);
    await post("control", { key: "paused", value: false }, a);
    assert.equal((await apply(n, options(s)[0])).seq, 1);
  });
}

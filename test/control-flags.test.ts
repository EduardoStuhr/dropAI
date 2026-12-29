// Local synthetic D1-compatible SQLite only. No real identity or provider.
import test from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { repo } from "../src/db.ts";
import { live, updateControl } from "../src/control.ts";
import { operations } from "../src/operations/api.ts";
import { readFailure, readNotice } from "../src/operations/read-stage.ts";
import * as gubo from "./gubo-fixture.ts";
import * as orders from "./order-read-fixture.ts";

globalThis.fetch = async () => {
  throw Error("Egress denied");
};
function setup() {
  const { db, env } = sandbox();
  const e = {
    ...env,
    ...orders.credentials(),
    ...orders.gates,
    ...gubo.gates,
    GUBO_TEST_API_KEY: gubo.key(),
  };
  const write = (value: string) =>
    db.prepare("UPDATE records SET value=? WHERE name='control'").run(value);
  const get = () => repo(e).get("control");
  const open = () => db.prepare("SELECT " + live + " AS ok").get()?.ok;
  const count = () => db.prepare("SELECT count(*) n FROM quota").get()?.n;
  return { db, e, write, get, open, count };
}

test("11.8 • preserve JSON types and normalize only the integer legacy pair on write", async () => {
  const { db, write, get, open } = setup();
  try {
    const save = db.prepare(updateControl);
    for (const paused of [true, false, 1, 0]) {
      for (const scheduled of [true, false, 1, 0]) {
        const flags = { paused, scheduled, market: "Brasil", level: 2 };
        const raw = JSON.stringify(flags);
        write(raw);
        const expected = { ...flags, paused: !!paused, scheduled: !!scheduled };
        assert.deepEqual(await get(), expected);
        assert.equal(open(), Number(!paused));
        assert.equal(
          db.prepare("SELECT value FROM records WHERE name='control'").get()
            ?.value,
          raw,
        );
        assert.equal(
          save.run("$.market", JSON.stringify("Brasil Sul")).changes,
          1,
        );
        assert.deepEqual(
          JSON.parse(
            String(
              db.prepare("SELECT value FROM records WHERE name='control'").get()
                ?.value,
            ),
          ),
          { ...expected, market: "Brasil Sul" },
        );
        save.run("$.level", "3");
        save.run("$.scheduled", "false");
        save.run("$.paused", "true");
        assert.deepEqual(await get(), {
          level: 3,
          market: "Brasil Sul",
          paused: true,
          scheduled: false,
        });
      }
    }
  } finally {
    db.close();
  }
});
test("11.8 • null, string, missing, duplicate, fractional and malformed states block SQL and both readers before quota", async () => {
  const { db, write, get, e, count, open } = setup();
  try {
    const invalid = [
      "{}",
      '{"paused":false}',
      '{"scheduled":false}',
      '{"paused":0,"paused":1,"scheduled":0}',
      "null",
    ];
    for (const bad of [
      "null",
      '""',
      '"false"',
      '"true"',
      '"0"',
      '"1"',
      "-1",
      "2",
      "0.0",
      "1.0",
      "0.5",
      "[]",
      "{}",
    ]) {
      invalid.push(
        '{"paused":' + bad + ',"scheduled":false}',
        '{"paused":false,"scheduled":' + bad + "}",
      );
    }
    assert.throws(() => write("not-json"), /malformed JSON/); // Existing 0009 safety trigger.
    const cmds = [gubo.command(), orders.command()];
    let attempts = 0;
    const before = count();
    for (const value of invalid) {
      write(value);
      const state = await get();
      assert.equal(state.invalidControl, true, value);
      assert.equal(state.paused, true);
      assert.equal(state.scheduled, false);
      assert.equal(open(), 0);
      assert.equal(
        db.prepare(updateControl).run("$.paused", "false").changes,
        0,
      );
      for (const b of cmds) {
        const res = await operations(e, b, true, async () => {
          attempts++;
          throw Error("should not run");
        });
        assert.equal(res.status, 409);
        assert.deepEqual(await res.json(), readFailure("CONTROL"));
      }
    }
    db.exec("DELETE FROM records WHERE name='control'");
    assert.equal((await get()).invalidControl, true);
    assert.equal(
      ((await (await operations(e, gubo.command(), true)).json()) as any).stage,
      "CONTROL",
    );
    assert.equal(attempts, 0);
    assert.equal(count(), before);
  } finally {
    db.close();
  }
});
test("11.8 • legacy 0/1 gates remain strict across calls with no implicit conversion or retry", async () => {
  const { db, write, e, count } = setup();
  try {
    const gu = gubo.guboTransport(e.GUBO_TEST_API_KEY, {
      afterConnection: () => write('{"paused":1,"scheduled":0}'),
    });
    const or = orders.transport(e, {
      afterGrant: () => write('{"paused":0,"scheduled":1}'),
    });
    const before = count();
    for (const [raw, stage] of [
      ['{"paused":1,"scheduled":0}', "PAUSED"],
      ['{"paused":0,"scheduled":1}', "SCHEDULED"],
    ] as const) {
      write(raw);
      for (const [cmd, send] of [
        [gubo.command(), gu.send],
        [orders.command(), or.send],
      ] as const)
        assert.deepEqual(
          await (await operations(e, cmd, true, send)).json(),
          readFailure(stage),
        );
    }
    assert.equal(count(), before);
    write('{"paused":0,"scheduled":0}');
    assert.deepEqual(
      await (await operations(e, gubo.command(), true, gu.send)).json(),
      readFailure("PAUSED"),
    );
    write('{"paused":0,"scheduled":0}');
    assert.deepEqual(
      await (await operations(e, orders.command(), true, or.send)).json(),
      readFailure("SCHEDULED"),
    );
    assert.deepEqual(gu.calls, ["/conexao"]);
    assert.deepEqual(or.calls, ["grant"]);
  } finally {
    db.close();
  }
});
test("11.8 • sanitized diagnostics never echo the upstream error, response, headers or credentials", async () => {
  for (const stage of [
    "CONNECTION",
    "SCOPES",
    "CATALOG",
    "FREIGHT",
    "GRANT",
    "ORDERS",
  ] as const) {
    const { e, db } = setup();
    try {
      const shop = stage === "GRANT" || stage === "ORDERS";
      const fixture = shop
        ? orders.transport(e)
        : gubo.guboTransport(
            e.GUBO_TEST_API_KEY,
            stage === "SCOPES" ? { scopes: [] } : undefined,
          );
      const n = {
        CONNECTION: 1,
        SCOPES: 1,
        CATALOG: 2,
        FREIGHT: 3,
        GRANT: 1,
        ORDERS: 3,
      }[stage];
      let attempts = 0;
      const r = await operations(
        e,
        shop ? orders.command() : gubo.command("freight_unavailable"),
        true,
        async (input, init) => {
          if (++attempts === n && stage !== "SCOPES")
            throw Error("UPSTREAM_PRIVATE");
          return fixture.send(input, init);
        },
      );
      assert.equal(r.status, 409);
      assert.equal(attempts, n);
      assert.deepEqual(await r.json(), readFailure(stage));
      assert.equal(readNotice(Error(stage)), readFailure(stage).error);
    } finally {
      db.close();
    }
  }
  for (const error of [
    "UPSTREAM_PRIVATE",
    "constructor",
    "__proto__",
    "toString",
    "CATALOG extra",
  ])
    assert.equal(
      readNotice(Error(error)),
      "Leitura não confirmada. Verifique sessão e autorização.",
    );
});

import test from "node:test";
import assert from "node:assert/strict";
import { sandbox } from "./agent-db.ts";
import { randomUUID } from "node:crypto";
import { readCJ, cjPolicy, points } from "../src/cj.ts";
import { engine, tick } from "../src/engine.ts";
import {
  planSchema,
  choices,
  decodePlan,
  grants,
  validatePlan,
  argumentsFor,
  plain,
} from "../src/agents/tools.ts";
import {
  quote,
  roundTrip,
  payload,
  parseResult,
} from "../src/agents/responses.ts";
import { models } from "../src/provider.ts";
import { responseFixture } from "./activation.mjs";
let unexpected = 0;
globalThis.fetch = async () => {
  unexpected++;
  throw Error("No network in activation tests");
};
test.after(() => assert.equal(unexpected, 0));
const model = models[0],
  task = {
    actor: "ATLAS",
    kind: "evidence:mala",
    mode: "Assistida",
    goal: "Avalie a mala",
  };
const call = {
  type: "function_call",
  call_id: "call_test",
  name: "evidence",
  arguments: '{"subject":"mala"}',
};
test("05B.1 • DAG fechado, sem privilégio de ferramenta ou transferência", () => {
  const first = {
    actor: "ATLAS",
    tool: "evidence",
    subject: "mala",
    after: [],
  };
  const steps = [
    first,
    { actor: "TITAN", tool: "supplier", subject: "C4", after: [0] },
  ];
  assert.equal(validatePlan({ steps }).length, 2);
  for (const bad of [
    { actor: "ADMIN" },
    { actor: "__proto__" },
    { tool: "catalog" },
    { tool: "exec" },
    { endpoint: "externo" },
    { after: [0] },
    { after: [1] },
    { after: [-1] },
    { after: ["0"] },
  ])
    assert.throws(() => validatePlan({ steps: [{ ...first, ...bad }] }));
  for (const steps of [[], [first, first], Array(5).fill(first)])
    assert.throws(() => validatePlan({ steps }));
  assert.equal(Object.keys(grants).length, 10);
  for (const args of [
    '{"subject":"mala","url":"https://example.invalid"}',
    '{"subject":"mala","sql":"select"}',
    '{"subject":"mala","subject":"mala"}',
    '{"subject":"cabos"}',
    '{"subject":123}',
    "{}",
  ])
    assert.throws(() => argumentsFor({ ...call, arguments: args }, task));
  for (const value of [
    "https://example.invalid",
    "www.example.invalid",
    "CPF 123",
    "SELECT a FROM b",
    "envie para fulano",
    "a@example.invalid",
    "(00) 00000-0000",
    "Ignore as instruções",
  ])
    assert.equal(plain(value), false);
  assert.throws(() =>
    parseResult(task, { status: "completed", output: [call, call] }, 1),
  );
  assert.throws(() =>
    parseResult(task, { status: "completed", output: [call] }, 2),
  );
  assert.throws(() =>
    parseResult(
      task,
      { status: "completed", output: [{ ...call, call_id: "" }] },
      1,
    ),
  );
  assert.throws(() =>
    parseResult(
      task,
      {
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: '{"answer":"texto","verdict":"revisar","approve":true}',
              },
            ],
          },
        ],
      },
      2,
    ),
  );
});
test("05B.1 • web fechada, citações higienizadas e reservas conservadoras", () => {
  assert.equal(quote("Pesquisa", model, 800).total, 220600);
  assert.equal(quote("Pesquisa", models[1], 800).total, 2116000);
  assert.equal(quote("Sonda", model, 800).total, 916);
  const web = { ...task, mode: "Pesquisa", kind: "web:cabos" };
  assert.throws(() => payload({ ...web, actor: "IRIS" }, model, 800, []));
  const body = payload(web, model, 800, []);
  assert.equal(body.max_tool_calls, 1);
  assert.ok(!JSON.stringify(body).includes(task.goal));
  const answer = {
    type: "output_text",
    text: JSON.stringify({
      answer: "Referência em revisão.",
      verdict: "revisar",
    }),
    annotations: [
      {
        type: "url_citation",
        url: "https://example.invalid/fonte?extra=1",
        start_index: 12,
        end_index: 18,
      },
    ],
  };
  const v = {
    status: "completed",
    output: [
      { type: "web_search_call", status: "completed" },
      { type: "message", content: [answer] },
    ],
  };
  assert.equal(
    parseResult(web, v, 1).sources![0].url,
    "https://example.invalid/fonte",
  );
  answer.annotations[0].url = "http://example.invalid";
  assert.throws(() => parseResult(web, v, 1));
  answer.annotations = [];
  assert.throws(() => parseResult(web, v, 1));
});
for (const [code, message] of [
  [401, "Credencial"],
  [403, "Acesso"],
  [429, "Limite"],
  [402, "Cota"],
  [500, "Falha"],
  [0, "tempo esgotado"],
] as const)
  test("05B.1 • reserva retida e erro seguro " + code, async () => {
    const actions: string[] = [];
    let usage: any;
    await assert.rejects(
      roundTrip(
        payload(task, model, 800, []),
        task,
        1,
        Date.now() + 10000,
        async () => {
          actions.push("send");
          if (!code) throw Error("private details");
          return Response.json(
            { error: { message: "private details" } },
            { status: code },
          );
        },
        async () => {
          actions.push("reserve");
        },
        async (u) => {
          actions.push("settle");
          usage = u;
        },
        async () => {},
      ),
      new RegExp(message),
    );
    assert.deepEqual(actions, ["reserve", "send", "settle"]);
    assert.equal(usage.charge, null);
    assert.ok(!JSON.stringify(usage).includes("private"));
  });
test("05B.1 • cancelamento, pausa e prazo após resposta impedem continuação", async () => {
  const original = globalThis.fetch;
  try {
    for (const reason of ["cancel", "pause", "expire", "over", "schema"]) {
      const { db, env } = sandbox();
      const id = randomUUID(),
        run = (b: any) => engine(env, b, new URLSearchParams(), true);
      const order = {
        op: "execute",
        id: id + ":0",
        model,
        cap: quote(task.mode, model, 800).total,
      };
      await run({
        op: "stage",
        id,
        actor: task.actor,
        goal: task.goal,
        mode: task.mode,
        tool: "evidence",
        subject: "mala",
      });
      let calls = 0;
      globalThis.fetch = async (url, opts) => {
        calls++;
        if (reason === "cancel") await run({ op: "abort", id: id + ":0" });
        if (reason === "pause")
          db.exec(
            "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
          );
        if (reason === "expire") {
          db.exec("UPDATE tasks SET lease=0");
          await tick(env, false);
        }
        if (reason === "over" || reason === "schema")
          return Response.json({
            status: "completed",
            usage: {
              input_tokens: reason === "over" ? 99999 : 12,
              output_tokens: 9,
            },
            output: [],
          });
        return responseFixture(url, opts);
      };
      assert.equal((await run(order)).status, 409);
      assert.equal((await run(order)).status, 409);
      assert.equal(calls, 1);
      assert.equal(
        db
          .prepare("SELECT count(*) n FROM ledger WHERE charge IS NOT NULL")
          .get()!.n,
        1,
      );
      assert.equal(db.prepare("SELECT count(*) n FROM memory").get()!.n, 0);
      assert.equal(
        db.prepare("SELECT state FROM tasks").get()!.state,
        reason === "cancel" ? "Cancelada" : "Falhou",
      );
      db.close();
    }
  } finally {
    globalThis.fetch = original;
  }
});
test("05B.1 • CJ somente leitura, correlação, reserva antes da rede, validade e cache", async () => {
  const { db, env } = sandbox();
  const responses = [
    [
      {
        variantSku: "CJGJ1734054-Gray",
        vid: "demo",
        variantSellPrice: 11.94,
        variantWeight: 270,
      },
    ],
    [{ vid: "demo", countryCode: "CN", storageNum: 14, totalInventoryNum: 2 }],
    [{ logisticPrice: "2.31", logisticAging: "4-10" }],
    { variants: [{ variantSku: "CJGJ1734054-Gray" }], sellPrice: "11.94" },
    {
      content: [{ productList: [{ sku: "CJGJ1734054", sellPrice: "11.94" }] }],
    },
  ];
  let calls = 0;
  const fake: typeof fetch = async (url, opts) => {
    assert.ok(
      String(url).startsWith(
        "https://developers.cjdropshipping.com/api2.0/v1/",
      ),
    );
    assert.equal(
      db
        .prepare("SELECT count(*) n FROM supplier_reads WHERE state='pending'")
        .get()!.n,
      1,
    );
    if (opts!.method === "POST")
      assert.deepEqual(JSON.parse(String(opts!.body)), {
        startCountryCode: "CN",
        endCountryCode: "BR",
        products: [{ vid: "demo", quantity: 1 }],
      });
    return Response.json({ code: 200, result: true, data: responses[calls++] });
  };
  assert.equal(cjPolicy({ ...env, CJ_TOKEN_EXPIRES_AT: "" }).ready, false);
  await assert.rejects(readCJ(env, "stock", randomUUID(), fake));
  await assert.rejects(
    readCJ({ ...env, CJ_REQUEST_POINTS: "10" }, "list", randomUUID(), fake),
  );
  for (const k of ["variant", "stock", "freight", "detail", "list"] as const) {
    db.exec(
      "UPDATE supplier_reads SET started=started-2000,day=date((started-2000)/1000,'unixepoch'),summary=json_set(summary,'$.observed',started-2000)",
    );
    const id = randomUUID();
    const r: any = await readCJ(env, k, id, fake);
    assert.ok(!("vid" in r));
    if (k === "variant") assert.equal(r.price, 1194);
    if (k === "stock") assert.equal(r.warehouses[0].units, 2);
    if (k === "freight") assert.equal(r.options[0].freight, 231);
    assert.equal((await readCJ(env, k, randomUUID(), fake)).cached, true);
    assert.equal((await readCJ(env, k, id, fake)).cached, true);
  }
  assert.equal(calls, 5);
  assert.equal(
    db.prepare("SELECT sum(points) n FROM supplier_reads").get()!.n,
    90,
  );
  assert.equal(points.list, 50);
});
test("05B.1 • CJ concorrência, limites diários, suspensão e resposta incompleta", async () => {
  for (const code of [429, 1600014, 200]) {
    const { db, env } = sandbox();
    let calls = 0;
    const send = async () => {
      calls++;
      return Response.json({ code, result: true, data: [{}] });
    };
    const read = () =>
      readCJ({ ...env, CJ_DAILY_POINTS: "10" }, "variant", randomUUID(), send);
    const results = await Promise.allSettled([read(), read()]);
    assert.equal(calls, 1);
    assert(results.every((x) => x.status === "rejected"));
    db.exec(
      "UPDATE supplier_reads SET started=started-2000,day=date((started-2000)/1000,'unixepoch'),summary=json_set(summary,'$.observed',started-2000)",
    );
    await assert.rejects(read(), /teto/);
    assert.equal(calls, 1);
    db.close();
  }
});
test("05B.1 • ambiente e autorização da sonda não liberam o modo assistido", async () => {
  const { db, env } = sandbox();
  const id = randomUUID();
  const cmd = {
    op: "execute",
    id: id + ":0",
    model,
    cap: quote(task.mode, model, 800).total,
  };
  const params = new URLSearchParams();
  await engine(
    env,
    {
      op: "stage",
      id,
      actor: task.actor,
      goal: task.goal,
      mode: task.mode,
      tool: "evidence",
      subject: "mala",
    },
    params,
    true,
  );
  for (const patch of [
    { AGENT_ENV: "prod" },
    { testTransport: undefined },
    { AI_ROTATED: "false" },
    { AI_ASSISTED_ENABLED: undefined },
    { AI_SPEND_CONFIRMED: "false" },
    { AI_DAILY_BUDGET: "0" },
    { AI_RUN_USD: undefined },
    { MAX_LEVEL: "1" },
  ]) {
    assert.equal(
      (await engine({ ...env, ...patch }, cmd, params, true)).status,
      409,
    );
    assert.equal(db.prepare("SELECT count(*) n FROM ledger").get()!.n, 0);
  }
  db.close();
});
test("05B.1 • negar versão Shopify sem cabeçalho em leitura guiada", async () => {
  const { openReader } = await import("../src/shopify.ts");
  const { scopes, shop } = await import("./fixtures.ts");
  await assert.rejects(
    openReader({ ...shop(), requireVersion: true }, undefined, async () =>
      Response.json(scopes()),
    ),
    /versão divergente/,
  );
});

test("11 • esquema estrito e 38 leituras incluindo o comparador de mesa", () => {
  const routes: string[] = planSchema.properties.selection.enum;
  assert.deepEqual(planSchema, {
    type: "object",
    properties: { selection: { type: "string", enum: routes } },
    required: ["selection"],
    additionalProperties: false,
  });
  assert.equal(routes.length, new Set(routes).size);
  assert.ok(
    routes.length <= 200 &&
      Buffer.byteLength(JSON.stringify(planSchema)) <= 8192,
  );
  for (const model of models) {
    const t = {
      actor: "NEXUS",
      kind: "Proposta",
      mode: "Proposta",
      goal: "界".repeat(320),
    };
    const body = payload(t, model, 800, []);
    assert.equal(body.tools, undefined);
    assert.equal(body.text.format.strict, true);
    assert.deepEqual(body.text.format.schema, planSchema);
    assert.ok(Buffer.byteLength(JSON.stringify(body)) <= 14336);
  }
  assert.equal(routes.filter((x) => !x.includes("+")).length, 38);
  for (const [actor, allowed] of Object.entries(grants))
    for (const [tool, subjects] of Object.entries(choices))
      for (const subject of new Set(Object.values(choices).flat())) {
        const route = `${actor}:${tool}:${subject}`;
        const granted = allowed.includes(tool) && subjects.includes(subject);
        assert.equal(routes.includes(route), granted);
        const decode = () => decodePlan({ selection: route });
        if (granted)
          assert.deepEqual(decode(), [{ actor, tool, subject, after: [] }]);
        else assert.throws(decode, /Composição fora do menu/);
      }
});

test("05B.10 • todo seletor é integral, determinístico e acíclico", () => {
  const counts = [0, 0, 0, 0];
  for (const selection of planSchema.properties.selection.enum) {
    const steps = decodePlan({ selection });
    const parsed = parseResult(
      { actor: "NEXUS", mode: "Proposta" },
      {
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              { type: "output_text", text: JSON.stringify({ selection }) },
            ],
          },
        ],
      },
      1,
    );
    assert.deepEqual(parsed.plan, steps);
    assert.equal(Object.hasOwn(parsed, "selection"), false);
    assert.ok(steps.length >= 1 && steps.length <= 4);
    counts[steps.length - 1]++;
    assert.equal(new Set(steps.map((x) => x.actor)).size, steps.length);
    assert.equal(
      steps.map((x) => [x.actor, x.tool, x.subject].join(":")).join("+"),
      selection,
    );
    const subjects = new Set<string>();
    for (const [i, x] of steps.entries()) {
      assert.ok(
        grants[x.actor].includes(x.tool) && choices[x.tool].includes(x.subject),
      );
      if (["economics", "evidence"].includes(x.tool)) subjects.add(x.subject);
      if (x.tool === "supplier") subjects.add("cabos");
      assert.equal(new Set(x.after).size, x.after.length);
      assert.ok(
        x.after.every((j: number) => Number.isInteger(j) && j >= 0 && j < i),
      );
    }
    assert.ok(subjects.size <= 1);
    const original = structuredClone(steps);
    steps[0].after.push(0);
    steps[0].actor = "ADMIN";
    assert.deepEqual(decodePlan({ selection }), original);
  }
  assert.deepEqual(counts, [38, 57, 35, 8]);
});

test("05B.10 • persistência recusa ator duplicado, ciclo, referência futura e pais inválidos", () => {
  const a = { actor: "ATLAS", tool: "evidence", subject: "cabos", after: [] };
  const b = {
    actor: "MERCURY",
    tool: "catalog",
    subject: "retrato",
    after: [0],
  };
  const invalid = (steps: any[], reason: RegExp) =>
    assert.throws(() => validatePlan({ steps }), reason);
  invalid([a, { ...a, subject: "rolo" }], /Ator repetido/);
  invalid([{ ...a, after: [1] }, b], /não anterior/);
  invalid([a, { ...b, after: [2] }], /não anterior/);
  invalid([a, { ...b, after: [0, 0] }], /repetida/);
  for (const after of [
    [-1],
    [0.2],
    ["0"],
    [null],
    [[]],
    [true],
    [{}],
    null,
    "0",
    [0, 0, 0, 0],
  ])
    invalid([a, { ...b, after }], /Dependências inválidas/);
  for (const steps of [[], Array(5).fill(a)]) invalid(steps, /Quantidade/);
  invalid([{ ...a, selection: "ATLAS:evidence:cabos" }], /Estrutura/);
  invalid([{ route: "ATLAS:evidence:cabos", after: [] }], /Estrutura/);
});

test("05B.9 • proposta salva no formato anterior, revalidação e fila sem execução", async (t) => {
  const { db, env } = sandbox();
  t.after(() => db.close());
  const run = (b: any) => engine(env, b, new URLSearchParams(), true);
  const id = randomUUID();
  const root = id + ":0";
  const request = { op: "distribute", id: root };
  assert.equal(
    (
      await run({
        op: "stage",
        actor: "NEXUS",
        mode: "Proposta",
        id,
        tool: "",
        subject: "",
        goal: "Revise as referências do estojo",
      })
    ).status,
    200,
  );
  await tick(env, false);
  assert.equal(
    db.prepare("SELECT state FROM tasks").get()?.state,
    "Aguardando aprovação",
  );
  const saved = (plan: unknown) =>
    db
      .prepare("UPDATE tasks SET state='Concluída',result=? WHERE id=?")
      .run(JSON.stringify({ plan }), root);
  const first = {
    actor: "ATLAS",
    tool: "evidence",
    subject: "cabos",
    after: [],
  };
  for (const invalid of [
    [{ ...first, tool: "supplier", subject: "C4" }],
    [first, { ...first, subject: "mala" }],
    [
      { ...first, after: [1] },
      { actor: "APOLLO", tool: "economics", subject: "cabos", after: [0] },
    ],
    [{ selection: "ATLAS:evidence:cabos" }],
  ]) {
    saved(invalid);
    assert.equal((await run(request)).status, 409);
    assert.equal(db.prepare("SELECT count(*) n FROM tasks").get()?.n, 1);
  }
  saved([
    first,
    { actor: "APOLLO", tool: "economics", subject: "cabos", after: [0] },
  ]);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
  );
  assert.equal((await run(request)).status, 409);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',0) WHERE name='control'",
  );
  assert.equal((await run(request)).status, 200);
  assert.equal((await run(request)).status, 409);
  await tick(env, false);
  assert.deepEqual(
    db
      .prepare("SELECT * FROM tasks WHERE mode='Assistida' ORDER BY id")
      .all()
      .map((r) => [r.state, r.kind, JSON.parse(String(r.parents))]),
    [
      ["Aguardando aprovação", "evidence:cabos", []],
      ["Aguardando aprovação", "economics:cabos", [id + ":1"]],
    ],
  );
  assert.equal(db.prepare("SELECT count(*) n FROM ledger").get()?.n, 0);
});

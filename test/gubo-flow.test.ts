import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { key } from "./gubo-fixture.ts";
import { command, labFlow, flowFlags } from "./gubo-flow-fixture.ts";
import { operations } from "../src/operations/api.ts";
import { handle } from "../src/agents/tools.ts";
let external = 0;
globalThis.fetch = async () => {
  external++;
  throw Error("no external requests");
};
test.after(() => assert.equal(external, 0));
function fixture(t: import("node:test").TestContext) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  let now = Date.parse("2026-12-29T11:00:00Z");
  t.mock.method(Date, "now", () => now);
  const e = {
    ...env,
    ...flowFlags,
    GUBO_TEST_API_KEY: key(),
    GUBO_FLOW_TEST_KEY: key(),
    GUBO_FLOW_SHARE_ENABLED: "false",
  };
  const f = labFlow(e.GUBO_FLOW_TEST_KEY);
  const check = (text: string) => {
    for (const token of [
      e.GUBO_TEST_API_KEY,
      e.GUBO_FLOW_TEST_KEY,
      "CANARY",
      "ped_",
      "TESTE123456789",
      "12345678909",
      "00000-400",
      "DROPAI-ECO-ESS01-CRU-U",
      "https://",
      "00000400",
    ])
      assert.ok(!text.includes(token));
  };
  const run = async (b: any, auth = true, patch = {}) => {
    const res = await operations({ ...e, ...patch }, b, auth, f.send);
    const text = await res.text();
    check(text);
    return { status: res.status, ...JSON.parse(text) };
  };
  const read = async () => (await run(null)).flow;
  const tick = (ms = 61000) => (now += ms);
  const next = async (
    step: string,
    region: string | null = null,
    cents: number | null = null,
  ) => {
    tick();
    return run(command(step, (await read()).revision, region, cents));
  };
  const update = (path: string, fn: (v: any) => void) => {
    f.lab.mutate = async (p, r) => {
      if (!p.startsWith(path)) return r;
      const data = await r.json();
      fn(data);
      return Response.json(data, { status: r.status, headers: r.headers });
    };
  };
  return { e, db, run, read, tick, next, update, ...f };
}
// A random UUID can contain a CEP-shaped substring. Exclude only the
// known top-level reservation nonce when the complete value is a v4 UUID.
function containsDestination(row: { name: string; value: string }) {
  const value = JSON.parse(row.value);
  if (
    row.name === "qa/gubo/flow-v1" &&
    typeof value?.nonce === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      value.nonce,
    )
  )
    delete value.nonce;
  return /\d{5}-\d{3}|PRIVATE|CANARY|CRU-U/.test(
    JSON.stringify([row.name, value]),
  );
}
test("1.1 • privacidade distingue nonce UUID de CEP sem ignorar outros campos", () => {
  const check = (v: object) =>
    containsDestination({ name: "qa/gubo/flow-v1", value: JSON.stringify(v) });
  const nonce = "aaa12345-6789-4000-8000-aaaaaaaaaaaa";
  assert.equal(check({ nonce }), false);
  assert.equal(check({ nonce: "12345-678" }), true);
  assert.equal(check({ nonce, nested: { dest: "12345-678" } }), true);
  assert.equal(check({ nonce, other: nonce }), true);
  assert.equal(check({ nonce, other: "CANARY" }), true);
});
test("1.1 • cinco regiões somente para cotação, referência separada e sem dados persistidos de destino", async (t) => {
  const { next, read, postcodes, db, calls } = fixture(t);
  const p = await next("preview");
  assert.equal(p.flow.price, 3347);
  for (const code of ["N", "NE", "CO", "SE", "S"]) {
    const r = await next("quote", code);
    assert.equal(r.status, 200);
    assert.equal(r.flow.quotes[code].cents, 1533);
    assert.equal(r.flow.quotes[code].days, 10);
  }
  assert.deepEqual(postcodes, [
    "69080-900",
    "50670-901",
    "70067-900",
    "01310-100",
    "80060-000",
  ]);
  assert.equal((await next("quote", "N")).status, 429);
  assert.equal((await read()).commercialEvidence, false);
  assert.equal(calls.length, 17);
  const records = db
    .prepare("SELECT * FROM records WHERE name LIKE 'qa/gubo/%'")
    .all();
  assert.ok(records.length > 0);
  for (const row of records)
    assert.equal(
      containsDestination(row as { name: string; value: string }),
      false,
    );
});
test("1.1 • uma criação manual, 202 não liquida, leitura explícita confirma e rastreio é sanitizado", async (t) => {
  const { next, read, calls, keys, lab, db } = fixture(t);
  assert.equal((await next("create", null, 3347)).status, 409);
  await next("preview");
  assert.equal((await next("create", null, 3348)).status, 409);
  const r = await next("create", null, 3347);
  assert.equal(r.status, 200);
  assert.equal(r.flow.order.total, 6337);
  assert.equal((await next("create", null, 3347)).status, 409);
  assert.equal((await next("pay", null, 6336)).status, 409);
  const pay = await next("pay", null, 6337);
  assert.equal(pay.status, 409);
  assert.equal(pay.stage, "PENDING_202");
  assert.equal((await read()).order.state, "aguardando_pagamento");
  assert.equal((await next("pay", null, 6337)).status, 409);
  assert.equal((await next("poll")).flow.order.state, "confirmado");
  lab.state = "enviado";
  lab.version++;
  assert.equal((await next("poll")).flow.order.tracking, true);
  lab.state = "recebido";
  lab.version--;
  assert.equal((await next("poll")).status, 409);
  assert.equal((await read()).order.state, "enviado");
  assert.equal(new Set(keys).size, 2);
  assert.equal(calls.filter((x) => x.endsWith("/pagar")).length, 1);
  assert.equal(calls.filter((x) => x.endsWith("/por-variante")).length, 1);
  const raw = String(
    db.prepare("SELECT value FROM records WHERE name='qa/gubo/flow-v1'").get()!
      .value,
  );
  assert.doesNotMatch(
    raw,
    /PRIVATE|CANARY|TESTE123|12345678909|00000-400|gubo_test_|DROPAI-ECO/,
  );
  assert.ok(keys.every((k) => raw.includes(k)));
  for (const tbl of ["tasks", "ledger", "supplier_reads", "memory", "events"])
    assert.equal(db.prepare("SELECT count(*) n FROM " + tbl).get()!.n, 0);
});
test("1.1 • chave isolada, teste exclusivo do titular, sem injeção ou privilégio implícito", async (t) => {
  const { run, e, calls, db } = fixture(t);
  const b = command("preview", 0);
  for (const patch of [
    { AGENT_ENV: "prod" },
    { QA_ACCESS_AUTH_ENABLED: "false" },
    { GUBO_FLOW_ENABLED: "false" },
    { GUBO_FLOW_SCOPE_CONFIRMED: "false" },
    { GUBO_FLOW_TEST_KEY: e.GUBO_TEST_API_KEY },
    { GUBO_FLOW_TEST_KEY: "gubo_live_" + randomUUID() },
    { GUBO_FLOW_TEST_KEY: undefined },
  ])
    assert.notEqual((await run(b, true, patch)).status, 200);
  assert.equal((await run(b, false)).status, 403);
  for (const field of [
    { cep: "01310-100" },
    { region: "SP" },
    { step: "advance" },
    { step: "pay" },
    { url: "https://example.invalid" },
    { recipient: "fake" },
    { sku: "other" },
    { confirmation: "true" },
    { cents: 1 },
  ])
    assert.notEqual((await run({ ...b, ...field })).status, 200);
  for (const flag of ["paused", "scheduled"]) {
    db.prepare(
      "UPDATE records SET value=json_set(value,?,json('true')) WHERE name='control'",
    ).run("$." + flag);
    assert.notEqual((await run(b)).status, 200);
    db.prepare(
      "UPDATE records SET value=json_set(value,?,json('false')) WHERE name='control'",
    ).run("$." + flag);
  }
  assert.equal(calls.length, 0);
  assert.equal((await run(b)).status, 200);
  assert.equal(
    (
      await run(command("create", 1, null, 3347), true, {
        GUBO_FLOW_CREATE_ENABLED: "false",
      })
    ).stage,
    "CONFIG",
  );
  assert.equal(
    (
      await run(command("create", 1, null, 3347), true, {
        GUBO_FLOW_WEBHOOKS_OFF_CONFIRMED: "false",
      })
    ).stage,
    "CONFIG",
  );
  assert.equal(calls.length, 2);
});
test("1.1 • replay, concorrência e validade da prévia", async (t) => {
  const { run, calls, tick, read } = fixture(t);
  const b = command("preview", 0);
  const race = await Promise.all([run(b), run({ ...b, id: randomUUID() })]);
  assert.equal(race.filter((x) => x.status === 200).length, 1);
  assert.equal(calls.length, 2);
  tick();
  assert.notEqual((await run(b)).status, 200);
  const rev = (await read()).revision;
  assert.equal((await run(command("quote", rev, "01310-100"))).status, 409);
  tick(900000);
  assert.equal((await run(command("create", rev, null, 3347))).status, 409);
  assert.equal(calls.length, 2);
});
test("1.1 • recusa modo real, excesso de escopo, pagamento automático, redirecionamento e 202", async (t) => {
  for (const [i, change] of [
    (v: any) => (v.modo = "producao"),
    (v: any) => (v.pagamento = "automatico"),
    (v: any) => v.chave.escopos.push("carteira:ler"),
    (v: any) => (v.chave.escopos = []),
    (v: any) => (v.chave.expira_em = "2020-01-01T00:00:00Z"),
  ].entries())
    await t.test(String(i), async (t) => {
      const { next, update, calls } = fixture(t);
      update("/conexao", change);
      assert.equal((await next("preview")).status, 409);
      assert.equal(calls.length, 1);
    });
  for (const status of [202, 302, 401, 429, 500])
    await t.test(String(status), async (t) => {
      const { next, calls, lab } = fixture(t);
      lab.mutate = async () =>
        Response.json(
          { erro: { mensagem: "CANARY" } },
          {
            status,
            headers: {
              "Gubo-Modo": "teste",
              Location: "https://example.invalid",
            },
          },
        );
      assert.equal((await next("preview")).status, 409);
      assert.equal(calls.length, 1);
    });
});
test("1.1 • falha ambígua mantém trava mesmo após reinício, consulta reconcilia sem novo POST", async (t) => {
  const { lab, next, read, tick, calls } = fixture(t);
  await next("preview");
  lab.mutate = async (p, r) => {
    if (p.endsWith("por-variante")) throw Error("CANARY");
    return r;
  };
  assert.equal((await next("create", null, 3347)).status, 409);
  tick(86400000);
  assert.ok((await read()).creationAttempted);
  assert.equal((await next("create", null, 3347)).status, 409);
  assert.equal((await next("poll")).flow.order.state, "aguardando_pagamento");
  assert.equal(calls.filter((x) => x.endsWith("por-variante")).length, 1);
});
test("1.1 • pausa entre chamadas interrompe e campos de frete incompatíveis não viram cotação", async (t) => {
  const { db, lab, next, update, read, calls } = fixture(t);
  lab.mutate = async (_, r) => {
    db.exec(
      "UPDATE records SET value=json_set(value,'$.paused',json('true')) WHERE name='control'",
    );
    return r;
  };
  assert.equal((await next("preview")).stage, "PAUSED");
  assert.equal(calls.length, 1);
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('false')) WHERE name='control'",
  );
  update("/fretes", (v) => (v.simulada = true));
  await next("preview");
  assert.equal((await next("quote", "S")).status, 409);
  update("/fretes", (v) => (v.itens[0].produto = "other"));
  assert.equal((await next("quote", "NE")).status, 409);
  update("/fretes", (v) => (v.escolha.preco_centavos = 0));
  assert.equal((await next("quote", "CO")).status, 409);
  assert.deepEqual((await read()).quotes, {});
});
test("1.1 • ordem sem correlação, divergência de valor, rastreio ou modo impedem progresso", async (t) => {
  const { next, update, calls, read } = fixture(t);
  await next("preview");
  await next("create", null, 3347);
  for (const fn of [
    (v: any) => (v.modo = "producao"),
    (v: any) => (v.metadados.ensaio = "outro"),
    (v: any) => (v.destinatario.endereco.cep = "01310100"),
    (v: any) => v.valores.total_centavos++,
    (v: any) => (v.situacao = "outro"),
    (v: any) => (v.itens[0].cor.codigo = "PT"),
  ]) {
    update("/pedidos/", fn);
    assert.equal((await next("pay", null, 6337)).status, 409);
  }
  assert.equal((await read()).paymentAttempt, false);
  assert.equal(calls.filter((x) => x.endsWith("pagar")).length, 0);
});
test("1.1 • agentes recebem somente sinal técnico autorizado, sem nova permissão, frete ou venda", async (t) => {
  const { e, next, tick, calls } = fixture(t);
  await next("preview");
  const job = {
    mode: "Assistida",
    run: randomUUID(),
    actor: "TITAN",
    goal: "Avalie a disponibilidade Gubo",
    kind: "supplier:C4",
    input_policy: "live-v1",
  };
  const call = {
    type: "function_call",
    name: "supplier",
    call_id: "fixture",
    arguments: '{"subject":"C4"}',
  };
  const signal = async () => ((await handle(e, job, call)) as any).sandboxCheck;
  assert.equal(await signal(), undefined);
  e.GUBO_FLOW_SHARE_ENABLED = "true";
  const s = await signal();
  assert.equal(s.check, "preview");
  assert.equal(s.commercialEvidence, false);
  assert.doesNotMatch(
    JSON.stringify(s),
    /3347|DROPAI-ECO|gubo_test_|ped_|01310/,
  );
  await assert.rejects(handle(e, job, { ...call, name: "guboFlow" }));
  tick(900001);
  assert.equal(await signal(), undefined);
  assert.equal(calls.length, 2);
});

test("1.1 • conexão sem prova, chave fora de escopo e mudança de vínculo não chegam à escrita", async (t) => {
  const { lab, next, update, calls } = fixture(t);
  lab.mutate = async (_, r) => {
    r.headers.set("Gubo-Modo", "producao");
    return r;
  };
  assert.equal((await next("preview")).status, 409);
  update("/conexao", (v) => (v.chave.escopos = ["catalogo:ler"]));
  assert.equal((await next("preview")).status, 200);
  assert.equal((await next("create", null, 3347)).stage, "SCOPE");
  update("/catalogo", (v) => (v.dados[0].sku = "OTHER"));
  assert.equal((await next("create", null, 3347)).stage, "CATALOG");
  assert.ok(calls.every((x) => !x.includes("pedidos")));
});
test("1.1 • recebido só libera leitura, pagamento fictício requer gate próprio e rastreio inválido é recusado", async (t) => {
  const { lab, next, update, read, run, tick } = fixture(t);
  await next("preview");
  update("/pedidos/por-variante", (v) =>
    Object.assign(v, {
      situacao: "recebido",
      versao: 1,
      frete: null,
      valores: null,
    }),
  );
  const first = await next("create", null, 3347);
  assert.equal(first.flow.order.total, null);
  assert.equal((await next("pay", null, 6337)).status, 409);
  const poll = await next("poll");
  assert.equal(poll.flow.order.state, "aguardando_pagamento");
  tick();
  assert.equal(
    (
      await run(command("pay", poll.flow.revision, null, 6337), true, {
        GUBO_FLOW_PAY_ENABLED: "false",
      })
    ).stage,
    "CONFIG",
  );
  assert.equal((await next("pay", null, 6337)).stage, "PENDING_202");
  lab.state = "enviado";
  lab.version++;
  update("/pedidos", (v) => (v.envio.rastreio = "OUTRO123"));
  assert.equal((await next("poll")).stage, "ORDER");
  assert.equal((await read()).order.tracking, false);
});
test("1.1 • repetição informada pelo provedor, perda de confirmação e erro conservam travas", async (t) => {
  const { lab, next, read, calls } = fixture(t);
  await next("preview");
  lab.mutate = async (path, r) => {
    if (path.endsWith("por-variante"))
      r.headers.set("Gubo-Idempotencia", "repetida");
    if (path.endsWith("/pagar")) throw Error("PRIVATE_CANARY");
    return r;
  };
  assert.equal((await next("create", null, 3347)).status, 409);
  assert.equal((await read()).order, null);
  assert.equal((await next("poll")).status, 200);
  assert.equal((await next("pay", null, 6337)).status, 409);
  assert.equal((await next("pay", null, 6337)).status, 409);
  assert.equal(calls.filter((x) => x.endsWith("/pagar")).length, 1);
});

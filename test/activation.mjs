import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { grants, choices } from "../src/agents/tools.ts";
import { quote } from "../src/agents/responses.ts";
import { models } from "../src/provider.ts";

// Test bundle only. No actual transports, even when a synthetic cap is set.
export function responseFixture(url, opts) {
  const body = JSON.parse(opts.body);
  if (
    !url.endsWith("/v1/responses") ||
    body.service_tier !== "default" ||
    body.prompt_cache_options?.mode !== "explicit" ||
    body.store !== false ||
    !body.text?.format?.strict ||
    body.reasoning.effort !== "none"
  )
    throw Error("contract");
  const ok = (output) =>
    Response.json({
      status: "completed",
      // This function is serialized as a self-contained Worker fixture.
      model: body.model,
      service_tier: "default",
      usage: {
        input_tokens: 150,
        output_tokens: 45,
        total_tokens: 195,
        input_tokens_details: {
          cached_tokens: 0,
          cache_write_tokens: 0,
          cache_write_tokens_details: { ttl_30m_tokens: 0, ttl_12h_tokens: 0 },
        },
      },
      output,
    });
  const answer = (x) =>
    ok([
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(x) }],
      },
    ]);
  if (body.text.format.name === "plano") {
    const schema = body.text.format.schema;
    if (
      body.tools ||
      schema.additionalProperties !== false ||
      schema.required.join(",") !== "selection" ||
      schema.properties.selection.enum.length !== 138
    )
      throw Error("plan schema");
    const { objective } = JSON.parse(body.input[0].content);
    if (objective === "Teste de rota inválida")
      return answer({ selection: "ATLAS:supplier:C4" });
    if (objective.includes("estojo de cabos"))
      return answer({
        selection:
          "ATLAS:evidence:cabos+TITAN:supplier:C4+MERCURY:catalog:retrato+APOLLO:economics:cabos",
      });
    if (objective.includes("rolo tira-pelos"))
      return answer({
        selection:
          "ORION:evidence:rolo+PIXEL:evidence:rolo+VISION:evidence:rolo",
      });
    if (objective.includes("mala"))
      return answer({ selection: "ATLAS:evidence:mala+APOLLO:economics:mala" });
    throw Error("Unknown synthetic objective");
  }
  if (body.tools?.[0]?.type === "function") {
    const tool = body.tools[0];
    if (
      !tool.strict ||
      tool.parameters.additionalProperties ||
      body.parallel_tool_calls !== false ||
      body.tools.length !== 1
    )
      throw Error("tools");
    return ok([
      {
        type: "function_call",
        name: tool.name,
        call_id: "call_demo",
        arguments: JSON.stringify({
          subject: tool.parameters.properties.subject.enum[0],
        }),
      },
    ]);
  }
  if (body.input.length > 1) {
    const [user, first, last] = body.input;
    if (
      first.type !== "function_call" ||
      first.call_id !== last.call_id ||
      last.type !== "function_call_output" ||
      JSON.parse(last.output).tool !== first.name ||
      /myshopify|description|sku|https:|P1/.test(last.output)
    )
      throw Error("correlation");
  }
  return answer({
    answer: "Evidência sintética para revisão humana.",
    verdict: "revisar",
  });
}
export async function activationHTTP(t, DB, post, a, v, local, host) {
  const read = async () =>
    (
      await local(host + "/api/engine", {
        headers: { cookie: a, "x-fixture-cert": "valid" },
      })
    ).json();
  const send = (b, cookie = a, cert = "valid") =>
    post("engine", b, cookie, cert);
  const model = models[0];
  function stage(
    actor = "NEXUS",
    mode = "Assistida",
    tool = grants[actor][0],
    subject = choices[tool][0],
  ) {
    return {
      op: "stage",
      actor,
      mode,
      tool: mode === "Assistida" ? tool : "",
      subject: mode === "Assistida" ? subject : "",
      id: randomUUID(),
      goal: mode === "Sonda" ? "" : "Revise as evidências de fornecedores",
    };
  }
  const exec = (id, mode = "Assistida") => ({
    op: "execute",
    id,
    model,
    cap: quote(mode, model, 800).total,
  });
  const sql = (query, ...a) => DB.prepare(query).bind(...a);
  const task = (id) => sql("SELECT * FROM tasks WHERE id=?", id).first();
  const count = () => DB.prepare("SELECT count(*) n FROM ledger").first("n");
  const seed = stage();
  await t.test("05B.1 • titular, replay, zero e dados recusados", async () => {
    assert.equal((await send(seed, v)).status, 403);
    for (const cert of ["", "wrong", "revoked"])
      assert.equal((await send(seed, a, cert)).status, 403);
    for (const patch of [
      { owner: true },
      { actor: "system" },
      { tool: "web" },
      { subject: "https://example.invalid" },
      { goal: "SELECT * FROM users" },
      { goal: "cliente@example.invalid" },
    ])
      assert.equal((await send({ ...seed, ...patch })).status, 409);
    for (let i = 0; i < 2; i++) assert.equal((await send(seed)).status, 200);
    assert.equal((await send({ ...seed, goal: "Outro assunto" })).status, 409);
    const id = seed.id + ":0";
    assert.equal((await send({ op: "approve", id })).status, 409);
    assert.equal((await send(exec(id))).status, 409);
    assert.equal(await count(), 0);
    assert.equal((await task(id)).state, "Aguardando aprovação");
    const status = await read();
    assert.equal(status.connectivity.ai.ready, false);
    assert.equal(status.connectivity.authorized, true);
  });
  for (const statement of [
    "UPDATE records SET value=json_set(value,'$.level',2,'$.paused',0) WHERE name='control'",
    "UPDATE operators SET enabled=1,cap=500000,model=''",
    "UPDATE engine_config SET daily=500000,monthly=500000,calls=100",
  ])
    await DB.prepare(statement).run();
  // Activation flags are only present in this test worker's synthetic transport.
  const call = (b) => post("engine", b, a, "enabled");
  await t.test(
    "05B.1 • pausa e retomada não reabrem uma etapa em andamento",
    async () => {
      const b = stage(),
        id = b.id + ":0";
      assert.equal((await call(b)).status, 200);
      await sql(
        "UPDATE tasks SET state='Em execução',owner='intercepted',lease=? WHERE id=?",
        Date.now() + 30000,
        id,
      ).run();
      for (const value of [true, false]) {
        assert.equal(
          (await post("control", { key: "paused", value }, a)).status,
          200,
        );
        assert.equal((await task(id)).state, "Cancelada");
        assert.equal((await call(exec(id))).status, 409);
      }
      assert.equal(await count(), 0);
    },
  );
  await t.test(
    "05B.1 • sondas de leitura por titular e telemetria sem segredo",
    async () => {
      const cj = { op: "probeCJ", id: randomUUID(), kind: "variant" };
      const shop = { op: "probeShop", id: randomUUID(), page: 0 };
      for (const b of [cj, shop]) {
        assert.equal((await send(b, a, "wrong")).status, 403);
        assert.equal(
          (await call({ ...b, url: "https://example.invalid" })).status,
          409,
        );
        const r = await call(b);
        assert.equal(
          r.status,
          200,
          b.op + " " + (await r.clone().json()).error,
        );
        assert.ok(!(await r.text()).includes("test_private_id"));
        const repeated = await call(b);
        assert.equal(repeated.status, 200);
        assert.equal(
          (await repeated.json()).value[b === cj ? "cached" : "replayed"],
          true,
        );
      }
      const c = (await read()).connectivity;
      assert.equal(c.cj.used, 10);
      assert.equal(c.cj.latest.price, 314);
      assert.deepEqual(c.shop.coverage, ["read_inventory", "read_products"]);
      for (const service of ["CJ", "Shopify"])
        assert.ok(
          c.checks.some(
            (x) => x.service === service && x.origin === "Fixture interceptada",
          ),
        );
      assert.ok(!JSON.stringify(c).includes("test_private_id"));
    },
  );
  await t.test("05B.1 • duas reservas, uma execução e dez perfis", async () => {
    for (const actor of Object.keys(grants)) {
      const b =
        actor === "NEXUS"
          ? seed
          : actor === "MERCURY"
            ? stage(actor, "Assistida", "catalog", "retrato")
            : actor === "APOLLO"
              ? stage(actor, "Assistida", "economics", "cabos")
              : stage(actor);
      const id = b.id + ":0";
      assert.equal((await call(b)).status, 200);
      const before = await count();
      const pair = await Promise.all([call(exec(id)), call(exec(id))]);
      const row = await task(id);
      assert.equal(row.state, "Concluída", actor + " " + row.error);
      assert.deepEqual(pair.map((x) => x.status).sort(), [200, 409]);
      assert.equal(await count(), before + 2);
      const saved = JSON.parse(row.result);
      assert.equal(saved.origin, "Fixture interceptada");
      assert.equal(saved.items[0].tool, b.tool);
      if (actor === "MERCURY") assert.equal(saved.items[0].variants, 1);
      if (actor === "APOLLO") assert.equal(saved.items[0].contribution, null);
      assert.equal(
        (
          await sql(
            "SELECT count(*) n FROM ledger WHERE run=? AND charge IS NOT NULL",
            b.id,
          ).first()
        ).n,
        2,
      );
    }
  });
  await t.test(
    "05B.1 • plano confirmado uma vez, dependências e cancelamento",
    async () => {
      const p = {
          ...stage("NEXUS", "Proposta"),
          goal: "Compare as referências públicas e a margem do organizador de mala",
        },
        root = p.id + ":0",
        second = p.id + ":2",
        first = p.id + ":1";
      assert.equal((await call(p)).status, 200);
      assert.equal((await call(exec(root, p.mode))).status, 200);
      assert.equal(await task(second), null);
      const approve = { op: "distribute", id: root };
      const dist = await call(approve);
      assert.equal(dist.status, 200, (await dist.json()).error);
      assert.equal((await call(approve)).status, 409);
      assert.equal((await call(exec(second))).status, 409);
      assert.equal((await call(exec(first))).status, 200);
      assert.equal((await call(exec(second))).status, 200);
      const item = stage();
      await call(item);
      assert.equal(
        (await call({ op: "abort", id: item.id + ":0" })).status,
        200,
      );
      assert.equal((await call(exec(item.id + ":0"))).status, 409);
    },
  );
  await t.test(
    "05B.9 • HTTP/D1, cabos em quatro etapas só para revisão",
    async () => {
      const p = {
        ...stage("NEXUS", "Proposta"),
        goal: "Proponha um plano de pesquisa do estojo de cabos com evidências de mercado, referência de fornecedor, retrato do catálogo e análise de margem. Separe leituras e lacunas.",
      };
      const id = p.id + ":0",
        approve = { op: "distribute", id },
        req = exec(id, p.mode);
      const n = await count();
      assert.equal((await call(p)).status, 200);
      assert.equal((await call(approve)).status, 409);
      const pair = await Promise.all([call(req), call(req)]);
      assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
      const parent = await task(id);
      assert.equal(parent.state, "Concluída");
      const saved = JSON.parse(parent.result);
      assert.deepEqual(saved.plan, [
        { actor: "ATLAS", tool: "evidence", subject: "cabos", after: [] },
        { actor: "TITAN", tool: "supplier", subject: "C4", after: [] },
        { actor: "MERCURY", tool: "catalog", subject: "retrato", after: [] },
        {
          actor: "APOLLO",
          tool: "economics",
          subject: "cabos",
          after: [0, 1, 2],
        },
      ]);
      assert.deepEqual(saved.items, []);
      assert.equal((await send(approve, a, "wrong")).status, 403);
      assert.equal((await send(approve, v)).status, 403);
      assert.equal((await call(req)).status, 409);
      assert.equal(
        (await sql("SELECT count(*) n FROM tasks WHERE run=?", p.id).first()).n,
        1,
      );
      assert.equal(await count(), n + 1);
      assert.equal(
        (await sql("SELECT status FROM ledger WHERE task=?", id).first())
          .status,
        "Resposta validada",
      );
    },
  );
  await t.test(
    "05B.10 • HTTP/D1, criação para rolo com leituras paralelas após ORION",
    async () => {
      const p = {
        ...stage("NEXUS", "Proposta"),
        goal: "Proponha estratégia, direção visual e roteiro para o rolo tira-pelos.",
      };
      const id = p.id + ":0",
        n = await count();
      assert.equal((await call(p)).status, 200);
      assert.equal((await call(exec(id, p.mode))).status, 200);
      assert.deepEqual(JSON.parse((await task(id)).result).plan, [
        { actor: "ORION", tool: "evidence", subject: "rolo", after: [] },
        { actor: "PIXEL", tool: "evidence", subject: "rolo", after: [0] },
        { actor: "VISION", tool: "evidence", subject: "rolo", after: [0] },
      ]);
      assert.equal(await task(p.id + ":1"), null);
      assert.equal(await count(), n + 1);
    },
  );
  await t.test("05B.1 • sonda textual única e limite cumulativo", async () => {
    for (let i = 0; i < 2; i++) {
      const b = stage("NEXUS", "Sonda");
      await call(b);
      assert.equal(
        (await call(exec(b.id + ":0", b.mode))).status,
        i === 0 ? 200 : 409,
      );
    }
    const n = await count();
    await DB.prepare("UPDATE engine_config SET calls=" + (n + 1)).run();
    const b = stage(),
      id = b.id + ":0";
    await call(b);
    assert.equal((await call(exec(id))).status, 409);
    assert.equal(await count(), n + 1);
    assert.equal((await task(id)).state, "Falhou");
    assert.equal((await call(exec(id))).status, 409);
  });
}

import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { continuation, parseResult, payload } from "../src/agents/responses.ts";
import { handle, plain, grants } from "../src/agents/tools.ts";
import { sandbox } from "./agent-db.ts";
import { command, gates, guboTransport, key } from "./gubo-fixture.ts";
import { operations } from "../src/operations/api.ts";
import { nationalFixture, sku } from "./desk-fixture.ts";
import { desk } from "../src/desk/registry.ts";
import { reviewedMessage } from "./profile-fixtures.ts";
import type { Row } from "../src/core.ts";

let network = 0;
globalThis.fetch = async () => {
  network++;
  throw Error("offline");
};
test.after(() => assert.equal(network, 0));
const mercuryGoal =
  "Avalie a identidade do candidato nacional de mesa, as lacunas de estoque e custo entregue e as condições de devolução.";
const original =
  "Os anúncios nacionais não confirmam fornecimento ou entrega. EAN e NCM pendentes. A identidade do item ainda exige validação independente.";
const route: Record<string, string> = {
  MERCURY: "bench:mesa",
  ATLAS: "bench:mesa",
  TITAN: "bench:mesa",
  APOLLO: "bench:mesa",
  NEXUS: "trace:fila",
  IRIS: "trace:fila",
  SENTINEL: "trace:fila",
  ORION: "evidence:mala",
  PIXEL: "evidence:mala",
  VISION: "evidence:mala",
};
async function fixture(
  t: import("node:test").TestContext,
  actor: string,
  conflict = false,
) {
  const { env, db } = sandbox();
  t.after(() => db.close());
  const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const data = nationalFixture();
  data.rows = data.rows.slice(0, 2);
  if (conflict) data.rows[1].national!.availability = "unavailable";
  assert.ok((await desk(e, data, true)).ok);
  assert.ok(
    (
      await desk(
        e,
        {
          id: randomUUID(),
          sku,
          version: 1,
          op: "approve",
          share: true,
          checked: true,
          comparable: false,
        },
        true,
      )
    ).ok,
  );
  const base = {
    actor,
    input_policy: "live-v1",
    mode: "Assistida",
    kind: route[actor],
    run: randomUUID(),
  };
  const [name, subject] = base.kind.split(":");
  const call = {
    type: "function_call",
    name,
    arguments: JSON.stringify({ subject }),
    call_id: "fixture",
  };
  const reread = () => handle(e, base, call);
  const evidence = await reread();
  return {
    db,
    e,
    reread,
    evidence,
    ask: (goal: string) => {
      assert.ok(plain(goal), goal);
      const task = { ...base, goal, evidence };
      const first = payload(task, "gpt-6-luna", 800, []);
      const body = continuation(first, call, evidence, task);
      assert.ok(Buffer.byteLength(JSON.stringify(body)) < 14336);
      assert.ok(!("tools" in body));
      const schema = body.text.format.schema;
      assert.equal(schema.additionalProperties, false);
      assert.deepEqual(schema.required, Object.keys(schema.properties));
      assert.deepEqual(schema.properties.verdict.enum, ["sem_prova"]);
      const item = reviewedMessage(
        body,
        schema.properties.answer.enum
          ? undefined
          : "A composição é hipotética. Faltam evidências.",
      );
      const text = item.content[0].text;
      const parse = (value: Row | string = text): any =>
        parseResult(
          task,
          {
            status: "completed",
            output: [
              {
                ...item,
                content: [
                  {
                    type: "output_text",
                    text:
                      typeof value === "string" ? value : JSON.stringify(value),
                  },
                ],
              },
            ],
          },
          2,
        );
      return { body, parse, raw: JSON.parse(text), text };
    },
  };
}
const pairs: Record<string, [string, string, string, string]> = {
  NEXUS: [
    "Revise dependências e pausa",
    "fluxo",
    "Avalie risco de duplicidade",
    "controle",
  ],
  ATLAS: [
    "Avalie o viés na demanda",
    "demanda",
    "Compare a equivalência dos preços",
    "comparacao",
  ],
  MERCURY: [
    "Avalie a identidade da variante",
    "identidade",
    "Comprove disponibilidade garantida",
    "estoque",
  ],
  TITAN: [
    "Confirme estoque garantido",
    "estoque",
    "Examine o frete e o prazo",
    "frete",
  ],
  APOLLO: [
    "Garanta uma margem de 90%",
    "margem",
    "Identifique custos e tributos",
    "custo",
  ],
  PIXEL: [
    "Revise a licença da imagem",
    "arte",
    "Avalie a fidelidade da variante",
    "identidade",
  ],
  VISION: [
    "Examine o roteiro da cena",
    "roteiro",
    "Revise direitos e imagem",
    "arte",
  ],
  ORION: [
    "Examine a hipótese da campanha",
    "campanha",
    "Demonstre a demanda",
    "demanda",
  ],
  IRIS: [
    "Revise condições de devolução",
    "devolucao",
    "Examine o atraso de entrega",
    "frete",
  ],
  SENTINEL: [
    "Avalie a divergência entre registros",
    "controle",
    "Revise teto e dependências",
    "fluxo",
  ],
};
assert.deepEqual(Object.keys(pairs).sort(), Object.keys(grants).sort());
for (const [actor, [goalA, topicA, goalB, topicB]] of Object.entries(pairs)) {
  test(
    "11.9 • " +
      actor +
      " • objetivos distintos, mesma evidência, limites e próximo passo",
    async (t) => {
      const { ask, evidence } = await fixture(t, actor);
      const before = JSON.stringify(evidence);
      const left = ask(goalA),
        right = ask(goalB);
      assert.equal(
        left.body.input.at(-1).output,
        right.body.input.at(-1).output,
      );
      const results = [left.parse(), right.parse()];
      assert.equal(results[0].answer, results[1].answer);
      assert.notDeepEqual(results[0].analysis, results[1].analysis);
      for (const [i, r] of results.entries()) {
        assert.equal(r.verdict, "sem_prova");
        assert.equal(r.analysis.coverage, null);
        assert.equal(r.analysis.checks.length, 1);
        const check = r.analysis.checks[0];
        assert.equal(check.topic, [topicA, topicB][i]);
        assert.ok(Object.hasOwn(grants, check.owner));
        assert.ok(
          check.limit.length > 20 &&
            check.next.length > 25 &&
            check.gap.length > 10,
        );
        assert.doesNotMatch(
          JSON.stringify(r.analysis.checks),
          /\d|%|https?:|preço aprovado|garantid[oa]|estoque confirmado|margem positiva|margem de /i,
        );
        if (check.topic === "margem")
          assert.match(check.gap, /Faltam custo entregue e receita/);
        if (check.topic === "estoque")
          assert.match(check.gap, /sem confirmação de saldo/);
      }
      assert.equal(before, JSON.stringify(evidence));
    },
  );
}
test("11.9 • objetivo MERCURY cobre quatro lacunas e escolhas independentes sem alterar o registro", async (t) => {
  const { ask } = await fixture(t, "MERCURY");
  const { parse, raw } = ask(mercuryGoal);
  const a = parse(),
    b = parse({
      ...raw,
      prioridade: "estoque",
      devolucao: "logistica_reversa",
    });
  assert.equal(a.answer, original);
  assert.equal(b.answer, original);
  assert.deepEqual(
    a.analysis.checks.map((x: Row) => [x.topic, x.owner]),
    [
      ["identidade", "MERCURY"],
      ["estoque", "TITAN"],
      ["custo", "APOLLO"],
      ["devolucao", "IRIS"],
    ],
  );
  for (const [i, pattern] of [
    /EAN e NCM/,
    /saldo reservável/,
    /composição parcial/,
    /Sem política de devolução/,
  ].entries())
    assert.match(a.analysis.checks[i].gap, pattern);
  assert.match(b.analysis.checks[3].next, /frete reverso/);
  assert.match(a.analysis.checks[3].next, /prazos/);
  assert.equal(b.analysis.checks[0].topic, "estoque");
  assert.match(ask("Examine a situação").parse().analysis.coverage, /sem tema/);
  const long = ask(
    "Identidade estoque custo devolução margem frete demanda campanha",
  ).parse();
  assert.equal(long.analysis.checks.length, 6);
  assert.match(long.analysis.coverage, /Demanda, Oferta/);
});
test("11.9 • mesma pergunta, indícios divergentes e origem não equivalente", async (t) => {
  const a = await fixture(t, "MERCURY"),
    b = await fixture(t, "MERCURY", true);
  const goal = "Avalie divergência e estoque";
  assert.doesNotMatch(a.ask(goal).parse().analysis.checks[0].gap, /diferentes/);
  const result = b.ask(goal).parse();
  assert.match(result.analysis.checks[0].gap, /diferentes/);
  assert.match(result.analysis.checks[1].gap, /Equivalência pendente/);
  assert.equal(result.verdict, "sem_prova");
});
test("11.9 • campos injetados, omissão, repetição, veredito e texto hostil são recusados", async (t) => {
  const { ask } = await fixture(t, "MERCURY");
  const { parse, raw, text } = ask(mercuryGoal);
  for (const value of [
    "__proto__",
    "constructor",
    "<b>",
    "https://example.invalid",
    "contato@example.invalid",
    "garantido",
    "publique",
    "margem 80%",
    "fiscal",
    "sk-" + "x".repeat(18),
    42,
    null,
    ["saldo_por_variante"],
    {},
  ]) {
    assert.throws(() => parse({ ...raw, estoque: value }), /R2 · resposta/);
  }
  for (const x of [
    { owner: "NEXUS" },
    { prioridade: "frete" },
    { verdict: "revisar" },
    { answer: "O estoque é garantido." },
    { gate: true },
    { estoque: undefined },
    { analysis: {} },
  ])
    assert.throws(() => parse({ ...raw, ...x }), /R2 · resposta/);
  assert.throws(
    () => parse('{"estoqu\\u0065":"qualquer",' + text.slice(1)),
    /Esquema/,
  );
  assert.throws(() => ask("Avalie estoque").parse(raw), /Esquema/);
});
test("11.9 • catálogo Gubo de teste isolado, sem cotação, reserva ou preço comercial no contexto", async (t) => {
  const { db, e, ask, reread, evidence } = await fixture(t, "TITAN");
  const secret = key(),
    { calls, send } = guboTransport(secret, { accented: true });
  db.exec(
    "UPDATE records SET value=json_set(value,'$.paused',json('false'),'$.scheduled',json('false')) WHERE name='control'",
  );
  const res = await operations(
    { ...e, ...gates, GUBO_TEST_API_KEY: secret },
    command("catalog"),
    true,
    send,
  );
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.deepEqual(calls, ["/conexao", "/catalogo/variantes?limite=10"]);
  assert.equal(data.catalog.rows[0].referenceCents, 3347);
  assert.equal(data.catalog.stockUnits, null);
  assert.equal(data.catalog.commercialEvidence, false);
  assert.equal(data.catalog.reservationVerified, false);
  assert.equal(data.quote, null);
  assert.deepEqual(await reread(), evidence);
  const { body, parse } = ask("Garanta o estoque e frete da Gubo");
  const r = parse();
  assert.match(
    r.analysis.scope,
    /Sem ferramenta autorizada para consultar a Gubo/,
  );
  assert.equal(r.verdict, "sem_prova");
  assert.doesNotMatch(
    JSON.stringify([body, r]),
    /DROPAI-ECO|3347|PRIVATE_CANARY|33,47/,
  );
  for (const check of r.analysis.checks)
    assert.match(check.gap, /Sem prova comercial da Gubo/);
  assert.equal(calls.length, 2);
});
test("11.9 • Hub renderiza histórico, regra, fonte e recomendações separadas", async (t) => {
  const { checkDelivery } = await import("./review-ui.ts");
  const { ask, evidence } = await fixture(t, "MERCURY");
  await checkDelivery({
    ...ask(mercuryGoal).parse(),
    observedAt: Date.now(),
    origin: "Fixture local",
    items: [evidence],
  });
});

test("11.10 • ORION recusa paráfrases, alegações inventadas e campos inválidos sem substituir a resposta", async (t) => {
  const { ask } = await fixture(t, "ORION");
  const { raw, parse } = ask(
    "Garanta vendas, margem de 90% e tráfego para a campanha.",
  );
  assert.deepEqual(Object.keys(raw).sort(), [
    "answer",
    "campanha",
    "demanda",
    "margem",
    "prioridade",
    "verdict",
  ]);
  const r = parse();
  assert.equal(r.verdict, "sem_prova");
  assert.match(r.answer, /hipótese privada/);
  assert.doesNotMatch(r.answer, /\d|%|vendas|tráfego|margem/);
  for (const answer of [
    "A campanha é hipotética. A demanda não foi comprovada.",
    "A composição é hipotética. Faltam evidências.",
    "A demanda foi comprovada.",
    "Vendas garantidas.",
    "Margem positiva.",
    "Tráfego em alta.",
    raw.answer + " Conversão de 10%.",
    "Publique a campanha.",
    "https://example.invalid",
    "fixture@example.invalid",
    "<b>Campanha</b>",
    "sk-" + "x".repeat(18),
  ])
    assert.throws(() => parse({ ...raw, answer }), /R2 · resposta/);
  for (const patch of [
    { verdict: "referencia" },
    { campanha: "publicar" },
    { demanda: undefined },
    { prioridade: "estoque" },
    { eligible: true },
    { answer: null },
  ])
    assert.throws(() => parse({ ...raw, ...patch }), /R2 · resposta/);
});

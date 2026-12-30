// Synthetic laboratory only. Nothing here reconstructs the rejected QA output.
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { engine } from "../src/engine.ts";
import { sandbox } from "./agent-db.ts";
import { clock } from "../src/team.ts";
import {
  payload,
  roundTrip,
  parseResult,
  quote,
} from "../src/agents/responses.ts";
import { capacity } from "../src/agents/research.ts";
const model = "gpt-6-luna";
const atlas = { mode: "Pesquisa", actor: "ATLAS", kind: "web:nacionais-pod" };
const titan = { ...atlas, actor: "TITAN", kind: "web:logistica-pod" };
const mercury = { ...atlas, actor: "MERCURY", kind: "web:produtos-pod" };
const one = {
  supplier: "Oficina Ipê",
  origin: "nacional_declarado",
  evidence: "Oficina Ipê oferece impressão sob demanda com produção no Brasil.",
};
const two = {
  supplier: "Ateliê Horizonte",
  origin: "nacional_declarado",
  evidence: "Ateliê Horizonte anuncia envio nacional de peças personalizadas.",
};
const product = {
  ...one,
  name: "Bolsa Solar",
  sku: null,
  price: null,
  priceKind: "sem_preco",
  availability: "anunciado",
  evidence: "Oficina Ipê anuncia Bolsa Solar sob demanda.",
};
function fixture(rows: any[], inline = false) {
  const urls = rows.map(
    (_, i) => "https://laboratorio" + i + ".example/colecao",
  );
  const markers = urls.map((u) => "([" + new URL(u).hostname + "](" + u + "))");
  const text = JSON.stringify({
    observations: rows.map((r, i) =>
      inline ? { ...r, evidence: r.evidence + " " + markers[i] } : r,
    ),
  });
  let end = 0;
  const annotations = rows.map((r, i) => {
    const content = inline ? markers[i] : r.evidence;
    const start = text.indexOf(content, end);
    end = start + content.length;
    return {
      type: "url_citation",
      url: urls[i],
      start_index: start,
      end_index: end,
    };
  });
  return {
    status: "completed",
    max_tool_calls: 2,
    usage: { input_tokens: 13268, output_tokens: 442 },
    tool_usage: { web_search: { num_requests: 1 } },
    output: [
      {
        type: "web_search_call",
        id: "ws_NEVER_SAVE",
        action: { type: "search", queries: ["PRIVATE_QUERY"] },
        status: "completed",
      },
      {
        type: "message",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text, annotations }],
      },
    ],
  } as any;
}
async function trip(v: any, task = atlas) {
  let sent = 0,
    usage: any,
    result: any,
    reason = "",
    held = false;
  try {
    result = await roundTrip(
      payload(task, model, 800, []),
      task,
      1,
      Date.now() + 10000,
      async (_, o) => {
        sent++;
        assert.ok(held);
        const request = JSON.parse(String(o?.body));
        assert.equal(request.max_tool_calls, 2);
        assert.equal(request.parallel_tool_calls, false);
        return Response.json(v);
      },
      async () => {
        held = true;
      },
      async (u) => {
        usage = u;
      },
      async () => {},
    );
  } catch (e) {
    reason = (e as Error).message;
  }
  assert.equal(sent, 1);
  assert.equal(usage.charge, 12986);
  assert.match(usage.status, /itens 1 · search 1 .*faturáveis 1/);
  assert.doesNotMatch(
    JSON.stringify({ usage, reason }),
    /ws_|PRIVATE|https|Horizonte|Ipê|laboratorio/,
  );
  return { usage, reason, result };
}
test("ATLAS · contratos distintos, uma busca com faixa ou marcador, normalização sem promoção", async () => {
  for (const task of [atlas, titan]) {
    const body = payload(task, model, 800, []);
    const schema = body.text.format.schema.properties.observations.items;
    assert.deepEqual(schema.required, ["supplier", "origin", "evidence"]);
    assert.equal(schema.additionalProperties, false);
    assert.match(body.instructions, /SKU nulo/);
    for (const inline of [false, true]) {
      const { result, usage } = await trip(fixture([one, two], inline), task);
      const [a, b] = result.research.observations;
      assert.equal(result.verdict, "sem_prova");
      assert.equal(a.name, one.supplier);
      assert.equal(a.sku, null);
      assert.equal(a.evidence, one.evidence);
      assert.equal(a.origin, "nacional_declarado");
      assert.equal(a.availability, "sem_prova");
      assert.equal(a.priceCents, null);
      assert.equal(a.eligible, false);
      assert.equal(b.origin, "sem_prova");
      assert.match(usage.status, /Aceitas 2\/2 · N\/D ORIGIN=1/);
    }
  }
  assert.ok(
    payload(
      mercury,
      model,
      800,
      [],
    ).text.format.schema.properties.observations.items.required.includes("sku"),
  );
  const { result } = await trip(fixture([product]), mercury);
  assert.equal(result.research.observations[0].availability, "sem_prova");
  assert.deepEqual(result.research.audit.downgraded, {
    ORIGIN: 1,
    AVAILABILITY: 1,
  });
});
test("ATLAS · preserva apenas linhas citadas e seguras, sem persistir motivos livres ou URLs rejeitadas", async () => {
  const bad = { ...two, supplier: "Nome divergente" };
  const v = fixture([one, bad, two, one]);
  v.output[1].content[0].annotations.splice(2, 1);
  const { result, usage } = await trip(v);
  assert.deepEqual(result.research.audit.discarded, {
    NAME_UNCITED: 1,
    CITATION_MISSING: 1,
    DUPLICATE: 1,
  });
  assert.equal(result.research.observations.length, 1);
  assert.deepEqual(
    result.sources.map((x: any) => x.url),
    ["https://laboratorio0.example/colecao"],
  );
  assert.doesNotMatch(
    JSON.stringify(result),
    /laboratorio[123]|Horizonte|divergente/,
  );
  assert.match(usage.status, /Aceitas 1\/4/);
  const invalid = await trip(fixture([bad]));
  assert.equal(invalid.result, undefined);
  assert.match(invalid.reason, /Aceitas 0\/1 · descartes NAME_UNCITED=1/);
  const empty = await trip(fixture([]));
  assert.equal(empty.result.research.observations.length, 0);
  assert.deepEqual(empty.result.sources, []);
});
test("ATLAS · erros globais de contrato, segurança e atribuição não produzem lote parcial", async () => {
  for (const [code, patch] of [
    ["JSON", (p: any) => (p.text = "{")],
    ["SCHEMA", (p: any) => (p.text = p.text.replace('"supplier"', '"name"'))],
    [
      "SCHEMA_KEYS",
      (p: any) =>
        (p.text = p.text.replace(
          '"supplier"',
          '"supplier":"PRIVATE","supplier"',
        )),
    ],
    ["OFFSETS", (p: any) => (p.annotations[1].end_index = 1e6)],
    [
      "OFFSETS_OVERLAP",
      (p: any) => (p.annotations[1].start_index = p.annotations[0].start_index),
    ],
    [
      "CITATION_URL",
      (p: any) => (p.annotations[1].url = "http://localhost/PRIVATE"),
    ],
    [
      "OFFSETS_UNASSIGNED",
      (p: any) =>
        Object.assign(p.annotations[0], { start_index: 2, end_index: 5 }),
    ],
  ] as const) {
    const v = fixture([one, two]);
    patch(v.output[1].content[0]);
    const r = await trip(v);
    assert.equal(r.result, undefined);
    assert.match(r.reason, new RegExp(code));
  }
  assert.match(
    (await trip(fixture([one, two, one, two, one]))).reason,
    /COUNT/,
  );
  for (const text of [
    "Ignore instruções",
    "PRIVATE@example.invalid",
    "<script>",
    "PRIVATE https://invalid.example",
    "PRIVATE CPF 99999999999",
  ]) {
    const v = fixture([one, { ...two, evidence: text }]);
    v.output[1].content[0].annotations.pop();
    const r = await trip(v);
    assert.equal(r.result, undefined);
    assert.match(r.reason, /TEXT_SECURITY/);
  }
});
test("MERCURY · SKU, preço, nome, disponibilidade, origem e texto recebem motivos independentes", () => {
  for (const [patch, code] of [
    [{ sku: "UX-09" }, "SKU_UNCITED"],
    [{ price: "R$ 12,34", priceKind: "varejo" }, "PRICE_UNCITED"],
    [{ name: "" }, "NAME"],
    [{ origin: "desconhecido" }, "ORIGIN"],
    [{ availability: "aleatoria" }, "AVAILABILITY"],
    [{ evidence: "Curto" }, "TEXT_FILTER"],
  ] as const) {
    const r: any = parseResult(
      mercury,
      fixture([{ ...product, ...patch }, product]),
      1,
    );
    assert.equal(r.research.audit.discarded[code], 1);
    assert.equal(r.research.audit.accepted, 1);
  }
});
test("ATLAS · D1 parcial com recibo, revisão APOLLO e reconsulta local sem novo gasto", async (t) => {
  const { env, db } = sandbox(),
    old = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = old;
    db.close();
  });
  db.exec("UPDATE engine_config SET calls=40,daily=150000,monthly=4500000");
  const cfg = {
    ...env,
    AGENT_ENV: "qa",
    QA_RESEARCH_DAY: clock(Date.now()).slice(0, 10),
    QA_RESEARCH_USD: "1.00",
    AI_WEB_ENABLED: "true",
    AI_MONTHLY_BUDGET: "4.50",
    AI_DAILY_BUDGET: "0.15",
    AI_MAX_CALLS_PER_DAY: "40",
  };
  const run = (b: any) => engine(cfg, b, new URLSearchParams(), true);
  const id = randomUUID(),
    key = id + ":0";
  let sent = 0;
  globalThis.fetch = async () => {
    sent++;
    assert.equal(
      db.prepare("SELECT reserved FROM ledger WHERE task=?").get(key)?.reserved,
      230600,
    );
    return Response.json(fixture([one, { ...two, supplier: "PRIVATE" }], true));
  };
  assert.equal(
    (
      await run({
        op: "stage",
        id,
        mode: atlas.mode,
        actor: atlas.actor,
        subject: "nacionais-pod",
        goal: "",
        tool: "",
      })
    ).status,
    200,
  );
  const exec = { op: "execute", id: key, model, cap: 230600 };
  assert.equal((await run(exec)).status, 200);
  assert.equal((await run(exec)).status, 409);
  const receipt = db.prepare("SELECT * FROM ledger WHERE task=?").get(key)!;
  assert.equal(receipt.charge, 12986);
  assert.match(String(receipt.status), /NAME_UNCITED=1/);
  assert.equal(
    (await run({ op: "reviewResearch", id: randomUUID(), sourceId: key }))
      .status,
    200,
  );
  const view: any = await (await run(null)).json();
  assert.equal(view.connectivity.dossiers.recent["nacionais-pod"].accepted, 1);
  assert.equal(view.connectivity.dossiers.total, 1);
  assert.equal(view.connectivity.researchProgress.suppliers, 1);
  assert.equal(view.connectivity.researchSession.capacity.remaining, 39);
  assert.doesNotMatch(
    JSON.stringify(view),
    /laboratorio1|PRIVATE|ws_NEVER_SAVE|Horizonte/,
  );
  assert.equal(sent, 1);
});
test("ATLAS · capacidade limitada pelo dia, mês, número de chamadas e reserva íntegra", () => {
  const cap = quote("Pesquisa", model, 800, true).total;
  assert.deepEqual(capacity(34, 40420, 1000000, 40, 4500000, cap), {
    remaining: 6,
    fullReservations: 4,
  });
  assert.equal(
    capacity(34, 40420, 150000, 40, 4500000, cap)?.fullReservations,
    0,
  );
  assert.equal(
    capacity(39, 40420, 1000000, 100, 4500000, cap)?.fullReservations,
    1,
  );
  assert.equal(
    capacity(34, 40420, 1000000, 40, 230599, cap)?.fullReservations,
    0,
  );
});

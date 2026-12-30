// Synthetic index rows only. No access to the production ledger or provider.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { batchStatus, runBatch } from "../src/agents/sourcing.ts";
import { legacySlot, productionPin } from "../src/agents/tavily.ts";
import { publicPage, collect } from "../src/agents/index-evidence.ts";
import { searchRows } from "../src/agents/tavily-search.ts";
let escapes = 0;
globalThis.fetch = async () => {
  escapes++;
  throw Error("egress");
};
test.after(() => assert.equal(escapes, 0));
const prefix = "production/research/tavily/v2/";
const site = "https://www.exemplo-laboratorio.com.br";
const indexed = {
  url: site + "/produto/LAB-42?utm_source=PRIVATE#raw",
  content: "SKU: LAB-42 | Preço: R$ 12,34",
  score: 0.9,
  raw_content: null,
  title: "PRIVATE",
};
const current = () => new Date().toISOString().slice(0, 7);
function setup(t: any) {
  const { db, env } = sandbox();
  t.after(() => db.close());
  const e = {
    DB: env.DB,
    MAX_LEVEL: 2,
    AGENT_ENV: "production",
    PROD_DATABASE_PIN: productionPin,
    PROD_ACCESS_AUTH_ENABLED: "true",
    PROD_TAVILY_ENABLED: "false",
    PROD_TAVILY_BATCH_ENABLED: "true",
    PROD_TAVILY_API_KEY: "tvly-" + randomUUID(),
    PROD_TAVILY_KEY_CAP: "30",
    PROD_TAVILY_ACCOUNT_ATTESTATION: "RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT",
    PROD_TAVILY_RESEARCHER_CHECKED_AT:
      new Date().toISOString().slice(0, 19) + "Z",
  };
  const original = {
    id: randomUUID(),
    version: 1,
    at: Date.now(),
    phase: "INVALIDO",
    request_id: randomUUID(),
    reserved: 1,
    credits: 1,
  };
  const insert = db.prepare("INSERT INTO records VALUES(?,?)");
  insert.run("release/official/v1", productionPin);
  insert.run(legacySlot, JSON.stringify(original));
  const b = {
    id: randomUUID(),
    op: "tavilyBatch",
    confirmation: "ONE_FREE_BASIC_V2",
    cycle: current(),
    used: 1,
    revision: 0,
    batch: "nacionais-pod",
  };
  let calls = 0;
  const send =
    (patch: any = {}): typeof fetch =>
    async (url, o) => {
      calls++;
      assert.equal(url, "https://api.tavily.com/search");
      assert.equal(o?.redirect, "error");
      const body = JSON.parse(String(o?.body));
      assert.equal(body.auto_parameters, false);
      assert.equal(body.include_usage, true);
      assert.equal(body.search_depth, "basic");
      assert.equal(body.include_answer, false);
      assert.ok(!body.query.includes(e.PROD_TAVILY_API_KEY));
      return Response.json({
        request_id: randomUUID(),
        usage: { credits: 1 },
        query: body.query,
        results: [indexed],
        images: [],
        answer: null,
        response_time: 0.3,
        ...patch,
      });
    };
  return { db, e, b, original, send, count: () => calls, insert };
}
test("49 • auto_parameters ausente, nulo, vazio e metadados Basic compatíveis. Nenhuma inferência sobre v1", async (t) => {
  for (const auto_parameters of [
    undefined,
    null,
    {},
    { topic: "general" },
    { search_depth: "basic" },
    { topic: "general", country: "brazil", search_depth: "basic" },
  ]) {
    const { e, b, send, db, original } = setup(t);
    assert.ok(
      (
        await runBatch(
          e,
          b,
          true,
          send({ auto_parameters, answer: auto_parameters ? "" : undefined }),
        )
      ).ok,
    );
    const s = await batchStatus(e);
    assert.equal(s?.reported, 2);
    assert.equal(s?.held, 2);
    const log = s!.history[0],
      h = log.sources[0];
    assert.equal(log.reason, "OK");
    assert.equal(h.evidence.receipt, log.request_id);
    assert.equal(h.evidence.url, site + "/produto/LAB-42");
    assert.equal(h.evidence.rank, 1);
    assert.equal(h.evidence.at, log.at);
    assert.equal(h.MERCURY.indexedSku, "LAB-42");
    assert.equal(h.MERCURY.indexedPriceCents, 1234);
    assert.equal(h.APOLLO.margin, null);
    assert.equal(h.TITAN.stock, null);
    assert.equal(h.IRIS.policy, null);
    assert.equal(h.SENTINEL.verdict, "sem_prova");
    assert.equal(h.NEXUS.finalist, false);
    assert.equal(
      db.prepare("SELECT value FROM records WHERE name=?").get(legacySlot)
        ?.value,
      JSON.stringify(original),
    );
    assert.doesNotMatch(
      JSON.stringify(db.prepare("SELECT * FROM records").all()),
      /PRIVATE|tvly-|utm_source|#raw|Preço:|12,34/,
    );
  }
});
test("49 • envelope inválido preserva consumo, sem fontes ou eco de valor", async (t) => {
  for (const [patch, why] of [
    [{ query: "PRIVATE" }, "QUERY"],
    [{ answer: "PRIVATE" }, "ANSWER"],
    [{ detail: "PRIVATE" }, "ERROR_ENVELOPE"],
    [{ auto_parameters: [] }, "AUTO_TYPE"],
    [{ auto_parameters: { search_depth: "advanced" } }, "AUTO_DEPTH"],
    [{ auto_parameters: { topic: "news" } }, "AUTO_FIELDS"],
    [{ auto_parameters: { foo: "PRIVATE" } }, "AUTO_FIELDS"],
    [{ images: ["PRIVATE"] }, "IMAGES"],
    [{ response_time: "0" }, "RESPONSE_TIME"],
    [{ results: null }, "RESULTS"],
    [{ results: Array(11).fill(indexed) }, "COUNT"],
    [{ results: [null] }, "ROW"],
    [{ results: [indexed, { url: 1 }] }, "ROW_URL"],
    [{ results: [{ ...indexed, content: null }] }, "ROW_CONTENT"],
    [{ results: [{ ...indexed, score: "1" }] }, "ROW_META"],
    [{ results: [{ ...indexed, raw_content: "PRIVATE" }] }, "RAW_CONTENT"],
  ] as const) {
    const { e, b, send, db } = setup(t);
    assert.equal((await runBatch(e, b, true, send(patch))).status, 409);
    const s = await batchStatus(e);
    assert.equal(s?.reported, 2);
    assert.equal(s?.history[0].reason, why);
    assert.equal(s?.history[0].phase, "INVALIDO");
    assert.deepEqual(s?.history[0].sources, []);
    assert.ok(
      !JSON.stringify(db.prepare("SELECT * FROM records").all()).includes(
        "PRIVATE",
      ),
    );
  }
});
test("49 • falha de transporte e recibos ausentes, conflitantes ou repetidos travam novas consultas", async (t) => {
  for (const mode of [
    "timeout",
    "redirect",
    "json",
    "quota",
    "usage",
    "receipt",
    "double",
    "replay",
    "failed-storage",
  ]) {
    const { e, b, db, original, send } = setup(t);
    let calls = 0;
    if (mode === "failed-storage")
      db.exec(
        "CREATE TRIGGER refuse BEFORE UPDATE ON records BEGIN SELECT RAISE(ABORT,'PRIVATE');END;",
      );
    const transport: typeof fetch = async (u, o) => {
      calls++;
      if (mode === "timeout") throw new DOMException("PRIVATE", "TimeoutError");
      if (mode === "redirect")
        return Response.redirect("https://example.invalid");
      if (mode === "json")
        return new Response('{"usage":{"credits":2,"credits":1}}', {
          headers: { "Content-Type": "application/json" },
        });
      if (mode === "quota")
        return Response.json({ detail: "PRIVATE" }, { status: 432 });
      return send(
        mode === "usage"
          ? { usage: { credits: "1" } }
          : mode === "receipt"
            ? { request_id: "PRIVATE" }
            : mode === "double"
              ? { usage: { credits: 2 } }
              : mode === "replay"
                ? { request_id: original.request_id }
                : {},
      )(u, o);
    };
    assert.equal((await runBatch(e, b, true, transport)).status, 409);
    const s = await batchStatus(e);
    assert.equal(s?.status, "CONCILIAR");
    assert.equal(s?.held, mode === "double" ? 3 : 2);
    assert.equal(
      s?.history[0].reason,
      {
        timeout: "TIMEOUT",
        redirect: "REDIRECT",
        json: "JSON",
        quota: "HTTP_432",
        usage: "CREDITS",
        receipt: "RECEIPT",
        double: "CREDIT_MISMATCH",
        replay: "RECEIPT_REPLAY",
        "failed-storage": "PENDING",
      }[mode],
    );
    assert.equal(
      (
        await runBatch(
          e,
          {
            ...b,
            id: randomUUID(),
            revision: 1,
            used: s?.held,
            batch: "nacionais-tech",
          },
          true,
          transport,
        )
      ).status,
      409,
    );
    assert.equal(calls, 1);
  }
});
test("49 • corrida entre temas, reinício e reenvio não consomem outro crédito", async (t) => {
  const { e, b, send, count } = setup(t);
  const competitor = { ...b, id: randomUUID(), batch: "produtos-casa" };
  const pair = await Promise.all([
    runBatch(e, b, true, send()),
    runBatch(e, competitor, true, send()),
  ]);
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
  const s = await batchStatus(e);
  const used = s!.history[0].batch;
  const next = { ...b, id: randomUUID(), used: 2, revision: 1, batch: used };
  for (const cmd of [b, competitor, next])
    assert.equal((await runBatch({ ...e }, cmd, true, send())).status, 409);
  assert.equal(count(), 1);
  assert.ok(
    (await runBatch(e, { ...next, batch: "logistica-pod" }, true, send())).ok,
  );
  assert.equal(count(), 2);
  assert.equal((await batchStatus(e))?.reported, 3);
});
test("49 • nível, identidade, vinculação, escopo, pausa e confirmação não são opcionais", async (t) => {
  const { db, e, b, send, count } = setup(t);
  for (const patch of [
    { AGENT_ENV: "qa" },
    { PROD_ACCESS_AUTH_ENABLED: "false" },
    { PROD_TAVILY_ENABLED: "true" },
    { MAX_LEVEL: 1 },
    { PROD_TAVILY_BATCH_ENABLED: "false" },
    { PROD_TAVILY_RESEARCHER_CHECKED_AT: "" },
    { PROD_TAVILY_KEY_CAP: "31" },
    { PROD_TAVILY_API_KEY: "" },
    { PROD_DATABASE_PIN: "b".repeat(64) },
  ])
    assert.ok(!(await runBatch({ ...e, ...patch }, b, true, send())).ok);
  for (const patch of [
    { query: "PRIVATE" },
    { batch: "__proto__" },
    { batch: "constructor" },
    { batch: "nacionais-pod?x" },
    { used: 0 },
    { cycle: "2001-01" },
    { revision: 1 },
    { confirmation: "ONE_BASIC_FREE_ONLY" },
  ])
    assert.ok(!(await runBatch(e, { ...b, ...patch }, true, send())).ok);
  assert.equal((await runBatch(e, b, false, send())).status, 403);
  for (const sql of [
    "UPDATE operators SET enabled=0 WHERE name='IRIS'",
    "UPDATE records SET value=json_set(value,'$.scheduled',1) WHERE name='control'",
    "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
    "DELETE FROM records WHERE name LIKE '%basic-v1'",
  ]) {
    db.exec("SAVEPOINT lab;" + sql);
    assert.equal((await runBatch(e, b, true, send())).status, 409);
    db.exec("ROLLBACK TO lab; RELEASE lab");
  }
  assert.equal(count(), 0);
  assert.equal(
    (
      await runBatch(e, b, true, async (...args) => {
        db.exec(
          "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
        );
        return send()(...args);
      })
    ).status,
    409,
  );
  const state = await batchStatus(e);
  assert.equal(state?.reported, 2);
  assert.equal(state?.history[0].phase, "INTERROMPIDO");
});
test("49 • limite acumulado de 30 inclui o crédito do piloto", async (t) => {
  const { e, b, insert, send, count } = setup(t);
  for (let i = 0; i < 29; i++) {
    const id = randomUUID();
    insert.run(
      prefix + id,
      JSON.stringify({
        id,
        at: Date.now(),
        version: 2,
        reserved: 1,
        batch: b.batch,
        month: b.cycle,
        phase: "INVALIDO",
        reason: "QUERY",
        credits: 1,
        request_id: randomUUID(),
      }),
    );
  }
  const s = await batchStatus(e);
  assert.equal(s?.held, 30);
  assert.equal(s?.status, "LIMITE");
  assert.equal(
    (
      await runBatch(
        e,
        { ...b, batch: "produtos-casa", used: 30, revision: 29 },
        true,
        send(),
      )
    ).status,
    409,
  );
  assert.equal(count(), 0);
});
test("49 • páginas privadas, escapes, ambiguidades de preço e links arbitrários não viram evidência", () => {
  for (const url of [
    "http://exemplo.com.br",
    "https://localhost/",
    "https://127.0.0.1",
    "https://user@exemplo.com.br",
    site + ":443/",
    site + "/perfil/alguem",
    site + "/produto/%2Fetc",
    site + "/produto/../produto",
    site + "/pedido/12345",
    site + "/cliente/PRIVATE",
    site + "/produto/SK-1111",
    site + "/produto/12345678901",
  ])
    assert.equal(publicPage(url), null);
  const x = collect(
    [
      indexed,
      indexed,
      { url: site + "/atacado", content: "frete estoque troca" },
      { ...indexed, url: site + "/produto/LAB-43" },
      {
        ...indexed,
        url: site + "/produto/LAB-44",
        content: "SKU: LAB-44 | Preço: R$ 12,34 ou R$ 1,00",
      },
      { url: site + "/envio", content: "PRIVATE@example.invalid" },
    ],
    "fixture-key",
  );
  assert.equal(x.sources.length, 4);
  assert.equal(x.rejected.DUPLICATE, 1);
  assert.equal(x.rejected.PRIVACY, 1);
  assert.equal(x.sources[2].sku, null);
  assert.equal(x.sources[3].cents, null);
  assert.ok(!JSON.stringify(x).includes("PRIVATE"));
});
test("49 • virada UTC não renova autorização e não apaga tentativas anteriores", async (t) => {
  const real = Date.now;
  let now = Date.parse("2026-12-30T16:30:00Z");
  Date.now = () => now;
  try {
    const { e, b, send, db } = setup(t);
    e.PROD_TAVILY_RESEARCHER_CHECKED_AT =
      new Date(now).toISOString().slice(0, 19) + "Z";
    b.cycle = "2026-12";
    assert.equal((await runBatch(e, b, true, send())).status, 200);
    now += 86400001;
    const expired = await batchStatus(e);
    assert.deepEqual(expired?.history[0].sources, []);
    assert.equal(expired?.reported, 2);
    now = Date.parse("2027-01-01T01:00:00Z");
    const next = await batchStatus(e);
    assert.equal(next?.status, "DESLIGADO");
    assert.equal(next?.pilot, 0);
    assert.equal(next?.held, 0);
    assert.equal(next?.revision, 1);
    assert.equal((await runBatch(e, b, true, send())).status, 409);
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM records WHERE name LIKE 'production/research/tavily/%'",
        )
        .get()?.n,
      2,
    );
  } finally {
    Date.now = real;
  }
});
test("49 • lista vazia e páginas filtradas distinguem retorno sem fonte de erro", async (t) => {
  for (const results of [
    [],
    [{ url: "http://127.0.0.1", content: "PRIVATE" }],
  ]) {
    const { e, b, send } = setup(t);
    assert.equal(
      (await runBatch(e, b, true, send({ results, response_time: "1.67" })))
        .status,
      200,
    );
    const s = await batchStatus(e);
    assert.equal(s?.history[0].reason, results.length ? "FILTERED" : "EMPTY");
    assert.equal(s?.history[0].sources.length, 0);
  }
  assert.throws(() =>
    searchRows({ query: "abc", results: [], response_time: "PRIVATE" }, "abc"),
  );
});
test("49 • vínculo negado após desabilitar leitor, sem apagar a trilha", async (t) => {
  const { db, e, b, send } = setup(t);
  assert.ok((await runBatch(e, b, true, send())).ok);
  db.exec("UPDATE operators SET enabled=0 WHERE name='IRIS'");
  const s = await batchStatus(e);
  assert.deepEqual(s?.history[0].sources, []);
  assert.equal(s?.reported, 2);
  assert.equal(s?.status, "BLOQUEADO");
});

test("50 • lotes Basic inalterados em quantidade, foco documental e triagem local sem visita", async (t) => {
  const { e, b, send, db } = setup(t);
  const before = await batchStatus(e);
  assert.equal(before?.options.length, 13);
  for (const r of before!.options) {
    assert.ok(r.query.length <= 200 && !r.query.includes("undefined"));
    if (
      ["nacionais-pod", "nacionais-utilidades", "nacionais-casa"].includes(r.id)
    )
      assert.match(r.query, /catálogo próprio.*documentação API/);
    else if (r.id === "produtos-viagem")
      assert.match(r.query, /catálogo oficial.*SKU variante/);
    else {
      assert.ok(r.query.length <= 110);
      assert.match(r.query, /fabricante brasileiro/);
      assert.doesNotMatch(
        r.query,
        /documentação|API|integração|SaaS|ERP|blog|lista|contato|https?:/i,
      );
      if (r.actor === "TITAN")
        assert.match(r.query, /site oficial.*(trocas|devoluções)/);
      else assert.match(r.query, /catálogo (próprio|oficial)/);
    }
  }
  const hit = (path: string, content: string) => ({
    url: site + path,
    content,
  });
  const res = await runBatch(
    e,
    { ...b, batch: "nacionais-tech" },
    true,
    send({
      results: [
        hit("/blog/fornecedores", "melhores catálogos com API"),
        hit("/documentacao", "integração por API"),
        hit("/catalogo", "produto em catálogo"),
        hit("/", "envio nacional"),
      ],
    }),
  );
  assert.equal(res.status, 200);
  const v = await batchStatus(e);
  assert.equal(v?.held, 2);
  assert.ok(!v?.options.some((x) => x.id === "nacionais-tech"));
  const src = v!.history[0].sources;
  assert.deepEqual(
    src.map((s: any) => s.triage),
    ["REFERENCIA_EDITORIAL", "REVISAR_API", "REVISAR_CATALOGO", "SEM_VINCULO"],
  );
  assert.deepEqual(
    src.map((s: any) => s.evidence.rank),
    [1, 2, 3, 4],
  );
  for (const s of src) {
    assert.equal(s.ATLAS.supplierConfirmed, false);
    assert.equal(s.NEXUS.finalist, false);
    assert.equal(s.APOLLO.margin, null);
  }
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM records WHERE name GLOB 'production/research/primary/*'",
      )
      .get()?.n,
    0,
  );
});

test("58 • sete lotes encerrados mantêm recibos, filtros e veto a replay", async (t) => {
  const { e, b, insert, db, send, count } = setup(t);
  // Synthetic rows, mirroring only the aggregate distribution of discard codes.
  const completed = [
    ["nacionais-pod", 4, 5, 1],
    ["nacionais-utilidades", 0, 7, 3],
    ["nacionais-casa", 2, 4, 4],
    ["produtos-viagem", 0, 9, 1],
    ["nacionais-tech", 0, 8, 2],
    ["produtos-mesa", 0, 8, 2],
    // Synthetic counters for the remaining six results, not supplied by the operator.
    ["produtos-pod", 4, 0, 0],
  ] as const;
  for (const [batch, accepted, URL, PRIVACY] of completed) {
    const id = randomUUID();
    const sources = collect(
      ["/", "/catalogo", "/produtos", "/atacado"]
        .slice(0, accepted)
        .map((path) => ({ url: site + path, content: "catálogo" })),
      randomUUID(),
    ).sources;
    assert.equal(sources.length, accepted);
    insert.run(
      prefix + id,
      JSON.stringify({
        version: 2,
        id,
        batch,
        phase: "CONCLUIDO",
        at: Date.now(),
        month: b.cycle,
        reason: accepted ? "OK" : "FILTERED",
        sources,
        rejected: { URL, PRIVACY, CONTENT: 0, DUPLICATE: 0 },
        request_id: randomUUID(),
        reserved: 1,
        credits: 1,
      }),
    );
  }
  const snapshot = () =>
    db.prepare("SELECT name,value FROM records ORDER BY name").all();
  const before = snapshot();
  const status = await batchStatus(e);
  assert.equal(status?.status, "PRONTO");
  assert.equal(status?.held, 8);
  assert.equal(status?.options.length, 6);
  for (const { query } of status!.options)
    assert.match(query, /unitári[ao]|sem lote mínimo|envio direto/);
  for (const [batch, accepted, URL, PRIVACY] of completed) {
    assert.ok(!status?.options.some((o) => o.id === batch));
    const h = status!.history.find((x) => x.batch === batch)!;
    assert.equal(h.sources.length, accepted);
    assert.deepEqual(h.rejected, { URL, PRIVACY, CONTENT: 0, DUPLICATE: 0 });
    assert.equal(
      (await runBatch(e, { ...b, batch, revision: 7, used: 8 }, true, send()))
        .status,
      409,
    );
  }
  assert.equal(count(), 0);
  assert.deepEqual(snapshot(), before);
});

import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { sandbox } from "./agent-db.ts";
import { guboTransport } from "./gubo-fixture.ts";
import {
  officialCatalog,
  officialCatalogStatus,
} from "../src/operations/official-catalog.ts";
import { pilot, pilotStatus, productionPin } from "../src/agents/tavily.ts";
import official from "../src/official.ts";
const host = "https://dropai.transjap-controle.workers.dev";
const cmd = {
  op: "officialCatalog",
  id: randomUUID(),
  confirmation: "ONE_LIVE_CATALOG_READ",
};
const basic = {
  op: "tavilyBasic",
  id: randomUUID(),
  confirmation: "ONE_BASIC_FREE_ONLY",
};
function isolated(t: any) {
  const {
    db,
    env: { DB },
  } = sandbox();
  t.after(() => db.close());
  const e = {
    DB,
    AGENT_ENV: "production",
    MAX_LEVEL: 2,
    PROD_DATABASE_PIN: productionPin,
    PROD_ACCESS_AUTH_ENABLED: "true",
    PROD_GUBO_READ_CONFIRMED: "LIVE_CATALOG_ONLY_ZERO_COST",
    PROD_GUBO_CATALOG_KEY: "gubo_live_" + randomUUID().replaceAll("-", ""),
    PROD_GUBO_CATALOG_ENABLED: "true",
    PROD_TAVILY_ENABLED: "true",
    PROD_TAVILY_API_KEY: "tvly-" + randomUUID(),
    PROD_TAVILY_KEY_CAP: "30",
    PROD_TAVILY_ACCOUNT_ATTESTATION: "RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT",
    PROD_TAVILY_RESEARCHER_CHECKED_AT:
      new Date().toISOString().slice(0, 19) + "Z",
  };
  db.prepare("INSERT INTO records VALUES('release/official/v1',?)").run(
    e.PROD_DATABASE_PIN,
  );
  return { db, e };
}
test("48 • oito tabelas, reexecução e preservação integral do histórico, isolamento de destino", () => {
  assert.equal(
    execFileSync("python3", ["-B", "test/official-release.py"], {
      encoding: "utf8",
    }).trim(),
    "OK",
  );
});
test("48 • entrada oficial sem Access, sem configuração própria ou com host alternativo nunca recorre a mTLS", async (t) => {
  const { e } = isolated(t);
  for (const x of [
    e,
    { ...e, AGENT_ENV: "qa" },
    { ...e, QA_ACCESS_AUTH_ENABLED: "true" },
    {
      ...e,
      QA_ACCESS_AUTH_ENABLED: "false",
      TAVILY_QA_ENABLED: "false",
      ADMIN_HASH: "b".repeat(64),
    },
  ]) {
    for (const url of [host, "https://dropai-qa.transjap-controle.workers.dev"])
      assert.equal(
        (await official.fetch(new Request(url), x as any)).status,
        403,
      );
  }
});
test("48 • conta, chave, confirmação, limite e D1 de produção independentes de QA", async (t) => {
  const { e, db } = isolated(t);
  let calls = 0;
  const send = async () => {
    calls++;
    throw Error("denied");
  };
  for (const bad of [
    { PROD_TAVILY_KEY_CAP: "31" },
    { PROD_ACCESS_AUTH_ENABLED: "false" },
    { PROD_TAVILY_ENABLED: "false", TAVILY_QA_ENABLED: "true" },
    { PROD_TAVILY_ACCOUNT_ATTESTATION: "" },
    { PROD_TAVILY_RESEARCHER_CHECKED_AT: "" },
    { PROD_TAVILY_API_KEY: "", TAVILY_API_KEY: e.PROD_TAVILY_API_KEY },
    { PROD_DATABASE_PIN: "b".repeat(64) },
  ]) {
    assert.ok(!(await pilot({ ...e, ...bad }, basic, true, send)).ok);
  }
  assert.ok(!(await pilot(e, basic, false, send)).ok);
  db.exec("INSERT INTO records VALUES('qa/test','null')");
  assert.ok(!(await pilot(e, basic, true, send)).ok);
  assert.equal(calls, 0);
});
test("48 • sem recibo oficial, consumo N/D, bloqueio permanente mesmo com nova chave", async (t) => {
  const { e } = isolated(t);
  let calls = 0;
  const send = async () => {
    calls++;
    return Response.json({ results: [] });
  };
  assert.equal((await pilot(e, basic, true, send)).status, 409);
  assert.equal(
    (
      await pilot(
        { ...e, PROD_TAVILY_API_KEY: "tvly-" + randomUUID() },
        basic,
        true,
        send,
      )
    ).status,
    409,
  );
  const receipt = await pilotStatus(e);
  assert.equal(receipt.phase, "INCERTO");
  assert.equal(receipt.credits, null);
  assert.equal(calls, 1);
});
test("48 • Gubo comercial restrita a duas leituras, concorrência e origem sem prova de saldo", async (t) => {
  const { e } = isolated(t);
  const lab = guboTransport(e.PROD_GUBO_CATALOG_KEY, {
    mode: "producao",
    scopes: ["catalogo:ler"],
  });
  const send: typeof fetch = async (u, o) => {
    assert.equal(o?.method, "GET");
    assert.equal(o?.redirect, "error");
    const res = await lab.mock(new Request(u, o));
    res.headers.set("Gubo-Modo", "producao");
    return res;
  };
  const pair = await Promise.all([
    officialCatalog(e, cmd, true, send),
    officialCatalog(e, { ...cmd, id: randomUUID() }, true, send),
  ]);
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual(lab.calls, ["/conexao", "/catalogo/variantes?limite=10"]);
  const s = await officialCatalogStatus(e);
  assert.equal(s.variants?.[0].stock, null);
  assert.equal(s.variants?.[0].approved, false);
  assert.doesNotMatch(JSON.stringify(s), /PRIVATE|gubo_live|@/);
});
test("48 • Gubo comercial rejeita teste, carteira, escopo ampliado, modo ambíguo e pausa entre GETs", async (t) => {
  for (const fault of [
    "gate",
    "key",
    "owner",
    "url",
    "header",
    "scope",
    "mode",
    "paused",
  ]) {
    const { e, db } = isolated(t);
    if (fault === "gate") e.PROD_GUBO_CATALOG_ENABLED = "false";
    if (fault === "key") e.PROD_GUBO_CATALOG_KEY = "gubo_test_" + randomUUID();
    const lab = guboTransport(e.PROD_GUBO_CATALOG_KEY, {
      mode: fault === "mode" ? "teste" : "producao",
      scopes:
        fault === "scope" ? ["catalogo:ler", "carteira:ler"] : ["catalogo:ler"],
    });
    const send: typeof fetch = async (u, o) => {
      const r = await lab.mock(new Request(u, o));
      if (fault !== "header") r.headers.set("Gubo-Modo", "producao");
      if (fault === "paused")
        db.exec(
          "UPDATE records SET value=json_set(value,'$.paused',json('true')) WHERE name='control'",
        );
      return r;
    };
    const b =
      fault === "url" ? { ...cmd, url: "https://example.invalid" } : cmd;
    assert.equal(
      (await officialCatalog(e, b, fault !== "owner", send)).status,
      409,
    );
    assert.deepEqual(
      lab.calls,
      ["gate", "key", "owner", "url"].includes(fault) ? [] : ["/conexao"],
    );
  }
});

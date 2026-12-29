import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";
import { sandbox } from "./agent-db.ts";
import { syncState, runShop } from "../src/shop-sync.ts";
import { shopStatus } from "../src/shop-store.ts";
import { access, scopes } from "../src/shopify.ts";
import { laboratory } from "../src/policy.ts";
import { repo } from "../src/db.ts";
import {
  handle,
  grants,
  choices,
  planSchema,
  validTool,
} from "../src/agents/tools.ts";
import { supported } from "../src/agents/answer.ts";

function local() {
  const { db, env } = sandbox();
  return {
    db,
    e: {
      ...env,
      AGENT_ENV: "qa",
      SHOP_DOMAIN: "isolated.myshopify.com",
      SHOP_TOKEN: randomUUID(),
      SHOP_TOKEN_EXPIRES_AT: new Date(Date.now() + 3600000).toISOString(),
      SHOP_READ_ENABLED: "true",
      SHOP_ROTATED: "true",
      SHOP_SCOPE_CONFIRMED: "true",
    },
  };
}
test("05B.11 • 0010 aditiva, arquivo não promove confiança e rollback local preserva histórico", () => {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i < 10; i++)
    db.exec(readFileSync("migrations/000" + i + ".sql", "utf8"));
  db.exec(
    "INSERT INTO tasks(id,run,actor,result) VALUES('legacy','old','APOLLO','canary'); BEGIN",
  );
  db.exec(readFileSync("migrations/0010.sql", "utf8"));
  assert.equal(
    db.prepare("SELECT input_policy FROM tasks").get()!.input_policy,
    null,
  );
  assert.throws(() => db.exec("UPDATE tasks SET input_policy='trusted'"));
  db.exec("ROLLBACK");
  assert.equal(db.prepare("SELECT result FROM tasks").get()!.result, "canary");
  assert.throws(() => db.prepare("SELECT input_policy FROM tasks"));
  assert.equal(
    db.prepare("PRAGMA integrity_check").get()!.integrity_check,
    "ok",
  );
  db.close();
});
test("05B.11 • bundles do painel e Worker sem laboratório, seeds ou catálogos fictícios", async () => {
  const r = await build({
    entryPoints: ["src/main.tsx", "src/worker.ts"],
    format: "esm",
    outdir: "out",
    metafile: true,
    write: false,
    bundle: true,
    minify: true,
  });
  for (const o of r.outputFiles)
    assert.doesNotMatch(
      o.text,
      /base_demo|Pompilu|VINC·O|Véora|DEMO-SKU|DEMO-PROJECT/i,
    );
  for (const name of Object.keys(r.metafile.inputs))
    assert.doesNotMatch(
      name,
      /^(test\/|src\/(?:sim|commercial|marketing|studio)\/)/,
    );
});
test("05B.11 • isolamento dos dez perfis, inclusive em QA com dados importados marcados como verificados", async () => {
  const { db, e } = local();
  assert.equal(laboratory(e), false);
  assert.equal(laboratory({ AGENT_ENV: "fixture" }), false);
  await repo(e)
    .put("study/Produtos/1", [
      { verified: true, synthetic: false, title: "canary", price: 100 },
    ])
    .run();
  assert.deepEqual(await repo(e).load(["Produtos"]), { Produtos: [] });
  assert.equal(Object.keys(grants).length, 10);
  let count = 0;
  for (const [actor, list] of Object.entries(grants))
    for (const name of list)
      for (const subject of choices[name]) {
        const t = {
          actor,
          kind: name + ":" + subject,
          input_policy: "live-v1",
          run: randomUUID(),
        };
        const v = await handle(e, t, {
          name,
          call_id: "offline",
          type: "function_call",
          arguments: JSON.stringify({ subject }),
        });
        assert.doesNotMatch(JSON.stringify(v), /canary|base_demo/);
        if (name === "evidence" || name === "economics") {
          assert.equal(v.date, null);
          assert.equal(
            supported(
              { ...t, evidence: v },
              "A margem é positiva.",
              "sem_prova",
            ),
            false,
          );
          assert.equal(
            supported(
              { ...t, evidence: v },
              "Há vendas confirmadas.",
              "sem_prova",
            ),
            false,
          );
          assert.equal(
            supported(
              { ...t, evidence: v },
              "Sem dados verificados.",
              "referencia",
            ),
            false,
          );
          assert.equal(
            supported(
              { ...t, evidence: v },
              name === "economics"
                ? "Não há base para calcular margem. Faltam custos e receita verificáveis."
                : actor === "ORION"
                  ? "A campanha é uma hipótese privada. Esta leitura não comprova demanda."
                  : "Sem dados verificados.",
              "sem_prova",
            ),
            true,
          );
        }
        count++;
      }
  assert.equal(count, 38);
  assert.equal(validTool("APOLLO", "economics", "base_demo"), false);
  assert.ok(!JSON.stringify(planSchema).includes("base_demo"));
  db.close();
});
test("05B.11 • leitura manual e sonda respeitam perfil, titular, pausa, configuração, validade, escopos, lock e cota", async () => {
  const { db, e } = local();
  let calls = 0;
  const deny = async () => {
    calls++;
    throw Error("egress");
  };
  for (const [patch, role, owner, code] of [
    [{}, "Leitura", true, "VIEWER"],
    [{}, "Admin", false, "OWNER"],
    [{ AGENT_ENV: "prod" }, "Admin", true, "ENV"],
    [{ SHOP_READ_ENABLED: "false" }, "Admin", true, "DISABLED"],
    [{ SHOP_ROTATED: "false" }, "Admin", true, "ROTATION"],
    [{ SHOP_SCOPE_CONFIRMED: "false" }, "Admin", true, "SCOPE"],
    [{ SHOP_TOKEN_EXPIRES_AT: "invalid" }, "Admin", true, "EXPIRED"],
    [{ SHOP_DOMAIN: "" }, "Admin", true, "SETUP"],
    [{}, "Admin", true, "PAUSED"],
    [{}, "Admin", true, "BUSY"],
    [{}, "Admin", true, "LIMIT"],
  ] as const) {
    db.exec(
      "UPDATE records SET value=json_set(value,'$.paused'," +
        Number(code === "PAUSED") +
        ") WHERE name='control'; DELETE FROM locks",
    );
    if (code === "BUSY")
      db.exec(
        "INSERT INTO locks VALUES('shop','operator'," +
          (Date.now() + 60000) +
          ")",
      );
    if (code === "LIMIT")
      db.exec("INSERT INTO quota VALUES('shop/'||date('now'),100)");
    for (const probe of [false, true]) {
      const body = probe
        ? { op: "probeShop", id: randomUUID(), page: 0 }
        : { actor: "Shopify", run: randomUUID(), page: 0 };
      const r = await runShop(
        { ...e, ...patch },
        body,
        probe,
        owner,
        role,
        deny,
      );
      assert.equal(((await r.json()) as any).code, code);
    }
  }
  assert.equal(calls, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM shop_runs").get()!.n, 0);
  assert.equal(
    db.prepare("SELECT count(*) n FROM activity WHERE status='Recusado'").get()!
      .n,
    22,
  );
  db.close();
});
test("05B.11 • retrato vazio confirmado, escopo parcial, rejeição de linhas ambíguas, lote aguardando", async () => {
  const { e, db } = local(),
    run = randomUUID(),
    now = Date.now();
  assert.equal(await shopStatus(e), null);
  db.prepare(
    "INSERT INTO shop_runs(store,run,version,started,finished,watermark,stage,state,policy,pages,points,lease) VALUES(?,?,'2026-10',?,?,0,'verify','complete',?,5,39,?)",
  ).run(
    e.SHOP_DOMAIN,
    run,
    now - 1000,
    now,
    JSON.stringify(access(scopes.slice(0, 2))),
    now + 60000,
  );
  db.prepare("INSERT INTO shop_active VALUES(?,?)").run(e.SHOP_DOMAIN, run);
  const s = await shopStatus(e);
  assert.deepEqual(s?.totals, {
    products: 0,
    variants: 0,
    levels: null,
    locations: null,
  });
  assert.equal((await syncState(e, true, "Admin", {}, s)).allowed, true);
  db.exec("UPDATE shop_runs SET state='open'");
  const w = await syncState(e, true, "Admin", {}, await shopStatus(e));
  assert.ok(w.codes.includes("BUSY"));
  db.exec("UPDATE shop_runs SET state='complete'");
  db.prepare("INSERT INTO shop_rows VALUES(?,?,'products','a',?)").run(
    e.SHOP_DOMAIN,
    run,
    JSON.stringify({ id: "a", synthetic: true }),
  );
  assert.equal((await shopStatus(e))?.totals, null);
  db.exec(
    "DELETE FROM shop_rows;UPDATE shop_runs SET policy=json_set(policy,'$.synthetic',0)",
  );
  assert.equal((await shopStatus(e))?.run, undefined);
  db.close();
});
test("05B.11 • falhas HTTP e GraphQL por transporte injetado, sem corpo, retry ou promoção", async () => {
  for (const [status, expected] of [
    [403, "Shopify HTTP 403"],
    [200, "GraphQL incompleto"],
  ] as const) {
    const { e, db } = local();
    let calls = 0;
    const r = await runShop(
      e,
      { actor: "Shopify", run: randomUUID(), page: 0 },
      false,
      true,
      "Admin",
      async () => {
        calls++;
        return Response.json(
          { errors: [{ message: "canary" }] },
          { status, headers: { "x-shopify-api-version": "2026-10" } },
        );
      },
    );
    assert.equal(r.status, 409);
    assert.equal(((await r.json()) as any).error, expected);
    const s = await shopStatus(e);
    assert.equal(s?.last?.error, expected);
    assert.equal(s?.totals, null);
    assert.doesNotMatch(
      JSON.stringify(db.prepare("SELECT * FROM activity").all()),
      /canary/,
    );
    assert.equal(calls, 1);
    db.close();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";
import {
  commercialEmpty,
  officialPage,
  officialPages,
} from "../src/production-view.ts";

const fictitiousMarker =
  /base_demo|Pompilu|VINC[·.]O|Véora|DEMO-SKU|DEMO-PROJECT|Fixture interceptada|exemplo sintético|Carregar exemplo/i;
const containsFiction = (value: unknown) =>
  fictitiousMarker.test(
    typeof value === "string" ? value : (JSON.stringify(value) ?? ""),
  );

test("8.10 • páginas oficiais ficam no conjunto permitido e o restante volta à visão geral", () => {
  assert.deepEqual([...officialPages], [0, 1, 10, 14, 15, 20]);
  for (const page of officialPages) assert.equal(officialPage(page), page);
  for (const page of [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 16, 17, 18, 19, 21, 22])
    assert.equal(officialPage(page), 0);
});

test("8.10 • indicadores comerciais de produção são N/D explícito, sem totais inventados", () => {
  const empty = commercialEmpty();
  assert.equal(empty.empty, true);
  assert.equal(empty.orders, null);
  assert.equal(empty.revenueCents, null);
  assert.equal(empty.marginCents, null);
  assert.equal(empty.profitCents, null);
  assert.match(empty.reason, /N\/D/);
  assert.equal(containsFiction(empty), false);
  assert.equal(containsFiction({ sku: "DEMO-SKU", title: "Pompilu" }), true);
  assert.equal(containsFiction("Carregar exemplo sintético"), true);
});

test("8.10 • migrações novas não semeiam catálogo, pedido, demo ou estudo comercial", () => {
  const db = new DatabaseSync(":memory:");
  for (let i = 1; i <= 18; i++)
    db.exec(readFileSync("migrations/" + String(i).padStart(4, "0") + ".sql", "utf8"));
  for (const table of [
    "shop_runs",
    "shop_rows",
    "shop_pages",
    "shop_active",
    "demo_runs",
    "demo_events",
    "demo_lines",
    "demo_rejections",
    "product_decisions",
    "sku_journal",
    "supplier_checks",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()!.n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM suppliers").get()!.n, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM supplier_skus").get()!.n, 3);
  assert.equal(
    db.prepare("SELECT count(*) n FROM records WHERE name LIKE 'study/%'").get()!
      .n,
    0,
  );
  const dump = db
    .prepare("SELECT name, value FROM records")
    .all()
    .map((row) => JSON.stringify(row))
    .join("\n");
  assert.equal(containsFiction(dump), false);
  db.close();
});

test("8.10 • painel oficial restringe navegação e o Worker declara estado comercial vazio", () => {
  const ui = readFileSync("src/main.tsx", "utf8");
  const worker = readFileSync("src/worker.ts", "utf8");
  const official = readFileSync("src/official.ts", "utf8");
  assert.match(ui, /officialPage/);
  assert.match(ui, /state\.commercial\?\.reason/);
  assert.match(worker, /commercial: official \? await productionOrdersSummary\(e\) : undefined/);
  assert.match(
    worker,
    /\["\/api\/state", "\/api\/engine", "\/api\/procedures"\]/,
  );
  assert.match(
    worker,
    /\["\/api\/login", "\/api\/logout", "\/api\/control", "\/api\/engine", "\/api\/procedures"\]/,
  );
  assert.match(official, /async scheduled/);
  assert.equal(containsFiction(ui), false);
});

test("8.10 • bundles oficiais do painel e da entrada de produção sem marcadores fictícios", async () => {
  const r = await build({
    entryPoints: ["src/main.tsx", "src/official.ts"],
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
  const hub = readFileSync("src/Hub.tsx", "utf8");
  assert.match(hub, /if \(s\.official\)\s+return \(\s*<OfficialResearch/);
  assert.ok(hub.indexOf("if (s.official)") < hub.indexOf("Fixture interceptada"));
});

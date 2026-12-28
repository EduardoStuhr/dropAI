import test from "node:test";
import assert from "node:assert/strict";
import {
  calendar,
  angles,
  scenes,
  version,
  experiment,
  assetFormat,
  formats,
} from "../src/marketing/plan.ts";
import { flags, audit, references } from "../src/marketing/audit.ts";
import { briefs } from "../src/marketing/jobs.ts";
import {
  forecast,
  budgets,
  assumptions,
  samples,
  normalize,
  type Simulation,
} from "../src/marketing/finance.ts";
import { letters } from "../src/studio/model.ts";
import { people } from "../src/team.ts";

test("008A • calendário completo e vínculos sem colisões", () => {
  assert.equal(calendar.length, 90);
  for (const k of ["id", "script", "asset"] as const)
    assert.equal(new Set(calendar.map((x) => x[k])).size, 90);
  for (const b of letters) {
    const rows = calendar.filter((x) => x.brand === b);
    assert.deepEqual(
      rows.map((x) => x.day),
      Array.from({ length: 30 }, (_, i) => i + 1),
    );
    assert.equal(new Set(rows.map((x) => x.channel)).size, 4);
    assert.equal(new Set(rows.map((x) => x.format)).size, 8);
    assert.deepEqual(
      [
        ...new Set(
          rows
            .filter((x) => x.channel === "TikTok")
            .map((x) => scenes(x)[3].end),
        ),
      ].sort((a, b) => a - b),
      [15, 30, 45, 60],
    );
    for (const product of ["mala", "cabos", "rolo"])
      assert.equal(
        new Set(
          rows.filter((x) => x.product.slug === product).map((x) => x.format),
        ).size,
        8,
      );
    for (const p of ["mala", "cabos", "rolo"])
      assert.equal(
        new Set(rows.filter((y) => y.product.slug === p).map((y) => y.title))
          .size,
        3,
      );
    for (const x of rows) {
      assert.ok(
        x.synthetic &&
          x.version === version &&
          x.product.publishable === false &&
          !x.canPublish &&
          budgets.includes(x.budget),
      );
      assert.ok(
        x.caption.includes(x.cta) && formats.includes(assetFormat(x.format)),
      );
    }
  }
});
test("008A • cenas contínuas, ideia, teste de variável única e ausência de resultado", () => {
  assert.equal(angles.length, 9);
  assert.deepEqual([...new Set(angles.map((a) => a[7]))], [15, 30, 45, 60]);
  for (const x of calendar) {
    const shots = scenes(x),
      ab = experiment(x);
    assert.equal(shots[3].end, angles[x.idea][7]);
    shots.forEach((s, i) => {
      assert.equal(s.start, i ? shots[i - 1].end : 0);
      assert.ok(
        s.end > s.start && s.direction && s.cut && s.voice && s.text && s.frame,
      );
    });
    assert.equal(ab.variable, "Título de abertura");
    assert.notEqual(ab.a, ab.b);
    assert.ok(!ab.winner && !ab.result && ab.metric === x.metric);
  }
});
test("008A • sete saídas determinísticas com memória e referências dos dez perfis", () => {
  assert.equal(people.length, 10);
  for (const x of calendar.slice(0, 9)) {
    const rows = briefs(x);
    assert.deepEqual(rows, briefs(x));
    assert.deepEqual(
      rows.map((r) => r.actor),
      ["ATLAS", "ORION", "PIXEL", "VISION", "APOLLO", "SENTINEL", "NEXUS"],
    );
    rows.forEach((r, i) => {
      assert.ok(people.includes(r.actor) && r.answer && r.output);
      assert.equal(r.provenance.upstream.length, i);
    });
  }
});
test("008A • SENTINEL distingue sinais de prova e bloqueia sem licença ou aviso", () => {
  const x = calendar[0];
  assert.equal(references.length, 3);
  for (const text of [
    "eu testei",
    "5 estrelas",
    "compre grátis",
    "só hoje",
    "últimas unidades",
    "elimina pelos",
    "100% garantido",
    "10 cm",
    "parceria oficial",
    "email",
    "@exemplo",
    "(00) 00000-0000",
  ]) {
    assert.ok(flags(text).length, text);
    assert.ok(!audit({ ...x, caption: text }).draftEligible);
  }
  for (const field of ["credit", "disclosure", "version"])
    assert.ok(!audit({ ...x, [field]: "" }, true).draftEligible);
  for (const y of calendar) {
    assert.deepEqual(audit(y).issues, []);
    assert.equal(audit(y, true).canPublish, false);
    assert.ok(audit(y, true).blockers.includes("Sem evidência comercial"));
    assert.ok(audit(y).blockers.includes("Sem revisão válida do rascunho"));
  }
});
test("008A • agregados sintéticos únicos por fonte/data/id e falha fechada", () => {
  assert.deepEqual(normalize([...samples, ...samples]), samples);
  assert.equal(
    normalize([...samples, { ...samples[0], day: "2026-12-02" }]).length,
    5,
  );
  for (const bad of [
    { day: "2026-02-29" },
    { day: "2026-2-1" },
    { unit: "BRL" },
    { value: 2.5 },
    { value: -1 },
    { value: 999 },
    { synthetic: false },
    { user: "x" },
    { source: "GA4" },
  ])
    assert.throws(() =>
      normalize([
        samples[0],
        { ...samples[0], ...bad } as (typeof samples)[number],
      ]),
    );
});
const s: Simulation = {
  cpm: 2000,
  ctr: 200,
  cvr: 500,
  price: 10000,
  acquisition: 2000,
  freight: 500,
  pack: 100,
  processing: 100,
  duty: 0,
  reverse: 500,
  loss: 100,
  returns: 1000,
  salesTax: 1000,
  payment: 300,
  platform: 100,
  other: 200,
  fixed: 10000,
  profitTax: 1000,
};
test("008A • oráculo manual, devolução, impostos, caixa e mídia exatamente uma vez", () => {
  // R$ 300 / R$ 20 por mil = 15.000 impressões, 300 cliques, 15 pedidos.
  // R$ 90 líquidos menos R$ 40,60 entregues e R$ 2 de aquisição adicional.
  assert.deepEqual(forecast(30000, s), {
    budget: 30000,
    day: 1000,
    impressions: 15000,
    clicks: 300,
    orders: 15,
    cpm: 2000,
    ctr: 200,
    cvr: 500,
    cpc: 100,
    cac: 2200,
    roas: 450,
    gross: 150000,
    net: 135000,
    contribution: 71100,
    after: 41100,
    operating: 31100,
    tax: 3110,
    result: 27990,
    cash: 107010,
    breakEven: 9,
    breakRoas: 270,
    maxSpend: 61100,
  });
});
test("008A • zero compra ainda consome mídia, ausência bloqueia, divisão indefinida e prejuízo", () => {
  const z = forecast(50000, { ...s, ctr: 0 })!;
  assert.equal(z.cpc, null);
  assert.equal(z.cac, null);
  assert.equal(z.roas, 0);
  assert.equal(z.result, -60000);
  assert.equal(z.cash, 60000);
  assert.equal(z.day, 1667);
  assert.equal(forecast(30000, { ...s, cvr: 0 })!.cpc, 100);
  assert.equal(forecast(30000, { ...s, price: 0 })!.breakEven, null);
  assert.equal(forecast(30000, { ...s, price: 1, returns: 5000 })!.net, 0);
  for (const k of Object.keys(s))
    assert.equal(forecast(30000, { ...s, [k]: null }), null);
  for (const invalid of [
    { cpm: 0 },
    { cpm: 1000001 },
    { cvr: 10001 },
    { ctr: -1 },
    { price: 1.1 },
    { returns: NaN },
    { fixed: Infinity },
  ])
    assert.equal(forecast(30000, { ...s, ...invalid }), null);
  assert.equal(forecast(0, s), null);
});
test("008A • limites inteiros e matriz orçada, oráculo por conservação de caixa", () => {
  for (const b of budgets)
    for (const i of [0, 1, 2]) {
      const m = forecast(b, assumptions(i))!;
      assert.equal(m.net - m.cash, m.result);
      assert.equal(m.contribution - b, m.after);
    }
  const max = forecast(500000, {
    ...s,
    cpm: 100,
    ctr: 10000,
    cvr: 10000,
    price: 100000000,
  })!;
  assert.equal(max.orders, 5000000);
  assert.ok(
    Object.values(max).every((n) => n === null || Number.isSafeInteger(n)),
  );
});

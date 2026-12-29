import { demos } from "../src/marketing/scenarios.ts";
// Synthetic oracles. Nothing in this file is a supplier quotation, sale or authorization.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  calculate,
  keys,
  rates,
  readValue,
  sensitivity,
  volumes,
  type Inputs,
} from "../src/economics.ts";
import {
  historical,
  assess,
  axes,
  briefs,
  combo,
  dossier,
  reconcile,
  weights,
  type Review,
} from "../src/assessment.ts";
import {
  products,
  observations,
  consulted,
  checks,
  roadblocks,
  type Fact,
} from "../src/research.ts";

const day = consulted;
const fixture: Fact = {
  ...observations[0],
  source: "TEST",
  url: "https://example.invalid/test",
  product: "mala",
  variant: products[0].variant,
  id: "TEST",
  value: 1500,
  category: "simulado",
  author: "TEST",
  condition: "TEST",
  note: "TEST",
};
test("Referências públicas • dados versionados, sem receita ou cotações presumidas", () => {
  const a = reconcile(observations, day);
  assert.deepEqual([a.invalid, a.conflicts, a.duplicates], [[], [], []]);
  for (const [_, url] of [...checks, ...roadblocks])
    assert.equal(new URL(url).protocol, "https:");
  for (const p of products) {
    const d = dossier(p.id, day);
    assert.ok(d.market.length > 0);
    assert.ok(
      d.market.every(
        (f) =>
          !!f.url &&
          f.consulted === day &&
          f.kind === "varejo" &&
          f.currency === "BRL",
      ),
    );
    assert.equal(d.score, null);
    assert.equal(d.finance.result, null);
    assert.equal(d.eligible, false);
    assert.ok(
      d.supply.every(
        (s) =>
          !s.approved &&
          s.cost === null &&
          s.freight === null &&
          s.api === null,
      ),
    );
    assert.equal(briefs(d).length, 6);
  }
  assert.equal(
    dossier("rolo", day).market.some((f) => f.id === "R2"),
    false,
  );
  assert.equal(
    dossier("cabos", day).market.some((f) => f.currency === "USD"),
    false,
  );
  assert.throws(() => dossier("unknown", day));
});
test("Ausência, URL inválida, datas incoerentes e envelhecimento", () => {
  const bad = [
    { url: null },
    { url: "http://example.invalid" },
    { url: "javascript:alert(1)" },
    { consulted: "2026-02-29" },
    { published: "2027-01-01" },
    { consulted: "2027-01-01" },
    { value: -1 },
    { upper: 1 },
    { currency: null },
    { version: 0 },
  ];
  for (const delta of bad)
    assert.deepEqual(reconcile([{ ...fixture, ...delta }], day).invalid, [
      "TEST",
    ]);
  assert.throws(() => reconcile([], "invalid"));
  assert.equal(reconcile([fixture], "2027-01-27").records[0].stale, false);
  assert.equal(reconcile([fixture], "2027-01-28").records[0].stale, true);
  assert.equal(dossier("mala", "2027-01-28").range, null);
});
test("Deduplicação canônica preserva variantes e acusa valores contraditórios", () => {
  const a = reconcile(
    [
      fixture,
      { ...fixture, id: "D", url: fixture.url + "?utm_source=test#top" },
      { ...fixture, id: "Y", variant: "TEST-2" },
      { ...fixture, id: "X", value: 7 },
    ],
    day,
  );
  assert.equal(a.records.length, 2);
  assert.deepEqual(a.duplicates, ["D"]);
  assert.deepEqual(a.conflicts, ["X", "TEST"]);
  assert.equal(
    reconcile(
      [
        fixture,
        { ...fixture, source: "outro", url: "https://example.invalid/other" },
      ],
      day,
    ).conflicts.length,
    1,
  );
});
test("Campos financeiros • zero explícito permitido, ausências e negativos bloqueados", () => {
  for (const k of keys) {
    for (const v of [undefined, null, Infinity, NaN, -1, 0.2, 100000001])
      assert.equal(calculate({ ...demos.Base, [k]: v }, 100).result, null);
  }
  for (const n of [-1, 0, 1.2, 1001])
    assert.throws(() => calculate(demos.Base, n));
  assert.equal(readValue("returns", "3,75"), 375);
  assert.equal(readValue("returns", "100.01"), null);
  assert.equal(readValue("price", "0"), 0);
  assert.equal(readValue("price", "1,01"), 101);
  for (const v of ["1.001", "-1", "1e2", ""])
    assert.equal(readValue("price", v), null);
});
test("Centavo • meios para cima, reserva e estorno sem contagem dupla", () => {
  const zeros = Object.fromEntries(keys.map((k) => [k, 0])) as Inputs;
  const r = calculate(
    { ...zeros, price: 101, returns: 5000, reverse: 3, loss: 9 },
    1,
  ).result!;
  assert.deepEqual(
    [r.refunds, r.revenue, r.reverse, r.reserve, r.delivered, r.net],
    [51, 50, 2, 5, 7, 43],
  );
  const z = calculate(zeros, 10).result!;
  assert.equal(z.roas100, null);
  assert.equal(z.payback100, null);
  assert.equal(z.breakEven, null);
  assert.equal(z.cac, 0);
  assert.equal(z.net, 0);
});
test("Um pedido, CAC máximo após fixos e ROAS com devolução integral", () => {
  const r = calculate({ ...demos.Base, returns: 10000 }, 1).result!;
  assert.equal(r.revenue, 0);
  assert.equal(r.roas100, 0);
  assert.equal(r.maxCac, null);
  assert.equal(r.breakEven, null);
  assert.equal(r.payback100, null);
  assert.equal(calculate({ ...demos.Base, ads: 0 }, 10).result!.roas100, null);
});
test("Base sintética de 100 pedidos • contribuição não é lucro", () => {
  const r = calculate(demos.Base, 100).result!;
  assert.deepEqual(
    [
      r.delivered,
      r.margin,
      r.contribution,
      r.monthlyContribution,
      r.operating,
      r.net,
      r.cac,
      r.roas100,
      r.maxCac,
      r.breakEven,
      r.working,
      r.payback100,
    ],
    [3565, 1185, 285, 28500, -1500, -1500, 900, 594, 885, 106, 238250, null],
  );
  assert.equal(calculate(demos.Base, 105).result!.net, -75);
  assert.equal(calculate(demos.Base, 106).result!.net, 210);
  assert.equal(calculate(demos.Otimista, 100).result!.payback100, 276);
});
test("Oráculo independente Python Decimal • 15 cenários e 20 casos fracionários", () => {
  const inputs = [
    ...Object.values(demos).flatMap((i) => volumes.map((n) => [i, n] as const)),
    ...Array.from(
      { length: 20 },
      (_, k) =>
        [
          {
            ...demos.Base,
            price: 8881 + k,
            returns: k * 101,
            profitTax: 1555,
            days: 7,
            ads: k * 31,
          },
          k * 39 + 10,
        ] as const,
    ),
  ];
  const oracle = JSON.parse(
    execFileSync(
      "python3",
      [
        "-c",
        `
import sys,json
from decimal import Decimal as D, ROUND_HALF_UP, ROUND_CEILING
def up(x):return int(x.to_integral_value(rounding=ROUND_CEILING))
def money(x):return int(x.quantize(D(1),rounding=ROUND_HALF_UP))
def calc(i,n):
 p=lambda x,k:money(D(x)*i[k]/10000)
 gross=i['price']
 net=gross-p(gross,'returns')
 cost=sum(i[k] for k in ('acquisition','freight','pack','processing','duty'))+p(net,'salesTax')+p(gross,'payment')+p(gross,'platform')+sum(p(i[k],'returns') for k in ('loss','reverse'))
 marketing=i['ads']+i['other']
 cash=(cost+marketing)*n+i['fixed']
 earnings=n*net-cash
 result=earnings-p(max(0,earnings),'profitTax')
 funding=up(D(cash)*i['days']/30)
 unit=net-cost-marketing
 return [cost,unit,earnings,result,funding,up(D(i['fixed'])/unit) if unit>0 else None,up(D(i['investment']+funding)*100/result) if result>0 else None,money(D(net)*100/i['ads']) if i['ads'] else None]
print(json.dumps([calc(i,n) for i,n in json.load(sys.stdin)]))
`,
      ],
      { input: JSON.stringify(inputs), encoding: "utf8" },
    ),
  );
  inputs.forEach(([i, n], index) => {
    const r = calculate(i, n).result!;
    assert.deepEqual(
      [
        r.delivered,
        r.contribution,
        r.operating,
        r.net,
        r.working,
        r.breakEven,
        r.payback100,
        r.roas100,
      ],
      oracle[index],
    );
  });
});
test("Sensibilidade sem elasticidade implícita, demais hipóteses fixas", () => {
  const all = sensitivity(demos.Base, 100);
  const delta = (k: string) =>
    all.find((s) => s.key === k && s.direction === 1)?.delta;
  assert.equal(delta("volume"), 285);
  assert.equal(delta("fixed"), -100);
  for (const k of ["freight", "ads", "acquisition"])
    assert.equal(delta(k), -10000);
  assert.equal(delta("payment"), -5000);
  assert.ok(delta("returns")! < 0 && delta("price")! > 0);
  assert.equal(sensitivity({ ...demos.Base, days: null }, 100).length, 0);
  assert.equal(sensitivity(demos.Base, 1000).at(-1)?.delta, null);
});
test("Combo • sem equivalência de rota, lote, moeda, item e data não há economia", () => {
  const f = (product: string, condition: string, value: number): Fact => ({
    ...fixture,
    product,
    condition,
    id: product + condition,
    variant: products.find((x) => x.id === product)?.variant ?? "Kit e estojo",
    kind: "custo",
    category: "cotação",
    state: "confirmado",
    confidence: "alta",
    basis: "centavos",
    value,
    route: "TEST-A",
    lot: "TEST-1",
  });
  const joint = f("mala+cabos", "freight", 550);
  const data = {
    goods: [f("mala", "acquisition", 1000), f("cabos", "acquisition", 700)] as [
      Fact,
      Fact,
    ],
    individual: [f("mala", "freight", 400), f("cabos", "freight", 300)] as [
      Fact,
      Fact,
    ],
    joint,
    route: "TEST-A",
    lot: "TEST-1",
  };
  const ok = combo(data, day);
  assert.deepEqual([ok.separate, ok.together, ok.saving], [2400, 2250, 150]);
  for (const field of [
    { value: null },
    { route: "X" },
    { currency: "USD" },
    { consulted: "2026-12-23" },
    { lot: "Y" },
    { variant: "X" },
    { category: "simulado" },
  ]) {
    assert.equal(
      combo({ ...data, joint: { ...joint, ...field } as Fact }, day).saving,
      null,
    );
  }
  assert.equal(combo({}, day).saving, null);
});
test("100 pontos não vencem simulação, custo ausente, conflito ou evidência antiga", () => {
  const x: Review = {
    inputs: {},
    points: {},
    sample: "amostra",
    validated: "validação",
  };
  const facts: Fact[] = [];
  const proof = (
    id: string,
    kind: Fact["kind"],
    value: number,
    basis: Fact["basis"],
  ) => {
    facts.push({
      ...fixture,
      id,
      kind,
      value,
      condition: id,
      basis,
      currency: basis === "centavos" ? "BRL" : null,
      category: "cotação",
      state: "confirmado",
      confidence: "alta",
    });
    return { id, value };
  };
  for (const k of axes)
    x.points[k] = proof(
      k,
      k === "Demanda" ? "demanda" : "atributo",
      weights[k],
      "pontos",
    );
  for (const k of keys)
    x.inputs[k] = proof(
      k,
      k === "price" ? "preço-alvo" : "custo",
      demos.Otimista[k]!,
      rates.includes(k) ? "pb" : k === "days" ? "dias" : "centavos",
    );
  proof("amostra", "atributo", 1, "parecer");
  proof("validação", "atributo", 1, "parecer");
  const run = (e: Fact[]) => assess("mala", fixture.variant, e, day, x);
  const alt = {
    ...facts.find((f) => f.id === "freight")!,
    url: "https://example.invalid/alt",
    id: "TEST-ALT",
    value: 22,
  };
  assert.equal(run([...facts, alt]).eligible, false);
  assert.equal(run(facts).score, 100);
  assert.equal(run(facts).eligible, true);
  assert.equal(
    run([...facts, { ...facts[0], value: 1, id: "TEST-X" }]).eligible,
    false,
  );
  for (const category of [
    "histórico",
    "simulado",
    "estimativa",
    "hipótese",
    "não verificado",
    "desatualizado",
  ] as const) {
    const r = run(
      facts.map((f) => (f.id === "freight" ? { ...f, category } : f)),
    );
    assert.equal(r.score, 100);
    assert.equal(r.eligible, false);
    assert.equal(r.finance.result, null);
  }
  assert.equal(run(facts.filter((f) => f.id !== "freight")).eligible, false);
  assert.equal(
    assess("mala", fixture.variant, facts, "2027-02-01", x).eligible,
    false,
  );
});

test("Histórico local • separa preço-alvo de preço observado e recusa duplicação", () => {
  const x = "mala|11|10,25;cabos|22|20,55";
  assert.deepEqual(historical(x), {
    mala: "10,25",
    malascore: "11",
    cabos: "20,55",
    cabosscore: "22",
  });
  for (const s of [
    x + ";" + x,
    "mala|101|2,00",
    "outro|12|2,00",
    "cabos|12|-2,00",
  ])
    assert.equal(historical(s), null);
  assert.equal(dossier("mala", day).inputs.price, null);
});

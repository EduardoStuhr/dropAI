import { calculate, keys, rates, type Inputs, type Key } from "./economics.ts";
import {
  observations,
  products,
  revision,
  consulted,
  sourcing,
  checks,
  roadblocks,
  type Fact,
} from "./research.ts";
const date = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
function validLink(s: string | null) {
  if (!s || !URL.canParse(s)) return false;
  const u = new URL(s);
  return u.protocol === "https:" && !u.username && !u.password;
}
export function reconcile(facts: Fact[], day: string) {
  if (!date(day)) throw Error("Data inválida");
  const unique = new Map<string, Fact>(),
    refs = new Map<string, string>();
  const conflicts = new Set<string>(),
    invalid: string[] = [],
    duplicates: string[] = [];
  for (const f of facts) {
    if (
      !f.id ||
      !f.source ||
      !f.author ||
      !f.variant ||
      !f.product ||
      !validLink(f.url) ||
      !Number.isSafeInteger(f.version) ||
      f.version < 1 ||
      !date(f.consulted) ||
      f.consulted > day ||
      (f.published !== null &&
        (!date(f.published) || f.published > f.consulted)) ||
      (f.value !== null &&
        (!Number.isSafeInteger(f.value) ||
          f.value < 0 ||
          (!f.currency && (!f.basis || f.basis === "centavos")))) ||
      (f.upper !== null &&
        (f.value === null ||
          !Number.isSafeInteger(f.upper) ||
          f.upper < f.value))
    ) {
      invalid.push(f.id);
      continue;
    }
    const url = new URL(f.url!);
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys()))
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    const key = JSON.stringify([
      f.product,
      f.variant,
      f.kind,
      url.href,
      f.consulted,
      f.condition,
    ]);
    const prev = unique.get(key),
      id = f.id + "@" + f.version;
    if (refs.has(id) && refs.get(id) !== key) conflicts.add(f.id);
    refs.set(id, key);
    if (prev) {
      const payload = ({ id, version, url, ...rest }: Fact) =>
        JSON.stringify(rest);
      if (payload(prev) !== payload(f)) {
        conflicts.add(f.id);
        conflicts.add(prev.id);
      } else duplicates.push(f.id);
    } else unique.set(key, f);
  }
  const records = Array.from(unique.values()).map((f) => ({
    ...f,
    stale:
      f.category === "desatualizado" ||
      Date.parse(day) - Date.parse(f.consulted) > 30 * 86400000,
  }));
  return { records, duplicates, conflicts: [...conflicts], invalid };
}
export const weights = {
  Demanda: 20,
  Margem: 20,
  Logística: 15,
  Diferenciação: 10,
  Fornecedor: 15,
  Devoluções: 8,
  Conformidade: 8,
  Automação: 4,
};
type Axis = keyof typeof weights;
export const axes = Object.keys(weights) as Axis[];
export type Proof = { id: string; value: number };
export type Review = {
  inputs: Partial<Record<Key, Proof>>;
  points: Partial<Record<Axis, Proof>>;
  sample?: string;
  validated?: string;
  rejected?: boolean;
};
export const stages = [
  "Candidato",
  "Em pesquisa",
  "Insuficiente",
  "Inviável",
  "Aguardando fornecedor",
  "Aguardando amostra",
  "Aguardando validação",
  "Recomendado para aprovação",
  "Rejeitado",
] as const;
// A reference must identify the exact product variant and kind. No public listing qualifies.
export function assess(
  product: string,
  variant: string,
  facts: Fact[],
  day: string,
  review: Review = { inputs: {}, points: {} },
) {
  const audit = reconcile(
    facts.filter((f) => f.product === product),
    day,
  );
  const eligible = audit.records.filter(
    (f) =>
      !f.stale &&
      f.variant === variant &&
      f.state === "confirmado" &&
      f.confidence === "alta" &&
      ["cotação", "público"].includes(f.category),
  );
  // Diverging attestations for the same required input must be resolved even across sources.
  const required = new Map<string, Fact>();
  for (const f of eligible) {
    if (f.kind === "varejo" || f.kind === "fornecimento") continue;
    const key = JSON.stringify([f.kind, f.condition]),
      prior = required.get(key);
    if (
      prior &&
      (prior.value !== f.value ||
        prior.basis !== f.basis ||
        prior.currency !== f.currency ||
        prior.upper !== f.upper)
    )
      audit.conflicts.push(prior.id, f.id);
    required.set(key, f);
  }
  const find = (
    id: string | undefined,
    kind: Fact["kind"],
    condition: string,
  ) =>
    eligible.find(
      (f) => f.id === id && f.kind === kind && f.condition === condition,
    );
  const inputs = {} as Inputs;
  for (const k of keys) {
    const ref = review.inputs[k],
      f = find(ref?.id, k === "price" ? "preço-alvo" : "custo", k);
    const basis = rates.includes(k) ? "pb" : k === "days" ? "dias" : "centavos";
    inputs[k] =
      ref &&
      f &&
      f.basis === basis &&
      f.currency === (basis === "centavos" ? "BRL" : null) &&
      f.upper === null &&
      f.value === ref.value
        ? ref.value
        : null;
  }
  const finance = calculate(inputs, 100);
  const scores = axes.map((axis) => {
    const p = review.points[axis],
      f = find(p?.id, axis === "Demanda" ? "demanda" : "atributo", axis);
    const points =
      p &&
      f &&
      f.basis === "pontos" &&
      f.currency === null &&
      Number.isInteger(p.value) &&
      p.value >= 0 &&
      p.value <= weights[axis] &&
      p.value === f.value
        ? p.value
        : null;
    return { axis, points, max: weights[axis] };
  });
  const score = scores.some((s) => s.points === null)
    ? null
    : scores.reduce((a, b) => a + b.points!, 0);
  const blockers: string[] = [];
  const inconsistent = !!(audit.conflicts.length || audit.invalid.length);
  if (inconsistent) blockers.push("Evidências contraditórias ou inválidas");
  if (!audit.records.some((r) => !r.stale))
    blockers.push("Sem referência recente");
  if (finance.missing.length)
    blockers.push("Premissas financeiras sem confirmação");
  if (finance.result && finance.result.net <= 0)
    blockers.push("Resultado não positivo em 100 pedidos");
  for (const s of scores)
    if (s.points === null || s.points === 0)
      blockers.push(s.axis + " sem validação suficiente");
  const sample = find(review.sample, "atributo", "amostra"),
    validated = find(review.validated, "atributo", "validação");
  if (sample?.basis !== "parecer" || sample.value !== 1)
    blockers.push("Amostra pendente");
  if (validated?.basis !== "parecer" || validated.value !== 1)
    blockers.push("Validação humana pendente");
  if (score !== null && score < 75) blockers.push("Pontuação inferior a 75");
  const status = review.rejected
    ? stages[8]
    : !facts.length
      ? stages[0]
      : inconsistent
        ? stages[2]
        : !audit.records.length
          ? stages[1]
          : finance.result && finance.result.net <= 0
            ? stages[3]
            : !scores.find((s) => s.axis === "Fornecedor")?.points
              ? stages[4]
              : finance.missing.length || score === null
                ? stages[2]
                : !sample
                  ? stages[5]
                  : blockers.length
                    ? stages[6]
                    : stages[7];
  const costs = keys.map((k) => ({
    key: k,
    source: review.inputs[k]?.id ?? null,
    status:
      inputs[k] !== null
        ? "confirmado"
        : audit.records.some(
              (f) =>
                f.kind === "custo" &&
                f.condition === k &&
                f.variant === variant &&
                !f.stale &&
                f.category === "estimativa",
            )
          ? "estimado"
          : "desconhecido",
  }));
  return {
    audit,
    inputs,
    costs,
    finance,
    scores,
    score,
    status,
    blockers,
    eligible: !blockers.length && status === stages[7],
  };
}
export function dossier(id: string, day: string) {
  const product = products.find((p) => p.id === id);
  if (!product) throw Error("Produto desconhecido");
  const a = assess(id, product.variant, observations, day);
  const market = a.audit.records.filter(
    (f) =>
      f.kind === "varejo" &&
      f.category === "público" &&
      f.state !== "pendente" &&
      !f.stale &&
      f.currency === "BRL" &&
      f.value !== null &&
      !a.audit.conflicts.includes(f.id),
  );
  const range = market.length
    ? [
        Math.min(...market.map((f) => f.value!)),
        Math.max(...market.map((f) => f.upper ?? f.value!)),
      ]
    : null;
  return { ...a, product, market, range, supply: sourcing(id), revision, day };
}
export type Dossier = ReturnType<typeof dossier>;
type Shipment = {
  route: string;
  lot: string;
  goods: [Fact, Fact];
  individual: [Fact, Fact];
  joint: Fact;
};
export function combo(e: Partial<Shipment>, day: string) {
  function amount(f: Fact | undefined, product: string, condition: string) {
    if (
      !f ||
      !e.route ||
      !e.lot ||
      f.route !== e.route ||
      f.lot !== e.lot ||
      f.basis !== "centavos" ||
      f.variant !==
        (products.find((p) => p.id === product)?.variant ?? "Kit e estojo") ||
      f.product !== product ||
      f.condition !== condition ||
      f.kind !== "custo" ||
      f.currency !== "BRL" ||
      f.category !== "cotação" ||
      f.state !== "confirmado" ||
      f.upper !== null ||
      f.confidence !== "alta"
    )
      return null;
    const r = reconcile([f], day).records[0];
    return r && !r.stale ? r.value : null;
  }
  const items = ["mala", "cabos"];
  const goods = items.map((p, i) => amount(e.goods?.[i], p, "acquisition"));
  const freight = items.map((p, i) => amount(e.individual?.[i], p, "freight"));
  const joint = amount(e.joint, "mala+cabos", "freight");
  const sum = (xs: (number | null)[]) =>
    xs.every((x): x is number => x !== null)
      ? xs.reduce((a, b) => a + b, 0)
      : null;
  const refs = [...(e.goods ?? []), ...(e.individual ?? []), e.joint].filter(
    (x): x is Fact => !!x,
  );
  const coherent =
    new Set(refs.map((f) => f.consulted)).size <= 1 &&
    new Set(refs.map((f) => f.id)).size === refs.length;
  const separate = coherent ? sum([...goods, ...freight]) : null,
    together = coherent ? sum([...goods, joint]) : null;
  return {
    goods,
    freight,
    joint,
    separate,
    together,
    saving: separate === null || together === null ? null : separate - together,
  };
}
export function briefs(d: Dossier) {
  const supply = d.supply.map((s) => ({
    name: s.name,
    role: s.role,
    variant: s.variant,
    listing: s.listing?.id,
    cost: s.cost,
    freight: s.freight,
    note: s.note,
  }));
  const facts = d.audit.records;
  const tasks: [string, string, unknown[]][] = [
    [
      "ATLAS",
      facts.length +
        " referências documentais. Demanda e reclamações sem validação.",
      facts,
    ],
    [
      "MERCURY",
      d.market.length +
        " ofertas de varejo comparáveis por categoria. Exigir equivalência antes de precificar.",
      d.market.map((f) => ({
        id: f.id,
        centavos: f.value,
        até: f.upper,
        condição: f.condition,
      })),
    ],
    [
      "TITAN",
      d.supply.filter((s) => s.listing).length +
        " referências de preço de origem. Sem fornecedor homologado ou frete comprovado.",
      supply,
    ],
    [
      "APOLLO",
      d.finance.result
        ? "Cálculo condicionado às premissas revisadas."
        : d.finance.missing.length +
          " premissas financeiras pendentes. Sem projeção definitiva.",
      d.finance.result ? [d.finance.result] : d.costs,
    ],
    [
      "SENTINEL",
      d.product.risk,
      [
        ...d.blockers,
        ...d.audit.conflicts,
        ...d.audit.invalid,
        ...d.audit.records
          .filter((r) => r.stale)
          .map((r) => "Desatualizado • " + r.id),
      ],
    ],
    [
      "NEXUS",
      d.status +
        " • " +
        (d.eligible
          ? "Submeter a revisão documental."
          : "Priorizar documentação de custo e demanda antes de uma decisão."),
      d.blockers,
    ],
  ];
  return tasks.map(([actor, answer, items], i) => ({
    actor,
    answer,
    items,
    origin: "Pesquisa documental • " + revision,
    sources: [
      ...facts.map((f) => ({
        url: f.url,
        confidence: f.confidence,
        date: f.consulted,
      })),
      ...(actor === "SENTINEL"
        ? checks
        : actor === "TITAN"
          ? d.supply.filter((x) => x.url).map((x) => [x.name, x.url])
          : actor === "ATLAS"
            ? roadblocks
            : []
      ).map((row) => ({
        url: row[1],
        confidence: "Revisar aplicabilidade",
        date: consulted,
      })),
    ],
    provenance: {
      purpose: d.product.name,
      base: { origin: "importado", observedAt: consulted },
      analysis: { origin: "estimado" },
      shop: { origin: "indisponível", limitation: "Sem consulta comercial." },
      restriction: "Sem aprovação de fornecedor ou operação.",
      connectors: [],
      upstream: tasks
        .slice(0, i)
        .map(([actor]) => ({ actor, origin: "estimado" })),
    },
  }));
}

// Optional private brief. The caller holds the values in component state only.
export function historical(text: string) {
  const fields: Record<string, string> = {};
  for (const row of text.trim().split(";")) {
    const [id, rating, price, ...extra] = row.trim().split("|");
    if (
      extra.length ||
      !products.some((p) => p.id === id) ||
      Object.hasOwn(fields, id) ||
      !/^([0-9]{1,2}|100)$/.test(rating) ||
      !/^\d{1,6}[,.]\d{2}$/.test(price)
    )
      return null;
    fields[id] = price;
    fields[id + "score"] = rating;
  }
  return fields;
}

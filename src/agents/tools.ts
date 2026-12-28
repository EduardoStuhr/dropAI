import { people } from "../team.ts";
import { dossier } from "../assessment.ts";
import { calculate, demos } from "../economics.ts";
import { repo } from "../db.ts";
import { shopRows, shopStatus } from "../shop-store.ts";
import type { Shop } from "../shopify.ts";
import { cachedCJ, publicCJ } from "../cj.ts";
import type { Row } from "../core.ts";
import { risky } from "../provider.ts";

export const grants: Record<string, string[]> = {
  NEXUS: ["trace", "evidence"],
  ATLAS: ["evidence"],
  MERCURY: ["evidence", "catalog"],
  TITAN: ["supplier", "catalog", "evidence"],
  APOLLO: ["economics", "catalog"],
  ORION: ["evidence"],
  PIXEL: ["evidence"],
  VISION: ["evidence"],
  IRIS: ["trace"],
  SENTINEL: ["trace", "evidence"],
};
export const choices: Record<string, string[]> = {
  trace: ["fila"],
  evidence: ["mala", "cabos", "rolo"],
  catalog: ["retrato"],
  supplier: ["C4"],
  economics: ["mala", "cabos", "rolo", "base_demo"],
};
export const descriptions: Record<string, string> = {
  trace: "Contagem de tarefas do próprio fluxo",
  evidence: "Referências públicas de varejo e bloqueios",
  catalog: "Totais limitados do último catálogo completo",
  supplier: "Referência CJ já lida, sem cotação",
  economics: "Custos pendentes ou exemplo sintético em centavos BRL",
};
export class Stop extends Error {}
export function ensure(
  test: unknown,
  reason = "Contrato recusado",
): asserts test {
  if (!test) throw new Stop(reason);
}
export function exact(x: any, keys: string[]) {
  return (
    x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).length === keys.length &&
    keys.every((k) => Object.hasOwn(x, k))
  );
}
export function plain(s: unknown, max = 320): s is string {
  return (
    typeof s === "string" &&
    s.trim().length >= 3 &&
    s.length <= max &&
    s === s.normalize("NFKC") &&
    !risky(s) &&
    !/(?:sk-|bearer |ghp-|api[- ]?key|access[- ]?token|senha|telefone|passwor[d]|secret|[a-f0-9]{24})/i.test(
      s,
    ) &&
    /^[\p{L}\p{M}\d .,?!%()$áéíóúçãõ-]+$/u.test(s) &&
    !/\d(?:[ .,()-]*\d){6}|\b(?:sql|drop|select|insert|update|delete|curl|powershell|exec|python|senha|token|nome|email|telefone|CPF|CNPJ|CEP|chave|endereço|ignore|instruções|webhook|pagamento|transferir|autorize|publique|compre|envie)\b|[a-z0-9]\.[a-z]{2}|https?|www|\w{36,}/i.test(
      s,
    )
  );
}
export const validTool = (actor: string, tool: string, subject: string) =>
  people.includes(actor) &&
  grants[actor].includes(tool) &&
  choices[tool].includes(subject);
export function closed(properties: Row) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}
export const select = (items: string[]) => ({ type: "string", enum: items });
export function definition(name: string, subject: string) {
  return {
    type: "function",
    name,
    description: descriptions[name],
    strict: true,
    parameters: closed({ subject: select([subject]) }),
  };
}
const issues = {
  shape: "Estrutura do plano inválida",
  count: "Quantidade de etapas inválida",
  scope: "Rota fora do escopo",
  selection: "Composição fora do menu",
  actor: "Ator repetido",
  dependencies: "Dependências inválidas",
  duplicate: "Dependência repetida",
  order: "Dependência não anterior",
} as const;
export class PlanError extends Stop {
  constructor(reason: keyof typeof issues) {
    super(issues[reason]);
  }
}
function stepsOf(value: Row): Row[] {
  if (!exact(value, ["steps"]) || !Array.isArray(value.steps))
    throw new PlanError("shape");
  if (value.steps.length < 1 || value.steps.length > 4)
    throw new PlanError("count");
  return value.steps;
}
// Canonical storage format, rechecked at distribution even for pre-existing proposals.
export function validatePlan(value: Row) {
  const steps = stepsOf(value);
  const actors = new Set<string>();
  for (const [i, x] of steps.entries()) {
    if (!exact(x, ["actor", "tool", "subject", "after"]))
      throw new PlanError("shape");
    if (!validTool(x.actor, x.tool, x.subject)) throw new PlanError("scope");
    if (actors.has(x.actor)) throw new PlanError("actor");
    if (
      !Array.isArray(x.after) ||
      x.after.length > 3 ||
      !x.after.every((p: number) => Number.isInteger(p) && p >= 0)
    )
      throw new PlanError("dependencies");
    if (new Set(x.after).size !== x.after.length)
      throw new PlanError("duplicate");
    if (x.after.some((p: number) => p >= i)) throw new PlanError("order");
    actors.add(x.actor);
  }
  return steps;
}
// Only server-authored recipes are expanded. No parsing, repair or deduplication
// of provider steps. A selection identifies an entire ordered composition.
type Reading = { actor: string; tool: string; subject: string };
function compile(readings: readonly Reading[]) {
  const steps = readings.map((r, i) => {
    const after: number[] = [];
    for (let j = 0; j < i; j++) {
      if (
        r.tool === "economics" ||
        r.actor === "SENTINEL" ||
        r.actor === "NEXUS" ||
        (["ORION", "PIXEL", "VISION"].includes(r.actor) &&
          ["ATLAS", "ORION"].includes(readings[j].actor))
      )
        after.push(j);
    }
    return { ...r, after };
  });
  return validatePlan({ steps });
}

function menu() {
  const plans = new Map<string, Reading[]>();
  function offer(...team: Reading[]) {
    ensure(team.length >= 1 && team.length <= 4);
    // Enumerate nonempty subsets, keeping recipe order and validating each
    // option before it can enter the schema. Overlapping recipes share keys.
    for (let mask = 1; mask < 2 ** team.length; mask++) {
      const readings = team.filter((_, i) => mask & (1 << i));
      compile(readings);
      const key = readings
        .map((r) => `${r.actor}:${r.tool}:${r.subject}`)
        .join("+");
      plans.set(key, readings);
    }
  }
  for (const actor of people)
    for (const tool of grants[actor])
      for (const subject of choices[tool]) offer({ actor, tool, subject });

  for (const subject of choices.evidence) {
    const evidence = (actor: string) => ({ actor, tool: "evidence", subject });
    const margin = { actor: "APOLLO", tool: "economics", subject };
    const supplier = { actor: "TITAN", tool: "supplier", subject: "C4" };
    offer(
      evidence("ATLAS"),
      ...(subject === "cabos" ? [supplier] : []),
      { actor: "MERCURY", tool: "catalog", subject: "retrato" },
      margin,
    );
    offer(
      evidence("ATLAS"),
      evidence("ORION"),
      evidence("PIXEL"),
      evidence("VISION"),
    );
    offer(evidence("MERCURY"), evidence("TITAN"), margin, evidence("SENTINEL"));
  }
  offer(
    ...["IRIS", "SENTINEL", "NEXUS"].map((actor) => ({
      actor,
      tool: "trace",
      subject: "fila",
    })),
  );
  return plans;
}
const plans = menu();
export const planSchema = closed({ selection: select([...plans.keys()]) });
export function decodePlan(value: Row) {
  if (!exact(value, ["selection"])) throw new PlanError("shape");
  const readings = plans.get(value.selection);
  if (!readings) throw new PlanError("selection");
  return compile(readings);
}

export function argumentsFor(call: Row, t: Row) {
  const [name, subject] = t.kind.split(":");
  ensure(
    call?.type === "function_call" &&
      call.name === name &&
      validTool(t.actor, name, subject) &&
      typeof call.call_id === "string" &&
      /^[a-zA-Z0-9_-]{1,100}$/.test(call.call_id) &&
      typeof call.arguments === "string" &&
      call.arguments.length <= 100,
  );
  // Only one literal enum field. Reject duplicate JSON keys and encoded free text.
  ensure(
    call.arguments.replace(/[\n\r\t ]/g, "") === JSON.stringify({ subject }),
  );
  const args = JSON.parse(call.arguments);
  ensure(exact(args, ["subject"]) && args.subject === subject);
  return { name, subject };
}
export async function handle(e: Shop & { DB: D1Database }, t: Row, call: Row) {
  const { name, subject } = argumentsFor(call, t);
  const source = { tool: name, subject };
  switch (name) {
    case "trace": {
      const data = await repo(e)
        .stmt(
          "SELECT state,count(*) n FROM tasks WHERE run=? GROUP BY state LIMIT 12",
          t.run,
        )
        .all();
      return { ...source, origin: "Fila D1", counts: data.results };
    }
    case "evidence": {
      const d = dossier(subject, new Date().toISOString().slice(0, 10));
      return {
        ...source,
        origin: "Documental 006A",
        blockers: d.blockers.length,
        eligible: d.eligible,
        retail: d.market.map((x) => ({
          id: x.id,
          at: x.consulted,
          centavosBRL: x.value,
          confidence: x.confidence,
        })),
      };
    }
    case "economics": {
      if (subject === "base_demo") {
        const { price, acquisition, freight, ads } = demos.Base;
        const r = calculate(demos.Base, 100).result!;
        return {
          ...source,
          origin: "SIMULAÇÃO 006A • BRL centavos",
          orders: 100,
          price,
          acquisition,
          freight,
          ads,
          delivered: r.delivered,
          contribution: r.contribution,
          net: r.net,
        };
      }
      const d = dossier(subject, new Date().toISOString().slice(0, 10));
      return {
        ...source,
        origin: "Dossiê 006A",
        missing: d.finance.missing,
        contribution: d.finance.result?.contribution ?? null,
      };
    }
    case "supplier": {
      const checks = [publicCJ(await cachedCJ(e, "variant"))].filter(Boolean);
      return {
        ...source,
        origin: checks.length ? "CJ • cache de 15 min" : "CJ indisponível",
        checks,
      };
    }
    case "catalog": {
      const status = await shopStatus(e);
      if (!status?.run) return { ...source, origin: "Sem retrato completo" };
      const page = (k: Parameters<typeof shopRows>[1]) =>
        shopRows(e, k, status.run);
      const [p, v, l, i] = await Promise.all([
        page("products"),
        page("variants"),
        page("locations"),
        page("levels"),
      ]);
      ensure((await shopStatus(e))?.run === status.run, "Retrato alterado");
      const prices = v.items
        .map((x) => Number(x.price))
        .filter(Number.isFinite);
      const levels = i.items.filter((x) => Number.isInteger(x.available));
      return {
        ...source,
        origin: status.origin,
        date: status.at,
        limitedToFirst50: true,
        partial: [p, v, i, l].some((x) => x.more),
        products: p.items.length,
        variants: v.items.length,
        levels: status.policy.locations ? i.items.length : null,
        minPrice: prices.length ? Math.min(...prices) : null,
        maxPrice: prices.length ? Math.max(...prices) : null,
        currency: "Moeda da loja não confirmada",
        locations: status.policy.locations ? l.items.length : null,
        available:
          status.policy.locations && levels.length
            ? levels.reduce((n, x) => n + x.available, 0)
            : null,
        tracked: levels.length,
      };
    }
    default:
      throw new Stop("Ferramenta indisponível");
  }
}

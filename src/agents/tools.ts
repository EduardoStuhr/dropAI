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
// Wire format only. A route is an exact server-issued choice, never split or executed.
const routes = new Map<
  string,
  { actor: string; tool: string; subject: string }
>();
for (const actor of people)
  for (const tool of grants[actor])
    for (const subject of choices[tool])
      routes.set(`${actor}:${tool}:${subject}`, { actor, tool, subject });

export const planSchema = closed({
  steps: {
    type: "array",
    minItems: 1,
    maxItems: 4,
    items: closed({
      route: select([...routes.keys()]),
      after: {
        type: "array",
        items: { type: "integer", minimum: 0, maximum: 2 },
        maxItems: 3,
      },
    }),
  },
});
const issues = {
  shape: "Estrutura do plano inválida",
  count: "Quantidade de etapas inválida",
  scope: "Rota fora do escopo",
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
export function decodePlan(value: Row) {
  const steps = stepsOf(value).map((x) => {
    if (!exact(x, ["route", "after"])) throw new PlanError("shape");
    const granted = routes.get(x.route);
    if (!granted) throw new PlanError("scope");
    return { ...granted, after: x.after };
  });
  return validatePlan({ steps });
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

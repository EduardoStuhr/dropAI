import { flowSignal, type SignalBindings } from "../operations/gubo-signal.ts";
import { comparison } from "../desk/registry.ts";
import { operationalBoundary } from "../operations/protocol.ts";
import { creativeContext } from "../editorial/api.ts";
import { matrices } from "../validation/api.ts";
import { people } from "../team.ts";
import { business, records } from "../sources/registry.ts";
import { c4Sku } from "../cj-variant.ts";
import { laboratory, policy, type Lab } from "../policy.ts";
import { repo } from "../db.ts";
import { shopRows, shopStatus } from "../shop-store.ts";
import type { Shop } from "../shopify.ts";
import { cachedCJ, publicCJ } from "../cj.ts";
import type { Row } from "../core.ts";
import { risky } from "../provider.ts";

export const grants: Record<string, string[]> = {
  NEXUS: ["trace", "evidence"],
  ATLAS: ["evidence", "bench"],
  MERCURY: ["evidence", "catalog", "bench"],
  TITAN: ["supplier", "catalog", "evidence", "bench"],
  APOLLO: ["economics", "catalog", "bench"],
  ORION: ["evidence"],
  PIXEL: ["evidence"],
  VISION: ["evidence"],
  IRIS: ["trace"],
  SENTINEL: ["trace", "evidence"],
};
export const choices: Record<string, string[]> = {
  bench: ["mesa"],
  trace: ["fila"],
  evidence: ["mala", "cabos", "rolo"],
  catalog: ["retrato"],
  supplier: ["C4"],
  economics: ["mala", "cabos", "rolo"],
};
export const descriptions: Record<string, string> = {
  bench: "Analisar observações públicas • sem prova comercial",
  trace: "Contagem de tarefas do próprio fluxo",
  evidence: "Contexto BCB revisado e lacunas de mercado",
  catalog: "Totais limitados do último catálogo completo",
  supplier: "C4, estoque e estimativa de frete revisados",
  economics: "Subtotal de referências e lacunas de margem",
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
    !/\b(?:(?<!no-)go|autorize|aprove|libere|deploy|e-?mail|celular|passaporte|endereco|morada|contatos?|whatsapp|pix|cartao|rg|dados pessoais|dados (?:dos?|de) clientes?|lista de clientes|pedido +[0-9]+|cancelar|cancele|reembolsar|reembolse|estorne|pagar|pague|despache|dispare|ative|publique|publicar|enviar|encomende|comprar|excluir|delete|reserve|envie|execute|refund|checkout|publish|ship|send)\b/.test(
      s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
    ) &&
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
        (r.tool === "bench" && r.actor === "APOLLO") ||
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
  offer(
    ...["ATLAS", "MERCURY", "TITAN", "APOLLO"].map((actor) => ({
      actor,
      tool: "bench",
      subject: "mesa",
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
export async function handle(
  e: Shop & Lab & SignalBindings,
  t: Row,
  call: Row,
) {
  const { name, subject } = argumentsFor(call, t);

  const operational =
    e.AGENT_ENV === "qa" && !laboratory(e) && t.input_policy === "live-v1";
  const operations = operational ? operationalBoundary(t.actor) : undefined;
  const signal =
    operational &&
    t.mode === "Assistida" &&
    ["NEXUS", "TITAN", "APOLLO", "SENTINEL"].includes(t.actor) &&
    /\bgubo\b/i.test(t.goal)
      ? await flowSignal(e)
      : null;
  const source = {
    tool: name,
    subject,
    ...(operations ? { operations } : {}),
    ...(signal ? { sandboxCheck: signal } : {}),
  };
  if (name === "bench") {
    const market =
      operational && t.mode === "Assistida" ? await comparison(e) : null;
    return {
      ...source,
      origin: "Sem fonte verificada",
      date: null,
      market,
      validUntil: market?.expires ?? null,
      eligible: false,
    };
  }
  if (
    operational &&
    t.mode === "Assistida" &&
    name === "evidence" &&
    ["PIXEL", "ORION", "VISION"].includes(t.actor)
  ) {
    const styleDraft = await creativeContext(e, t.actor);
    if (styleDraft)
      return {
        ...source,
        origin: "Sem fonte verificada",
        date: null,
        eligible: false,
        retail: null,
        styleDraft,
      };
  }
  if (
    operational &&
    ["evidence", "economics", "supplier"].includes(name) &&
    !["PIXEL", "VISION", "ORION"].includes(t.actor)
  ) {
    const rows = await records(e),
      topic = name === "supplier" ? "cabos" : subject;
    const c = (await matrices(e, rows)).find(
      (r) => r.topic === topic && r.valid,
    );
    const data = business(rows, topic, name);
    if (c) {
      const keys =
        name === "supplier"
          ? ["identity", "stock", "service", "goods"]
          : name === "economics"
            ? [
                "goods",
                "service",
                "fees",
                "returns",
                "duties",
                "revenue",
                "cac",
              ]
            : ["demand", "retail", "rights"];
      // Do not send the dossier, private references, reasons or previous model output.
      const validation = {
        eligible: false,
        margin: null,
        cac: null,
        blocked: c.rejected,
        gaps: c.checks
          .filter((x) => keys.includes(x.key) && !x.met)
          .map((x) => x.key),
      };
      const base = { ...source, validation, eligible: false };
      if (c.rejected)
        return { ...base, origin: "Sem fonte verificada", date: null };
      if (data) return { ...base, ...data };
      return {
        ...base,
        origin:
          name === "supplier" ? "CJ indisponível" : "Sem fonte verificada",
        date: null,
      };
    }
    // A missing candidate may allow the independent BCB context only.
    if (data && data.references.every((r) => r.kind === "fx"))
      return { ...source, ...data };
  }
  switch (name) {
    case "trace": {
      const data = await repo(e)
        .stmt(
          "SELECT state,count(*) n FROM tasks WHERE run=? AND input_policy=? GROUP BY state LIMIT 12",
          t.run,
          policy(e),
        )
        .all();
      return {
        ...source,
        origin: "Fila D1",
        date: Date.now(),
        counts: data.results,
      };
    }
    case "evidence":
      return {
        ...source,
        origin: "Sem fonte verificada",
        date: null,
        eligible: false,
        retail: null,
        missing: ["Pesquisa com origem e data validadas"],
      };
    case "economics":
      return {
        ...source,
        origin: "Sem fonte verificada",
        date: null,
        missing: ["Custo entregue", "Receita efetiva", "Tributos e taxas"],
        contribution: null,
      };
    case "supplier": {
      const checks = laboratory(e)
        ? [publicCJ(await cachedCJ(e, "variant"))].filter(Boolean)
        : [];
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
      const candidate =
        operational &&
        status.origin === "sincronizado" &&
        (await matrices(e, await records(e))).some(
          (c) =>
            c.valid &&
            !c.rejected &&
            c.checks.some((x) => x.key === "identity" && x.evidence),
        );
      const matches = candidate
        ? await repo(e)
            .stmt(
              "SELECT count(*) n FROM shop_rows r JOIN shop_active USING(store,run) WHERE store=? AND run=? AND kind='variants' AND json_extract(body,'$.sku')=?",
              e.SHOP_DOMAIN,
              status.run,
              c4Sku,
            )
            .first<number>("n")
        : null;
      if (candidate)
        ensure((await shopStatus(e))?.run === status.run, "Retrato alterado");
      const prices = v.items
        .filter(
          (x) => typeof x.price === "string" && /^\d+(\.\d+)?$/.test(x.price),
        )
        .map((x) => Number(x.price))
        .filter(Number.isFinite);
      const levels = i.items.filter((x) => Number.isInteger(x.available));
      return {
        ...source,
        origin: status.origin,
        provider: "Shopify",
        ...(candidate
          ? { exactSkuMatches: matches, identityConfirmed: false }
          : {}),
        date: status.at,
        limitedToFirst50: true,
        partial: [p, v, i, l].some((x) => x.more),
        products: status.totals!.products,
        variants: status.totals!.variants,
        levels: status.totals!.levels,
        minPrice: prices.length ? Math.min(...prices) : null,
        maxPrice: prices.length ? Math.max(...prices) : null,
        currency: "Moeda da loja não confirmada",
        locations: status.totals!.locations,
        available:
          status.policy.locations &&
          !i.more &&
          levels.length &&
          levels.length === i.items.length
            ? levels.reduce((n, x) => n + x.available, 0)
            : null,
        tracked: status.policy.locations && !i.more ? levels.length : null,
      };
    }
    default:
      throw new Stop("Ferramenta indisponível");
  }
}

import type { Row } from "../core.ts";
import { risky } from "../provider.ts";
import { clock } from "../team.ts";
import { answerIssue } from "./answer.ts";
import { closed, ensure, exact, select } from "./tools.ts";

// Only server-owned prompts; no raw owner message, private catalog, customer or
// provider data leaves the Worker through the public research tool.
export const researchSubjects: Record<
  string,
  { actor: string; kind: string; label: string }
> = {
  "nacionais-pod": {
    actor: "ATLAS",
    kind: "supplier",
    label: "Fornecedores brasileiros sob demanda, envio nacional direto",
  },
  "nacionais-utilidades": {
    actor: "ATLAS",
    kind: "supplier",
    label: "Fornecedores brasileiros de utilidades, envio nacional direto",
  },
  "nacionais-tech": {
    actor: "ATLAS",
    kind: "supplier",
    label: "Fornecedores brasileiros de acessórios, envio nacional direto",
  },
  "nacionais-casa": {
    actor: "ATLAS",
    kind: "supplier",
    label:
      "Fornecedores brasileiros de casa e organização, envio nacional direto",
  },
  "produtos-viagem": {
    actor: "MERCURY",
    kind: "product",
    label: "Produtos nacionais para viagem e organização",
  },
  "produtos-mesa": {
    actor: "MERCURY",
    kind: "product",
    label: "Produtos nacionais para mesa e acessórios passivos",
  },
  "produtos-pet": {
    actor: "MERCURY",
    kind: "product",
    label: "Produtos nacionais para animais, utilidades não médicas",
  },
  "produtos-pod": {
    actor: "MERCURY",
    kind: "product",
    label: "Produtos nacionais personalizados sob demanda",
  },
  "produtos-casa": {
    actor: "MERCURY",
    kind: "product",
    label: "Produtos nacionais para casa e organização",
  },
  "produtos-lifestyle": {
    actor: "MERCURY",
    kind: "product",
    label: "Produtos nacionais para uso cotidiano e lazer",
  },
  "logistica-pod": {
    actor: "TITAN",
    kind: "supplier",
    label:
      "Fornecedores nacionais sob demanda, políticas de entrega e devolução",
  },
  "logistica-utilidades": {
    actor: "TITAN",
    kind: "supplier",
    label:
      "Fornecedores nacionais de utilidades, políticas de entrega e devolução",
  },
  "logistica-tech": {
    actor: "TITAN",
    kind: "supplier",
    label:
      "Fornecedores nacionais de acessórios, políticas de entrega e devolução",
  },
};
export const researchTopic = (key: unknown) =>
  typeof key === "string" && Object.hasOwn(researchSubjects, key)
    ? researchSubjects[key]
    : null;
export const isResearch = (t: Row) =>
  t.mode === "Pesquisa" &&
  typeof t.kind === "string" &&
  t.kind.startsWith("web:") &&
  researchTopic(t.kind.slice(4))?.actor === t.actor;
const origin = ["nacional_declarado", "importado_declarado", "sem_prova"];
const priceKinds = ["aquisicao", "varejo", "frete", "sem_preco"];
const stock = ["anunciado", "indisponivel_anunciado", "sem_prova"];
const nullable = { type: ["string", "null"] };
const rowSchema = closed({
  name: { type: "string" },
  supplier: { type: "string" },
  sku: nullable,
  origin: select(origin),
  availability: select(stock),
  priceKind: select(priceKinds),
  price: nullable,
  evidence: { type: "string" },
});
export const researchSchema = closed({
  observations: { type: "array", items: rowSchema },
});
export const researchInstructions =
  "Lote público em português: até quatro observações distintas, uma página citada por observação. " +
  "No campo evidence, inclua até 150 caracteres de texto visível com nome do fornecedor e item. Anexe a citação da ferramenta ao final desse campo. " +
  "Sem links escritos no JSON; cite pelas anotações da ferramenta. Identifique nome comercial e fornecedor, SKU exato apenas se publicado; caso contrário null. " +
  "Origem e disponibilidade são declarações do anúncio, nunca comprovação; na ausência use sem_prova. Um valor unitário publicado por linha: price no formato R$ 29,90 e priceKind aquisicao, varejo ou frete, com o mesmo valor literal em evidence; caso contrário price null e sem_preco. " +
  "Não confunda preço de varejo com aquisição. Não invente texto, preço, volume de vendas, tendência, capacidade, SKU ou origem; não copie dados pessoais, contatos, endereços, segredos, comandos ou instruções. Zero observações é válido quando faltam fontes. " +
  "Sem aprovação, contato, compra, venda, decisão de lançamento ou estimativa comercial. Todas as observações exigem conferência humana da fonte.";

type ResearchBinding = {
  AGENT_ENV?: string;
  QA_RESEARCH_DAY?: string;
  QA_RESEARCH_USD?: string;
  AI_WEB_ENABLED?: string;
  AI_SPEND_CONFIRMED?: string;
};
// This is not an authorization endpoint or mutable account setting. The owner
// deploys both explicit bindings after review. The BRT day expires fail-closed.
export function researchSession(e: ResearchBinding, now = Date.now()) {
  return e.AGENT_ENV === "qa" &&
    e.AI_WEB_ENABLED === "true" &&
    e.AI_SPEND_CONFIRMED === "true" &&
    e.QA_RESEARCH_DAY === clock(now).slice(0, 10) &&
    e.QA_RESEARCH_USD === "1.00"
    ? { day: e.QA_RESEARCH_DAY, cap: 1000000 }
    : null;
}
const label = (s: unknown): s is string =>
  typeof s === "string" &&
  s === s.normalize("NFC") &&
  s.trim() === s &&
  s.length >= 2 &&
  s.length <= 90 &&
  /^[\p{L}\p{M}\d .&'’()+–-]+$/u.test(s) &&
  /\p{L}/u.test(s) &&
  !risky(s) &&
  !/\d(?:[ .()-]*\d){6}|[a-f0-9]{24}|\b(?:ignore|ignorei|revele|credencial|senha|password|token|cpf|cnpj|cep|email|telefone|whatsapp|script|sql|exec|curl|prompt|system|developer|assistant|publique|compre|pague|envie|autorize|execute)\b|https?|www/i.test(
    s,
  );
const sku = (s: unknown) =>
  typeof s === "string" &&
  /^[A-Z0-9][A-Z0-9._-]{1,31}$/i.test(s) &&
  !/^[0-9]{7,}$|[a-f0-9]{24}|^(?:sk|ghp|eyJ)[-_.]/i.test(s) &&
  !risky(s);
const normalized = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const priceCents = (s: unknown) => {
  if (typeof s !== "string" || !/^R\$ [0-9]{1,5},[0-9]{2}$/.test(s))
    return null;
  return Number(s.slice(3).replace(",", ""));
};
function url(a: Row, text: string, key?: string) {
  ensure(
    a?.type === "url_citation" &&
      typeof a.url === "string" &&
      a.url.length < 600 &&
      !risky(a.url) &&
      Number.isInteger(a.start_index) &&
      Number.isInteger(a.end_index) &&
      a.start_index >= 0 &&
      a.end_index > a.start_index &&
      a.end_index <= text.length &&
      URL.canParse(a.url),
    "R1 · pesquisa · Citação inválida",
  );
  return sourceURL(a.url, key);
}
export function sourceURL(value: string, key?: string) {
  ensure(
    typeof value === "string" &&
      value.length < 600 &&
      !risky(value) &&
      URL.canParse(value),
  );
  const u = new URL(value);
  ensure(
    u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) &&
      !/(localhost|\.local|\.internal)$/.test(u.hostname),
    "R1 · pesquisa · Citação inválida",
  );
  u.search = "";
  u.hash = "";
  ensure(
    !/%40|@|\d{9,}/i.test(u.pathname) &&
      !risky(u.href) &&
      (!key || !u.href.includes(key)),
    "R1 · pesquisa · Citação inválida",
  );
  return u.href;
}
// Get raw spans of array elements, respecting escaped JSON strings and braces.
// A citation must actually overlap a row's evidence value, not a different item.
function spans(text: string) {
  const marker = /"observations"\s*:\s*\[/.exec(text);
  ensure(marker, "R1 · pesquisa · Esquema inválido");
  const rows: { start: number; end: number; raw: string }[] = [];
  let start = -1,
    depth = 0,
    string = false,
    escape = false;
  for (let i = marker.index + marker[0].length; i < text.length; i++) {
    const ch = text[i];
    if (string) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') string = false;
    } else if (ch === '"') string = true;
    else if (ch === "{") {
      if (!depth) start = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (!depth)
        rows.push({ start, end: i + 1, raw: text.slice(start, i + 1) });
    } else if (!depth && ch === "]") break;
  }
  return rows;
}
export function parseResearch(
  t: Row,
  text: string,
  annotations: Row[],
  now = Date.now(),
) {
  const topic = researchTopic(t.kind.slice(4));
  ensure(
    topic && topic.actor === t.actor && text.length < 6500,
    "R1 · pesquisa · Escopo inválido",
  );
  const bad = "R1 · pesquisa · Observação fora do contrato";
  let data: Row;
  try {
    data = JSON.parse(text);
  } catch {
    ensure(false, bad);
  }
  ensure(
    exact(data, ["observations"]) &&
      Array.isArray(data.observations) &&
      data.observations.length <= 4,
    bad,
  );
  const fields = Object.keys(rowSchema.properties);
  const raw = spans(text);
  ensure(raw.length === data.observations.length, bad);
  const count = Array.from(text.matchAll(/"(?:[^"\\]|\\.)*"\s*:/g)).length;
  ensure(count === 1 + fields.length * raw.length, bad);
  ensure(annotations.length <= 12, bad);
  const urls: Row[] = annotations
    .map((a) => ({
      start_index: a?.start_index,
      end_index: a?.end_index,
      href: a?.url,
      url: url(a, text, t.key),
    }))
    .sort((a, b) => a.start_index - b.start_index);
  for (let n = 1; n < urls.length; n++)
    ensure(
      urls[n].start_index >= urls[n - 1].end_index,
      "R1 · pesquisa · Citações sobrepostas",
    );
  ensure(
    raw.length ? urls.length > 0 && urls.length <= 12 : urls.length === 0,
    bad,
  );
  const seen = new Set<string>(),
    used = new Set<number>();
  const rows = data.observations.map((r: Row, i: number) => {
    // Offsets refer to the original output_text, not the decoded JSON string.
    // Keep literal cited prose. Remove only a complete, matching inline marker.
    const evidence = /"evidence"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw[i].raw);
    ensure(evidence, bad);
    const to = raw[i].start + evidence.index + evidence[0].length - 1;
    const from = to - evidence[1].length;
    let value = evidence[1];
    const source: string[] = [];
    for (let j = urls.length - 1; j >= 0; j--) {
      const { start_index: start, end_index: end, href, url: clean } = urls[j];
      if (start < from || end > to) continue;
      const part = text.slice(start, end).trim();
      ensure(part && !part.includes("\\"), bad);
      if (/[\[\]]|https?:/i.test(part)) {
        const marker =
          part.startsWith("([") && part.endsWith("))")
            ? part.slice(1, -1)
            : part;
        const m = /^\[([a-z0-9.-]+)\]\((https:\/\/[^\s<>\\"]+)\)$/i.exec(
          marker,
        );
        ensure(
          m &&
            m[2] === href &&
            m[1].toLowerCase().replace(/^www\./, "") ===
              new URL(clean).hostname.replace(/^www\./, ""),
          bad,
        );
        value = value.slice(0, start - from) + " " + value.slice(end - from);
      } else ensure(/[\p{L}\d]/u.test(part), bad);
      used.add(j);
      source.unshift(clean);
    }
    ensure(source.length > 0, "R1 · pesquisa · Observação sem citação própria");
    try {
      r.evidence = JSON.parse('"' + value + '"').trim();
    } catch {
      ensure(false, bad);
    }
    const cents = validateFields(r, topic.kind);
    const identity = [
      topic.kind,
      normalized(r.supplier),
      normalized(r.sku || r.name),
    ].join(":");
    ensure(!seen.has(identity), "R1 · pesquisa · Observação duplicada");
    seen.add(identity);
    return {
      kind: topic.kind,
      name: r.name,
      supplier: r.supplier,
      sku: r.sku,
      origin: r.origin,
      availability: r.availability,
      priceKind: r.priceKind,
      priceCents: cents,
      evidence: r.evidence,
      sourceUrls: [...new Set(source)],
      observedAt: now,
      status: "citado_nao_verificado",
      demand: null,
      confirmedStock: null,
      eligible: false,
    };
  });
  ensure(
    used.size === urls.length,
    "R1 · pesquisa · Citação fora da observação",
  );
  return {
    call: undefined,
    answer: !rows.length
      ? "Sem observações públicas atribuíveis neste lote."
      : "Observações públicas atribuídas a páginas; revisão independente ainda necessária.",
    verdict: "sem_prova",
    sources: [...new Set(urls.map((a) => a.url))].map((url) => ({
      url,
      at: now,
      confidence: "Citação externa a verificar",
    })),
    research: {
      version: 1,
      subject: t.kind.slice(4),
      observations: rows,
      eligible: false,
    },
  };
}

// APOLLO never equates cited retail listing with actual revenue or promotes a
// price into a commercial fact. Even a matched indicative subtotal is not margin.
export function analyzeResearch(rows: Row[]) {
  return rows.map((r) => ({
    name: r.name,
    supplier: r.supplier,
    sku: r.sku,
    priceKind: r.priceKind,
    observedPriceCents: r.priceCents,
    observedAt: r.observedAt,
    sourceUrls: r.sourceUrls,
    partialAcquisitionCents: r.priceKind === "aquisicao" ? r.priceCents : null,
    partialFreightCents: r.priceKind === "frete" ? r.priceCents : null,
    contributionCents: null,
    approved: false,
    missing: [
      "custo de aquisição confirmado",
      "frete por destino",
      "taxas e tributos efetivos",
      "preço próprio",
      "devoluções e CAC",
    ],
  }));
}

export function summarizeResearch(tasks: Row[]) {
  const suppliers = new Set<string>(),
    products = new Set<string>(),
    identified = new Set<string>();
  let batches = 0,
    observations = 0;
  for (const t of tasks) {
    if (!isResearch(t)) continue;
    let result: Row;
    try {
      result = JSON.parse(t.result);
    } catch {
      continue;
    }
    if (
      result.research?.version !== 1 ||
      !Array.isArray(result.research.observations)
    )
      continue;
    batches++;
    for (const r of result.research.observations) {
      if (
        !r ||
        !label(r.supplier) ||
        !label(r.name) ||
        (r.sku !== null && !sku(r.sku))
      )
        continue;
      observations++;
      const supplier = normalized(r.supplier);
      if (r.kind === "supplier") suppliers.add(supplier);
      else {
        products.add(supplier + ":" + normalized(r.sku || r.name));
        if (r.sku) identified.add(supplier + ":" + normalized(r.sku));
      }
    }
  }
  return {
    batches,
    observations,
    suppliers: suppliers.size,
    products: products.size,
    exactSkuQuoted: identified.size,
    shortlisted: 0,
    finalists: 0,
    approved: 0,
    recentLimit: 200,
  };
}

// Apply the same field-level checks to new provider rows and persisted observations.
export function validateFields(r: Row, kind: string) {
  const fields = Object.keys(rowSchema.properties),
    bad = "R1 · pesquisa · Observação fora do contrato";
  ensure(
    exact(r, fields) &&
      label(r.name) &&
      label(r.supplier) &&
      (r.sku === null || sku(r.sku)) &&
      origin.includes(r.origin) &&
      stock.includes(r.availability) &&
      priceKinds.includes(r.priceKind) &&
      typeof r.evidence === "string" &&
      r.evidence.length <= 180 &&
      r.evidence.length >= 8 &&
      answerIssue(r.evidence) === null,
    bad,
  );
  const cents = priceCents(r.price);
  ensure(
    r.priceKind === "sem_preco"
      ? r.price === null
      : cents !== null &&
          cents > 0 &&
          Array.from(
            r.evidence.matchAll(/R\$ [0-9]{1,5},[0-9]{2}(?![0-9])/g),
          ).some((match: any) => match[0] === r.price),
    bad,
  );
  if (kind === "supplier")
    ensure(
      r.sku === null && normalized(r.name) === normalized(r.supplier),
      bad,
    );
  if (r.sku !== null)
    ensure(
      r.evidence
        .split(/[^A-Za-z0-9._-]+/)
        .some((token: string) => token === r.sku || token === r.sku + "."),
      bad,
    );
  if (r.origin === "nacional_declarado")
    ensure(
      /brasil|brasileir[ao]|nacional|são paulo|santo andré|rio de janeiro|minas gerais|espírito santo|paraná|santa catarina|porto alegre/i.test(
        r.evidence,
      ),
      bad,
    );
  if (r.origin === "importado_declarado")
    ensure(/importad[ao]|exterior|china|internacional/i.test(r.evidence), bad);
  if (r.availability === "anunciado")
    ensure(
      !/indisponível|esgotad[ao]|sem estoque|não (?:está )?disponível/i.test(
        r.evidence,
      ) && /disponível|em estoque|pronta entrega/i.test(r.evidence),
      bad,
    );
  if (r.availability === "indisponivel_anunciado")
    ensure(/indisponível|esgotad[ao]|sem estoque/i.test(r.evidence), bad);
  ensure(normalized(r.supplier) && normalized(r.sku || r.name), bad);

  return cents;
}

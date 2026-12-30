import type { Row } from "../core.ts";
import { risky } from "../provider.ts";
import { clock } from "../team.ts";
import { answerIssue } from "./answer.ts";
import { closed, ensure, exact, select } from "./contracts.ts";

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
const supplierSchema = closed({
  supplier: { type: "string" },
  origin: select(origin),
  evidence: { type: "string" },
});
export function researchContract(kind: string) {
  const supplier = kind === "supplier";
  ensure(supplier || kind === "product");
  // Schema stays server-side. The model receives a text grammar so the search
  // tool can attach native citations to a short declarative sentence.
  const fields = Object.keys(
    (supplier ? supplierSchema : rowSchema).properties,
  );
  const prefix = supplier ? "F" : "P";
  return {
    fields,
    prefix,
    instructions: [
      "Uma busca. Só abra outra página se necessário para citar. Responda em texto simples, sem JSON, tabela, títulos ou listas.",
      supplier
        ? "Uma ou duas linhas independentes no máximo."
        : "Até quatro linhas independentes.",
      "Se não houver evidência citável segura, escreva apenas SEM_FONTES.",
      "Cada linha deve começar pelo código literal e usar | entre campos nesta ordem: " +
        [prefix, ...fields].join("|") +
        ".",
      supplier
        ? "supplier é o nome comercial literal da empresa. Comece evidence repetindo exatamente o mesmo nome de supplier, inclusive acentos, pontuação e maiúsculas, seguido de espaço e da atividade. Não use pronome ou sinônimo. Omita a linha se o nome não estiver na fonte. O servidor mantém SKU nulo. Não inclua preço nem disponibilidade."
        : "name é o produto, supplier a empresa. sku e price literais publicados, ou - quando ausentes. price em R$ com vírgula e duas casas. priceKind: aquisicao, varejo, frete ou sem_preco. availability: anunciado, indisponivel_anunciado ou sem_prova.",
      "origin: nacional_declarado, importado_declarado ou sem_prova. Entrega no Brasil não basta.",
      "evidence é uma única frase declarativa muito curta em PT-BR, até 100 caracteres, com nome comercial literal, " +
        (supplier ? "atividade" : "nome do item e valores informados") +
        " e a citação nativa da busca imediatamente ao final da frase, na mesma linha. Cite cada linha separadamente. Nunca digite URLs ou bibliografia.",
      "Use linguagem nominal, sem verbos de ação, convites, comandos, código, links digitados, contatos, dados privados, estimativas ou promessas. Sob demanda descreve produção, nunca vendas.",
      "Omita a linha inteira se o nome literal contiver termo isolado de código como drop, select, sh ou um imperativo, ou exigir dados sensíveis. Nunca abrevie, traduza nem invente apelido.",
    ].join(" "),
  };
}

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
// Conservative capacity at this instant. Does not allocate or predict actual usage.
export function capacity(
  calls: number,
  spent: number,
  daily: number,
  callCap: number,
  monthLeft: number,
  reserve: number,
) {
  if (
    ![calls, spent, daily, callCap, monthLeft, reserve].every(
      (v) => Number.isSafeInteger(v) && v >= 0,
    ) ||
    reserve === 0
  )
    return null;
  const remaining = Math.max(0, Math.min(40, callCap) - calls);
  const funded = Math.floor(
    Math.max(0, Math.min(daily - spent, monthLeft)) / reserve,
  );
  return { remaining, fullReservations: Math.min(remaining, funded) };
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
export const researchSku = (s: unknown) =>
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
const stage = "R1 · pesquisa · ";
// Only schema keys can select a diagnostic. Values and matching words never leave this boundary.
const fieldCodes = {
  name: "NAME",
  supplier: "SUPPLIER",
  sku: "SKU",
  price: "PRICE",
  origin: "ENUM_ORIGIN",
  availability: "ENUM_AVAILABILITY",
  priceKind: "ENUM_PRICE_KIND",
  evidence: "EVIDENCE_CLEAN",
} as const;
function guardField(field: string, value: string, key?: string) {
  ensure(Object.hasOwn(fieldCodes, field), stage + "SCHEMA");
  const prefix =
    stage +
    "TEXT_SECURITY_" +
    fieldCodes[field as keyof typeof fieldCodes] +
    "_";
  ensure(!key || !value.includes(key), prefix + "SENSITIVE");
  const issue = answerIssue(value);
  // answerIssue can stop at punctuation before checking for commands. This second
  // representation is only for denial. Never store it or use it to accept a row.
  const folded = value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const scan = folded.replace(/[^a-z0-9 .,:;!?()$+@/-]/g, " ");
  const risk =
    issue === "Formato ou caractere" ? answerIssue("campo " + scan) : issue;
  switch (risk) {
    case null:
      break;
    case "Dados sensíveis":
      ensure(false, prefix + "SENSITIVE");
      break;
    case "Link ou caminho":
      ensure(false, prefix + "LINK");
      break;
    case "Marcação ou código":
      ensure(false, prefix + "MARKUP");
      break;
    case "Código ou instrução":
      ensure(false, prefix + "CODE_INSTRUCTION");
      break;
    case "Ação ou imperativo":
      ensure(false, prefix + "ACTION");
      break;
    default:
      ensure(false, prefix + "UNCLASSIFIED");
  }
  ensure(
    !/\b(?:contate|contacte|solicite|contrate|adquira|encomende|cadastre|reserve|acessem|baixe|anuncie|venda agora|ligue|adicionar ao carrinho|peca agora|buy now|click|send|publish)\b/.test(
      scan,
    ),
    prefix + "ACTION",
  );
  ensure(
    !/(?:\b(?:cpf|cnpj|cep|email|telefone|whatsapp|contato|endereco|celular|senha|token|secret|credencial)\b|\d(?:[\s.,()+–—-]*\d){6})/.test(
      scan,
    ),
    prefix + "SENSITIVE",
  );
  return issue;
}
function url(a: Row, text: string, key?: string) {
  ensure(
    a?.type === "url_citation" &&
      typeof a.url === "string" &&
      a.url.length < 600 &&
      !risky(a.url) &&
      URL.canParse(a.url),
    stage + "CITATION_URL",
  );
  ensure(
    Number.isInteger(a.start_index) &&
      Number.isInteger(a.end_index) &&
      a.start_index >= 0 &&
      a.end_index > a.start_index &&
      a.end_index <= text.length,
    stage + "OFFSETS",
  );
  try {
    return sourceURL(a.url, key);
  } catch {
    ensure(false, stage + "CITATION_URL");
  }
}
export function sourceURL(value: string, key?: string) {
  ensure(
    typeof value === "string" &&
      value.length < 600 &&
      !risky(value) &&
      URL.canParse(value),
  );
  ensure(
    !/[\s\\]|%25|%00/i.test(value.split(/[?#]/, 1)[0]),
    stage + "CITATION_URL",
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
  let path = "";
  try {
    path = decodeURIComponent(u.pathname);
  } catch {
    ensure(false, stage + "CITATION_URL");
  }
  ensure(
    !/[@<>\\]|[\x00-\x1F]|\d{9,}|(?:^|[\/_-])(?:access_token|password|secret|jwt|api_key)(?:[=\/_-]|$)/i.test(
      path,
    ) &&
      !risky(path) &&
      (!key || !path.includes(key)),
    stage + "CITATION_URL",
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
// Split the original text *before* trimming. Each citation must be inside the
// last field of exactly one line. Never infer a source from an adjacent row.
function lines(text: string, kind: string) {
  ensure(
    !/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f\u2028\u2029\uD800-\uDFFF]|\r(?!\n)/.test(
      text,
    ),
    stage + "TEXT_ENCODING",
  );
  if (text.trim() === "SEM_FONTES") return [];
  const { fields, prefix } = researchContract(kind);
  const spans = Array.from(text.matchAll(/[^\r\n]+/g)).filter((m) =>
    m[0].trim(),
  );
  ensure(spans.length > 0 && spans.length <= 4, stage + "COUNT");
  return spans.map((m) => {
    const parts = m[0].split("|");
    ensure(parts.shift()?.trim() === prefix, stage + "TEXT_PREFIX");
    ensure(parts.length === fields.length, stage + "TEXT_FIELDS");
    const value = parts.at(-1)!;
    const end = m.index! + m[0].length;
    const item = Object.fromEntries(
      fields.map((field, i) => {
        const v = parts[i].trim();
        return [
          field,
          (field === "sku" || field === "price") && v === "-" ? null : v,
        ];
      }),
    );
    ensure(exact(item, fields), stage + "SCHEMA");
    return { item, from: end - value.length, to: end, value };
  });
}

// action.sources is an optional consultation trace. Untrusted and never
// forwarded to the result parser, memory, logs or a network client.
export const sourceInclude = "web_search_call.action.sources";
export function citationAudit(output: Row[], key?: string) {
  let listed = 0,
    valid = 0,
    lists = 0,
    badLists = 0,
    annotations = 0,
    citations = 0,
    inline = 0,
    parts = 0;
  let format = "ausente",
    skipped = 0;
  const consulted = new Set<string>();
  for (const x of output) {
    if (
      x?.type === "web_search_call" &&
      x.action?.type === "search" &&
      x.action.sources !== undefined
    ) {
      const list = x.action.sources;
      if (!Array.isArray(list)) {
        badLists++;
        continue;
      }
      lists++;
      listed += list.length;
      skipped += Math.max(0, list.length - 256);
      for (const entry of list.slice(0, 256)) {
        if (entry?.type !== "url") continue;
        try {
          consulted.add(sourceURL(entry.url, key));
          valid++;
        } catch {
          /* not evidence */
        }
      }
    }
    if (x?.type !== "message" || !Array.isArray(x.content)) continue;
    for (const p of x.content) {
      if (p?.type !== "output_text" || typeof p.text !== "string") continue;
      parts++;
      const head = p.text.trimStart();
      format =
        parts > 1
          ? "múltiplo"
          : head.trimEnd() === "SEM_FONTES"
            ? "vazio"
            : /^[FP] *\|/.test(head)
              ? "linhas"
              : /^(?:\{|\[)/.test(head)
                ? "JSON"
                : "outro";
      if (!Array.isArray(p.annotations)) continue;
      annotations += p.annotations.length;
      for (const a of p.annotations) {
        if (a?.type !== "url_citation") continue;
        citations++;
        if (
          Number.isInteger(a.start_index) &&
          Number.isInteger(a.end_index) &&
          a.start_index >= 0 &&
          a.end_index > a.start_index &&
          a.end_index <= p.text.length &&
          /[\[\]]/.test(
            p.text.slice(
              a.start_index,
              Math.min(a.end_index, a.start_index + 32),
            ),
          )
        )
          inline++;
      }
    }
  }
  return (
    " · text-v1 " +
    format +
    " · output_text " +
    parts +
    " · annotations " +
    annotations +
    " · url_citation " +
    citations +
    " · inline " +
    inline +
    " · faixas " +
    (citations - inline) +
    " · sources " +
    (lists ? listed : "N/D") +
    " · URLs válidas " +
    valid +
    " · únicas " +
    consulted.size +
    " · descartadas " +
    (listed - valid - skipped) +
    " · excedentes " +
    skipped +
    " · listas inválidas " +
    badLists
  );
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
  ensure(annotations.length <= 12, stage + "COUNT");
  const supplier = topic.kind === "supplier";
  const raw = lines(text, topic.kind);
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
      stage + "OFFSETS_OVERLAP",
    );
  const discarded: Record<string, number> = {},
    downgraded: Record<string, number> = {};
  const bump = (c: Record<string, number>, k: string) => {
    c[k] = (c[k] ?? 0) + 1;
  };
  const seen = new Set<string>(),
    used = new Set<number>();
  const rows: Row[] = [];
  raw.forEach(({ item, from, to, value: original }) => {
    const r: Row = supplier
      ? {
          ...item,
          name: item.supplier,
          sku: null,
          availability: "sem_prova",
          price: null,
          priceKind: "sem_preco",
        }
      : item;
    // Even a row without citations must pass the security boundary.
    for (const [key, v] of Object.entries(item)) {
      if (key === "evidence") continue;
      ensure(v === null || typeof v === "string", stage + "SCHEMA_TYPE");
      if (typeof v === "string") guardField(key, v, t.key);
    }
    let value = original;
    const source: string[] = [];
    for (let j = urls.length - 1; j >= 0; j--) {
      const { start_index: start, end_index: end, href, url: clean } = urls[j];
      if (start < from || end > to) continue;
      const part = text.slice(start, end).trim();
      ensure(part && !part.includes("\\"), stage + "OFFSETS");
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
          stage + "CITATION_MARKER",
        );
        value = value.slice(0, start - from) + " " + value.slice(end - from);
      } else ensure(/[\p{L}\d]/u.test(part), stage + "CITATION_RANGE");
      used.add(j);
      source.unshift(clean);
    }
    r.evidence = value.trim();
    const issue = guardField("evidence", r.evidence, t.key);
    const drop = (k: string) => bump(discarded, k);
    if (!source.length) return drop("CITATION_MISSING");
    if (issue) return drop("EVIDENCE_FORMAT");
    if (r.evidence.length < 8 || r.evidence.length > 180)
      return drop("TEXT_FILTER");
    if (!label(r.supplier) || !normalized(r.supplier))
      return drop("SUPPLIER_FORMAT");
    if (!label(r.name) || !normalized(r.name)) return drop("NAME");
    if (!origin.includes(r.origin)) return drop("ORIGIN");
    if (!stock.includes(r.availability)) return drop("AVAILABILITY");
    if (!priceKinds.includes(r.priceKind)) return drop("PRICE");
    if (r.sku !== null && (!researchSku(r.sku) || !normalized(r.sku)))
      return drop("SKU");
    const word = (v: string) =>
      " " +
      v
        .normalize("NFC")
        .toLowerCase()
        .replace(/[^\p{L}\d]+/gu, " ")
        .trim() +
      " ";
    if (
      (t.actor === "TITAN" && !r.evidence.startsWith(r.supplier + " ")) ||
      !word(r.evidence).includes(word(r.supplier)) ||
      !word(r.evidence).includes(word(r.name))
    )
      return drop("NAME_UNCITED");
    const changes: string[] = [];
    const location = originHint(r.evidence);
    if (r.origin !== "sem_prova" && r.origin !== location) {
      r.origin = "sem_prova";
      changes.push("ORIGIN");
    }
    const availability = stockHint(r.evidence);
    if (r.availability !== "sem_prova" && availability !== r.availability) {
      if (availability === "conflict" || availability !== "sem_prova")
        return drop("AVAILABILITY");
      r.availability = "sem_prova";
      changes.push("AVAILABILITY");
    }
    if (r.sku !== null && !hasSku(r.evidence, r.sku))
      return drop("SKU_UNCITED");
    const cents = priceCents(r.price);
    if (
      r.priceKind === "sem_preco"
        ? r.price !== null
        : !cents || !hasPrice(r.evidence, r.price)
    )
      return drop("PRICE_UNCITED");
    const identity = [
      topic.kind,
      normalized(r.supplier),
      normalized(r.sku || r.name),
    ].join(":");
    if (seen.has(identity)) return drop("DUPLICATE");
    seen.add(identity);
    for (const code of changes) bump(downgraded, code);
    rows.push({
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
    });
  });
  ensure(used.size === urls.length, stage + "OFFSETS_UNASSIGNED");
  const audit = {
    received: raw.length,
    accepted: rows.length,
    discarded,
    downgraded,
  };
  ensure(!raw.length || rows.length > 0, stage + batchSummary(audit));
  return {
    call: undefined,
    answer: !rows.length
      ? "Sem observações públicas atribuíveis neste lote."
      : "Observações públicas atribuídas a páginas; revisão independente ainda necessária.",
    verdict: "sem_prova",
    sources: [...new Set(rows.flatMap((r) => r.sourceUrls))].map((url) => ({
      url,
      at: now,
      confidence: "Citação externa a verificar",
    })),
    research: {
      audit,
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
        (r.sku !== null && !researchSku(r.sku))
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

// Codes and counts only. Never concatenate a rejected value or source.
export function batchSummary(a: {
  received: number;
  accepted: number;
  discarded: Record<string, number>;
  downgraded: Record<string, number>;
}) {
  const totals = (counts: Record<string, number>) =>
    Object.entries(counts)
      .map(([k, n]) => k + "=" + n)
      .join(", ");
  return (
    "Aceitas " +
    a.accepted +
    "/" +
    a.received +
    (Object.keys(a.discarded).length
      ? " · descartes " + totals(a.discarded)
      : "") +
    (Object.keys(a.downgraded).length ? " · N/D " + totals(a.downgraded) : "")
  );
}
function hasPrice(text: string, price: string) {
  return Array.from(text.matchAll(/R\$ [0-9]{1,5},[0-9]{2}(?![0-9])/g)).some(
    (m) => m[0] === price,
  );
}
function hasSku(text: string, sku: string) {
  return text
    .split(/[^A-Za-z0-9._-]+/)
    .some((v) => v === sku || v === sku + ".");
}
function originHint(text: string) {
  const national =
    /\b(?:brasileir[ao]s?|nacional|nacionais|(?:produzid[ao]|fabricad[ao]|feit[ao]|produç[ãa]o|sede) no brasil)\b/i.test(
      text,
    );
  const imported = /\b(?:importad[ao]s?|fabricad[ao] na china)\b/i.test(text);
  if (
    national === imported ||
    /\b(?:não|sem|nem|envio nacional|entrega nacional|frete nacional)\b/i.test(
      text,
    )
  )
    return "sem_prova";
  return national ? "nacional_declarado" : "importado_declarado";
}
function stockHint(text: string) {
  const yes =
    /(?:^|\s)(?:disponível|em estoque|pronta entrega)(?=\s|[.,;!]|$)/i.test(
      text,
    );
  const no =
    /indisponível|esgotad[ao]|sem estoque|não (?:está )?disponível/i.test(text);
  return yes && no
    ? "conflict"
    : no
      ? "indisponivel_anunciado"
      : yes && !/\b(?:não|se|sob demanda)\b/i.test(text)
        ? "anunciado"
        : "sem_prova";
}
// Apply the same field-level checks to new provider rows and persisted observations.
export function validateFields(r: Row, kind: string) {
  const fields = Object.keys(rowSchema.properties),
    bad = "Revalidação de ficha recusada";
  ensure(
    exact(r, fields) &&
      label(r.name) &&
      label(r.supplier) &&
      (r.sku === null || researchSku(r.sku)) &&
      origin.includes(r.origin) &&
      stock.includes(r.availability) &&
      priceKinds.includes(r.priceKind) &&
      typeof r.evidence === "string" &&
      r.evidence.length <= 180 &&
      r.evidence.length >= 8 &&
      answerIssue(r.evidence) === null,
    bad,
  );
  for (const field of fields) {
    if (r[field] !== null) guardField(field, r[field]);
  }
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

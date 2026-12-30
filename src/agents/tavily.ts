// Owner-only QA pilot. No model, queue, keyless fallback, site visit or second page.
import { repo } from "../db.ts";
import { live } from "../control.ts";
import type { Row } from "../core.ts";
import { ensure, exact } from "./contracts.ts";
import { dossiers, localIndex } from "./dossiers.ts";
import { researchSubjects } from "./research.ts";
import { uuid } from "../sources/readers.ts";

export type PilotEnv = {
  DB: D1Database;
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
  MAX_LEVEL?: string | number;
  TAVILY_API_KEY?: string;
  TAVILY_QA_ENABLED?: string;
  TAVILY_RESEARCHER_CHECKED_AT?: string;
  TAVILY_ACCOUNT_ATTESTATION?: string;
};
const slot = "qa/research/tavily/basic-v1"; // singleton for this DB, not per client/day/key
const endpoint = "https://api.tavily.com/search";
const max = 10,
  cap = 65536,
  timeout = 8000,
  ttl = 86400000;
const query =
  researchSubjects["nacionais-pod"].label +
  " impressão sob demanda catálogo políticas de troca site:com.br";
const statement = "RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT";
const workforce = `(SELECT count(*) FROM operators WHERE enabled=1 AND name IN ('ATLAS','MERCURY','TITAN','APOLLO','NEXUS','SENTINEL'))=6`;
const allowed = `${live} AND (SELECT json_extract(value,'$.scheduled')=0 AND json_extract(value,'$.level')=2 FROM records WHERE name='control') AND ${workforce}`;
function config(e: PilotEnv, now = Date.now()) {
  const checked = e.TAVILY_RESEARCHER_CHECKED_AT || "";
  const at = Date.parse(checked);
  return (
    e.AGENT_ENV === "qa" &&
    e.QA_ACCESS_AUTH_ENABLED === "true" &&
    Number(e.MAX_LEVEL) === 2 &&
    e.TAVILY_QA_ENABLED === "true" &&
    e.TAVILY_ACCOUNT_ATTESTATION === statement &&
    typeof e.TAVILY_API_KEY === "string" &&
    /^tvly-[A-Za-z0-9_-]{16,192}$/.test(e.TAVILY_API_KEY) &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(checked) &&
    Number.isFinite(at) &&
    new Date(at).toISOString() === checked.replace("Z", ".000Z") &&
    at <= now &&
    now + timeout < at + 1800000
  );
}
function validDomain(x: unknown): x is string {
  return (
    typeof x === "string" &&
    /^[a-z][a-z0-9-]{1,49}\.com\.br$/.test(x) &&
    !/--|\d{5}|tvly|token|secret|localhost|gubo-test|^sk-/.test(x)
  );
}
const hints = {
  catalog: /\b(produtos?|catálogo|modelos?|variantes?)\b/iu,
  delivery: /\b(prazo|frete|entrega|envio)\b/iu,
  returns: /\b(trocas?|devolução|devoluções)\b/iu,
  production: /sob demanda|print on demand/iu,
};
function project(rows: unknown, key: string) {
  ensure(Array.isArray(rows) && rows.length <= max);
  const hits: Row[] = [];
  for (const row of rows) {
    ensure(typeof row?.url === "string" && typeof row.content === "string");
    if (
      row.url.length > 512 ||
      row.url.includes(key) ||
      !/^https:\/\/(?:www\.)?[a-z0-9-]+\.com\.br(?:\/[^\s\\]*)?$/i.test(
        row.url,
      ) ||
      row.content.length > 10000 ||
      row.content.includes(key)
    )
      continue;
    const u = new URL(row.url);
    const host = u.hostname.replace(/^www\./, "");
    if (!validDomain(host) || hits.some((x) => x.host === host)) continue;
    // Only a public commercial domain, position and closed lexical cues survive.
    // No paths, query strings, titles, personal names, text, IDs or scores.
    hits.push({
      host,
      rank: rows.indexOf(row) + 1,
      tags: Object.keys(hints).filter((k) =>
        hints[k as keyof typeof hints].test(row.content),
      ),
    });
  }
  return hits;
}
async function receive(send: typeof fetch, key: string) {
  const signal = AbortSignal.timeout(timeout);
  const r = await send(endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal,
    body: JSON.stringify({
      query,
      topic: "general",
      country: "brazil",
      search_depth: "basic",
      max_results: max,
      auto_parameters: false,
      include_usage: true,
      include_answer: false,
      include_raw_content: false,
      include_images: false,
    }),
  });
  ensure(
    !signal.aborted &&
      r.status === 200 &&
      !r.redirected &&
      !r.headers.has("Location") &&
      (!r.url || r.url === endpoint) &&
      /^application\/json(?:;|$)/i.test(r.headers.get("content-type") || "") &&
      Number(r.headers.get("content-length") || 0) <= cap &&
      r.body,
  );
  const reader = r.body.getReader(),
    buf = new Uint8Array(cap);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      ensure(!signal.aborted);
      if (done) break;
      ensure(size + value.length <= cap);
      buf.set(value, size);
      size += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const v = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(buf.subarray(0, size)),
  );
  ensure(!signal.aborted && v && typeof v === "object" && !Array.isArray(v));
  return v;
}
const phases = [
  "RESERVADO",
  "INCERTO",
  "DIVERGENTE",
  "INTERROMPIDO",
  "INVALIDO",
  "CONCLUIDO",
];
const requestId = (id: unknown) =>
  typeof id === "string" && uuid.test(id) ? id : null;
const credits = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 100000
    ? v
    : null;

function review(hits: Row[], recent: Row[]) {
  return hits.map(({ host, rank, tags }) => {
    const related = recent.filter((c) =>
      c.observations.some((o: Row) =>
        o.hosts.some((h: string) => h.replace(/^www\./, "") === host),
      ),
    );
    const skus = new Set(
      related
        .filter((c) => c.kind === "product" && c.sku && !c.conflicts.length)
        .map((c) => c.sku),
    );
    return {
      host,
      rank,
      ATLAS: {
        mentions: related.length,
        productionMention: tags.includes("production"),
        demand: null,
      },
      MERCURY: {
        catalogMention: tags.includes("catalog"),
        relatedCodes: skus.size,
        variantConfirmed: false,
      },
      TITAN: {
        deliveryMention: tags.includes("delivery"),
        returnsMention: tags.includes("returns"),
        national: null,
        stock: null,
        quote: null,
        returns: null,
      },
      APOLLO: { acquisition: null, margin: null },
      NEXUS: {
        shortlisted: false,
        finalist: false,
        next: !tags.includes("catalog")
          ? "Obter catálogo primário"
          : !skus.size
            ? "Identificar variante exata"
            : "Conferir variante e fornecedor em fonte independente",
      },
      SENTINEL: "sem_prova",
    };
  });
}

export async function pilotStatus(e: PilotEnv) {
  const { stmt, get } = repo(e);
  const ready = config(e);
  const base = {
    configured: ready,
    enabled: false,
    phase: "BLOQUEADO",
    credits: null,
    request_id: null,
    results: [],
    modelCalls: 0,
    commercial: false,
  };
  try {
    const row = await get(slot);
    if (row === null) {
      const enabled =
        ready && !!(await stmt("SELECT 1 WHERE " + allowed).first());
      return { ...base, enabled, phase: enabled ? "PRONTO" : "BLOQUEADO" };
    }
    const now = Date.now();
    ensure(
      row.version === 1 &&
        phases.includes(row.phase) &&
        Number.isSafeInteger(row.at) &&
        row.at > 0 &&
        row.at <= now,
    );
    const phase =
      row.phase === "RESERVADO" && now - row.at > timeout + 5000
        ? "INCERTO"
        : row.phase;
    const receipt = {
      ...base,
      phase,
      at: row.at,
      reserved: 1,
      credits: requestId(row.request_id) ? credits(row.credits) : null,
      request_id: requestId(row.request_id),
    };
    if (phase !== "CONCLUIDO") return receipt;
    ensure(
      receipt.credits === 1 &&
        receipt.request_id &&
        Array.isArray(row.hits) &&
        row.hits.length <= max &&
        Number.isSafeInteger(row.count) &&
        row.count >= row.hits.length &&
        row.count <= max,
    );
    if (now >= row.at + ttl) return { ...receipt, phase: "EXPIRADO" };
    const seen = new Set();
    for (const h of row.hits) {
      ensure(
        validDomain(h.host) &&
          !seen.has(h.host) &&
          Number.isSafeInteger(h.rank) &&
          h.rank > 0 &&
          h.rank <= row.count &&
          Array.isArray(h.tags) &&
          h.tags.length <= 4 &&
          h.tags.every(
            (k: unknown) => typeof k === "string" && Object.hasOwn(hints, k),
          ),
      );
      seen.add(h.host);
    }
    const active = !!(await stmt("SELECT 1 WHERE " + workforce).first());
    if (!active) return { ...receipt, phase: "PERFIS INATIVOS" };
    const view = dossiers(await localIndex(e.DB), false, Date.now());
    const until = Math.min(row.at + ttl, view.monitor.nextExpiry ?? Infinity);
    ensure(until > Date.now());
    return {
      ...receipt,
      until,
      received: row.count,
      results: review(row.hits, view.cards),
    };
  } catch {
    return { ...base, phase: "INCERTO" };
  }
}

const reply = (data: Row, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function pilot(
  e: PilotEnv,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Exige Access e titular QA." }, 403);
  if (
    !exact(b, ["op", "id", "confirmation"]) ||
    b.op !== "tavilyBasic" ||
    typeof b.id !== "string" ||
    !uuid.test(b.id) ||
    b.confirmation !== "ONE_BASIC_FREE_ONLY" ||
    !config(e)
  )
    return reply({ error: "Autorização Researcher ausente ou expirada." }, 409);
  const { stmt } = repo(e);
  const at = Date.now(),
    start = JSON.stringify({
      version: 1,
      id: b.id,
      at,
      phase: "RESERVADO",
      reserved: 1,
    });
  const guard = async () =>
    ensure(
      config(e) &&
        Date.now() >= at &&
        Date.now() - at < timeout &&
        (await stmt(
          "SELECT 1 FROM records WHERE name=? AND value=? AND " + allowed,
          slot,
          start,
        ).first()),
    );
  let id: string | null = null,
    used: number | null = null,
    phase = "INCERTO",
    count = 0,
    hits: Row[] = [];
  try {
    const claim = await stmt(
      "INSERT OR IGNORE INTO records(name,value) SELECT ?,? WHERE " + allowed,
      slot,
      start,
    ).run();
    if (claim.meta.changes !== 1)
      return reply(
        { error: "Consulta já reservada ou controles bloqueados." },
        409,
      );
    await guard();
    const v = await receive(send, e.TAVILY_API_KEY!);
    ensure(Date.now() - at < timeout);
    id = requestId(v.request_id);
    used = id ? credits(v.usage?.credits) : null;
    ensure(id && used !== null);
    phase = "DIVERGENTE";
    ensure(used === 1);
    phase = "INTERROMPIDO";
    await guard();
    phase = "INVALIDO";
    ensure(
      v.query === query &&
        v.error == null &&
        v.answer == null &&
        (v.auto_parameters == null ||
          v.auto_parameters.search_depth === "basic"),
    );
    hits = project(v.results, e.TAVILY_API_KEY!);
    count = v.results.length;
    phase = "CONCLUIDO";
  } catch {
    /* No exception, rejected URL or raw response is retained. */
  }
  const done = phase === "CONCLUIDO";
  const final = JSON.stringify({
    version: 1,
    id: b.id,
    at,
    phase,
    reserved: 1,
    request_id: id,
    credits: used,
    ...(done ? { count, hits } : {}),
  });
  try {
    const r = await stmt(
      "UPDATE records SET value=? WHERE name=? AND value=?" +
        (done ? " AND " + allowed : ""),
      final,
      slot,
      start,
    ).run();
    if (done && r.meta.changes === 1) return reply({ ok: true });
  } catch {
    /* The singleton reservation still prevents another send. */
  }
  return reply(
    {
      error:
        "Consulta retida. Verificar recibo antes de qualquer ação. Não repetir.",
    },
    409,
  );
}

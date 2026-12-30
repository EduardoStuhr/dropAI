// Only production, manually confirmed, one Basic POST per immutable intent.
// Use existing records. A single conditional INSERT serializes competing devices.
import { repo } from "../db.ts";
import type { Row } from "../core.ts";
import { ensure, exact } from "./contracts.ts";
import { condition, config, legacySlot, type PilotEnv } from "./tavily.ts";
import {
  basic,
  reasons,
  reasonOf,
  searchRows,
  timeout,
  type Reason,
} from "./tavily-search.ts";
import { collect, discards, projectEvidence } from "./index-evidence.ts";
import { uuid } from "../sources/readers.ts";
import { excluded, minimumObservation, screening } from "./primary-policy.ts";
import { researchSubjects } from "./research.ts";

const prefix = "production/research/tavily/v2/";
const finiteId = (x: unknown): x is string =>
  typeof x === "string" && uuid.test(x);
const month = (at: number) => new Date(at).toISOString().slice(0, 7);
const lifetime = 86400000;
const cap = 30;
// Keep the seven completed recipes verbatim. Eligibility still comes from
// immutable receipts (including FILTERED and EMPTY), never from this map.
const historicalSupplier = (industry: string) =>
  `Fabricante nacional de ${industry} catálogo próprio atacado documentação API integração envio direto Brasil`;
const queries: Record<string, string> = {
  "nacionais-pod": historicalSupplier("impressão sob demanda"),
  "nacionais-utilidades": historicalSupplier("utilidades domésticas"),
  "nacionais-casa": historicalSupplier("organização da casa"),
  "produtos-viagem":
    "Produtos nacionais para viagem e organização fabricante catálogo oficial atacado SKU variante ficha técnica Brasil",

  // Positive terms only. No assumption that Basic supports URL operators.
  "nacionais-tech":
    "fabricante brasileiro de acessórios de informática e escritório site oficial catálogo próprio atacado",
  "produtos-mesa":
    "organizador de cabos para mesa fabricante brasileiro catálogo oficial produtos",
  "produtos-pod":
    "ecobags personalizadas sob demanda fabricante brasileiro catálogo próprio coleções",
  "produtos-pet":
    "acessórios pet fabricante brasileiro catálogo oficial venda unitária envio direto ao consumidor",
  "produtos-casa":
    "organizadores para casa fabricante brasileiro catálogo próprio venda unitária sem lote mínimo",
  "produtos-lifestyle":
    "bolsas de uso diário fabricante brasileiro catálogo oficial envio direto por unidade",
  "logistica-pod":
    "fabricante brasileiro de personalizados sob demanda site oficial envio unitário sem lote mínimo trocas",
  "logistica-utilidades":
    "fabricante brasileiro de utilidades domésticas site oficial envio direto ao consumidor devoluções",
  "logistica-tech":
    "fabricante brasileiro de acessórios de informática site oficial envio unitário direto frete e trocas",
};
const recipes = Object.entries(researchSubjects)
  .filter(([id]) => Object.hasOwn(queries, id))
  .map(([id, s]) => ({ id, actor: s.actor, query: queries[id] }));
const allowed = (e: PilotEnv) =>
  condition(e) +
  " AND EXISTS(SELECT 1 FROM operators WHERE name='IRIS' AND enabled=1)";
const table =
  "SELECT name,value FROM records WHERE name GLOB '" + prefix + "*'";
const occupancy =
  "(SELECT count(*) FROM records WHERE name GLOB '" + prefix + "*')";
const deny = (status = 409) =>
  Response.json(
    {
      error:
        "Consulta bloqueada ou retida. Confira o registro de consumo. Sem repetição.",
    },
    { status },
  );
const receipt = (x: Row) => finiteId(x.request_id) && x.credits === 1;
const armed = (e: PilotEnv, now: number) =>
  e.AGENT_ENV === "production" &&
  config(e, now) &&
  month(Date.parse(e.PROD_TAVILY_RESEARCHER_CHECKED_AT!)) === month(now) &&
  month(now + timeout + 2000) === month(now);
function origin(e: PilotEnv) {
  return e.AGENT_ENV === "production" && e.PROD_ACCESS_AUTH_ENABLED === "true";
}
function phase(x: Row, now: number) {
  return x.phase === "RESERVADO" && now - x.at > timeout + 5000
    ? "INCERTO"
    : x.phase;
}
async function read(e: PilotEnv, now: number) {
  const { stmt } = repo(e);
  const raw = await stmt(
    "SELECT value FROM records WHERE name=?",
    legacySlot,
  ).first<string>("value");
  ensure(raw);
  const old = JSON.parse(raw);
  // Never recreate, update, or spend from v1. Its usage remains charged even
  // when its observations were rejected. No inference about its rejected body.
  ensure(
    old.version === 1 &&
      finiteId(old.id) &&
      old.reserved === 1 &&
      receipt(old) &&
      ["INVALIDO", "CONCLUIDO", "INTERROMPIDO"].includes(old.phase) &&
      Number.isSafeInteger(old.at) &&
      old.at > 0 &&
      old.at <= now,
  );
  const cycle = month(now);
  const pilot = month(old.at) === cycle ? 1 : 0;
  let held = pilot,
    reported = pilot,
    uncertain = false,
    blocked = false;
  const seen = new Set([old.request_id]),
    topics = new Set<string>();
  const rows = (await stmt(table + " ORDER BY rowid DESC LIMIT 361").all<Row>())
    .results;
  ensure(rows.length <= 360); // bounded history, no pruning or counter wrap
  const history: Row[] = [];
  for (const r of rows) {
    const x = JSON.parse(r.value);
    ensure(
      x.version === 2 &&
        finiteId(x.id) &&
        x.id !== old.id &&
        r.name === prefix + x.id &&
        x.reserved === 1 &&
        Number.isSafeInteger(x.at) &&
        x.at > 0 &&
        x.at <= now &&
        x.month === month(x.at) &&
        recipes.some((p) => p.id === x.batch) &&
        reasons.includes(x.reason) &&
        [
          "RESERVADO",
          "INCERTO",
          "DIVERGENTE",
          "INTERROMPIDO",
          "INVALIDO",
          "CONCLUIDO",
        ].includes(x.phase),
    );
    const valid = receipt(x) && !seen.has(x.request_id);
    if (finiteId(x.request_id)) seen.add(x.request_id);
    if (!valid || ["RESERVADO", "INCERTO", "DIVERGENTE"].includes(x.phase))
      blocked = true;
    // Reset accounting at the UTC boundary, never reopen a completed topic.
    if (x.phase === "CONCLUIDO") topics.add(x.batch);
    if (x.month !== cycle) {
      // Keep older ambiguous attempts visible even though they are not
      // part of the current UTC total.
      if (!valid || ["RESERVADO", "INCERTO", "DIVERGENTE"].includes(x.phase))
        history.push({
          batch: x.batch,
          at: x.at,
          phase: phase(x, now),
          reason: x.reason,
          request_id: finiteId(x.request_id) ? x.request_id : null,
          credits: null,
          reserved: 1,
          sources: [],
        });
      continue;
    }
    topics.add(x.batch);
    held += Math.max(1, Number.isSafeInteger(x.credits) ? x.credits : 0);
    if (valid) reported++;
    else uncertain = true;
    const good = x.phase === "CONCLUIDO" && valid;
    if (good) ensure(["OK", "FILTERED", "EMPTY"].includes(x.reason));
    const fresh = good && now < x.at + lifetime;
    if (good)
      ensure(
        Array.isArray(x.sources) &&
          x.sources.length <= 10 &&
          new Set(x.sources.map((s: Row) => s.rank)).size ===
            x.sources.length &&
          new Set(x.sources.map((s: Row) => s.url)).size === x.sources.length &&
          (x.reason === "OK") === x.sources.length > 0 &&
          exact(x.rejected, [...discards]) &&
          discards.every(
            (k) => Number.isSafeInteger(x.rejected[k]) && x.rejected[k] >= 0,
          ) &&
          (x.reason === "OK" ||
            (x.reason === "EMPTY") ===
              discards.every((k) => x.rejected[k] === 0)) &&
          x.sources.length + discards.reduce((n, k) => n + x.rejected[k], 0) <=
            10,
      );
    history.push({
      batch: x.batch,
      at: x.at,
      phase: phase(x, now),
      reason: x.reason,
      request_id: finiteId(x.request_id) ? x.request_id : null,
      credits:
        finiteId(x.request_id) &&
        Number.isSafeInteger(x.credits) &&
        x.credits >= 0
          ? x.credits
          : null,
      reserved: 1,
      until: good ? x.at + lifetime : null,
      rejected: good ? x.rejected : null,
      sources: fresh
        ? x.sources.map((s: Row) => {
            const indexed = projectEvidence(s, x.at, x.request_id, x.batch);
            const triage = screening(s);
            const observation = minimumObservation(
              x.batch,
              indexed.evidence.url,
            );
            if (observation) {
              const reason = "BLOQUEADO_LOTE_MINIMO";
              return {
                ...indexed,
                triage: excluded(triage) ? triage : reason,
                observation,
                NEXUS: {
                  ...indexed.NEXUS,
                  status: "NO-GO",
                  reason,
                  next: "Exigir prova de personalização unitária e envio direto ao consumidor para o piloto sem estoque",
                },
              };
            }
            if (excluded(triage))
              indexed.NEXUS.next = "Excluir da qualificação";
            else if (triage === "REVISAR_API" || triage === "REVISAR_CATALOGO")
              indexed.NEXUS.next =
                "Validar titularidade da fonte, escopo, custo e permissão de leitura";
            return { ...indexed, triage };
          })
        : [],
    });
  }
  // Never route an index observation when a conflicting receipt or a
  // disabled operator makes this projection unsafe.
  const readers = !!(await stmt(
    "SELECT count(*)=7 ok FROM operators WHERE enabled=1 AND name IN ('ATLAS','MERCURY','TITAN','IRIS','SENTINEL','APOLLO','NEXUS')",
  ).first("ok"));
  if (blocked || !readers) for (const entry of history) entry.sources = [];
  const options = recipes.filter((p) => !topics.has(p.id));
  const status = blocked
    ? "CONCILIAR"
    : held >= cap
      ? "LIMITE"
      : !options.length
        ? "ESGOTADO"
        : !armed(e, now)
          ? "DESLIGADO"
          : (await stmt("SELECT 1 WHERE " + allowed(e)).first())
            ? "PRONTO"
            : "BLOQUEADO";
  return {
    raw,
    old,
    seen,
    view: {
      cycle,
      pilot,
      held,
      reported: uncertain ? null : reported,
      cap,
      status,
      readers,
      revision: rows.length,
      history,
      options,
    },
  };
}
export async function batchStatus(e: PilotEnv) {
  if (!origin(e)) return null;
  try {
    return (await read(e, Date.now())).view;
  } catch {
    return {
      status: "CONCILIAR",
      history: [],
      options: [],
      held: null,
      reported: null,
      cap,
    };
  }
}

export async function runBatch(
  e: PilotEnv,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!origin(e) || !owner) return deny(403);
  const time = Date.now();
  const recipe = recipes.find((p) => p.id === b.batch);
  if (
    !recipe ||
    !exact(b, [
      "op",
      "id",
      "batch",
      "confirmation",
      "cycle",
      "revision",
      "used",
    ]) ||
    b.op !== "tavilyBatch" ||
    b.confirmation !== "ONE_FREE_BASIC_V2" ||
    !finiteId(b.id) ||
    !armed(e, time)
  )
    return deny();
  const { stmt } = repo(e);
  const prev = await read(e, time).catch(() => null);
  if (
    !prev ||
    prev.view.status !== "PRONTO" ||
    b.cycle !== prev.view.cycle ||
    b.revision !== prev.view.revision ||
    b.used !== prev.view.held ||
    b.used >= cap ||
    b.id === prev.old.id ||
    !prev.view.options.includes(recipe)
  )
    return deny();
  const row = {
    version: 2,
    at: time,
    id: b.id,
    batch: recipe.id,
    month: b.cycle,
    reserved: 1,
  };
  const name = prefix + b.id;
  const start = JSON.stringify({
    ...row,
    phase: "RESERVADO",
    reason: "PENDING",
  });
  const gate = allowed(e);
  const guard = async () =>
    armed(e, Date.now()) &&
    Date.now() >= time &&
    Date.now() - time < timeout &&
    !!(await stmt(
      "SELECT 1 FROM records WHERE name=? AND value=? AND " + gate,
      name,
      start,
    ).first());
  // Even concurrent different topics and different UUIDs compete for the same
  // revision. Count v1 plus all holds, across reloads, pauses and key changes.
  const taken = await stmt(
    "INSERT OR IGNORE INTO records(name,value) SELECT ?,? WHERE " +
      gate +
      " AND " +
      occupancy +
      "=? AND EXISTS(SELECT 1 FROM records WHERE name=? AND value=?)" +
      " AND (SELECT count(*) FROM records WHERE name GLOB '" +
      prefix +
      "*' AND json_extract(value,'$.month')=?) + ? < 30",
    name,
    start,
    b.revision,
    legacySlot,
    prev.raw,
    b.cycle,
    prev.view.pilot,
  ).run();
  if (taken.meta.changes !== 1) return deny();
  let request_id: string | null = null,
    credits: number | null = null,
    stage = "INCERTO",
    reason: Reason = "GUARD";
  let result: ReturnType<typeof collect> | undefined;
  try {
    ensure(await guard());
    reason = "TRANSPORT";
    const v = await basic(send, e.PROD_TAVILY_API_KEY!, recipe.query);
    reason = "RECEIPT";
    ensure(finiteId(v.request_id));
    request_id = v.request_id;
    reason = "CREDITS";
    ensure(
      Number.isSafeInteger(v.usage?.credits) &&
        v.usage.credits >= 0 &&
        v.usage.credits <= 100000,
    );
    credits = v.usage.credits;
    stage = "DIVERGENTE";
    reason = "RECEIPT_REPLAY";
    ensure(!prev.seen.has(request_id));
    reason = "CREDIT_MISMATCH";
    ensure(credits === 1);
    stage = "INTERROMPIDO";
    reason = "GUARD";
    ensure(await guard());
    stage = "INVALIDO";
    reason = "TRANSPORT";
    const rows = searchRows(v, recipe.query);
    result = collect(rows, e.PROD_TAVILY_API_KEY!);
    reason = !rows.length ? "EMPTY" : result.sources.length ? "OK" : "FILTERED";
    stage = "CONCLUIDO";
  } catch (err) {
    if (reason === "TRANSPORT") reason = reasonOf(err);
  }
  const write = (phase: string, why: Reason, ok = false) =>
    stmt(
      "UPDATE records SET value=? WHERE name=? AND value=?" +
        (ok ? " AND " + gate : ""),
      JSON.stringify({
        ...row,
        phase,
        reason: why,
        request_id,
        credits,
        ...(ok ? result : {}),
      }),
      name,
      start,
    ).run();
  try {
    const good = stage === "CONCLUIDO";
    const saved = await write(stage, reason, good);
    if (good && saved.meta.changes === 1) return Response.json({ ok: true });
    if (good) await write("INTERROMPIDO", "GUARD");
  } catch {
    /* Retain reservation on storage failure. Never resend. */
  }
  return deny();
}

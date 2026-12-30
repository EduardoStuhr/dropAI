import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { uuid } from "../sources/readers.ts";
import { ensure, exact } from "./contracts.ts";
import { condition, type PilotEnv } from "./tavily.ts";
import { batchStatus } from "./sourcing.ts";
import { approved } from "./primary-registry.ts";
import { excluded, grantFor, type Grant } from "./primary-policy.ts";
import { parsePage, restricted, routeFacts } from "./primary-facts.ts";

type Env = PilotEnv & {
  PROD_PRIMARY_READ_ENABLED?: string;
  PROD_GUBO_CATALOG_ENABLED?: string;
  PROD_GUBO_FREIGHT_ENABLED?: string;
};
const armed = (e: Env) =>
  e.AGENT_ENV === "production" &&
  e.PROD_ACCESS_AUTH_ENABLED === "true" &&
  Number(e.MAX_LEVEL) === 2 &&
  e.PROD_PRIMARY_READ_ENABLED === "true" &&
  e.PROD_TAVILY_ENABLED === "false" &&
  e.PROD_TAVILY_BATCH_ENABLED === "false" &&
  e.PROD_GUBO_FREIGHT_ENABLED !== "true" && e.PROD_GUBO_CATALOG_ENABLED === "false";
const prefix = "production/research/primary/v1/";
const guard = (e: Env) =>
  condition(e) +
  " AND EXISTS(SELECT 1 FROM operators WHERE name='IRIS' AND enabled=1)";
const duration = 10000;
const stages = [
  "RESERVADO",
  "ROBOTS",
  "PAGINA",
  "CONTEUDO",
  "INTERROMPIDO",
  "LIDO",
];
const deny = (status = 409) =>
  Response.json(
    {
      error:
        "Leitura retida. Confira o vínculo, a autorização e a etapa. Sem repetição.",
    },
    { status },
  );
// At most one reviewed route per receipt, in original index order.
// The final POST repeats selection from D1, never from client-supplied evidence.
function selected(row: Row) {
  if (
    row.phase !== "CONCLUIDO" ||
    row.reason !== "OK" ||
    !row.sources.length ||
    row.until <= Date.now() ||
    new Set(row.sources.map((s: Row) => s.evidence.rank)).size !==
      row.sources.length
  )
    return null;
  for (const { evidence, triage } of [...row.sources].sort(
    (a, b) => a.evidence.rank - b.evidence.rank,
  )) {
    if (excluded(triage)) continue;
    const route = grantFor(approved, evidence.url, row.batch);
    if (route) return { route, evidence };
  }
  return null;
}
async function candidate(e: Env, row: Row) {
  const picked = selected(row);
  if (!picked) return null;
  const {
    route,
    evidence: { receipt, rank, at, url },
  } = picked;
  const { stmt } = repo(e);
  const raw = await stmt(
    "SELECT name,value FROM records WHERE name GLOB 'production/research/tavily/v2/*' AND json_extract(value,'$.request_id')=? LIMIT 2",
    receipt,
  ).all<Row>();
  ensure(raw.results.length === 1);
  const { name, value } = raw.results[0],
    v = JSON.parse(value);
  ensure(
    v.at === at &&
      v.batch === row.batch &&
      v.phase === "CONCLUIDO" &&
      v.reason === "OK" &&
      v.credits === 1 &&
      v.sources.some((s: Row) => s.rank === rank && s.url === url),
  );
  const digest = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify([value, route])),
      ),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  return {
    name,
    value,
    digest,
    route,
    slot: prefix + receipt,
    evidence: {
      receipt,
      rank,
      url,
      entity: route.entity,
      batch: row.batch,
      grant: route.id,
      proof: route.proof,
      at,
      until: Math.min(row.until, Date.parse(route.until)),
      excluded: row.sources.length - 1,
    },
  };
}
export async function primaryStatus(e: Env, view: Row | null) {
  if (e.AGENT_ENV !== "production" || e.PROD_ACCESS_AUTH_ENABLED !== "true")
    return [];
  const entries = [];
  for (const row of view?.history ?? []) {
    if (selected(row)) entries.push(await statusFor(e, row));
  }
  return entries;
}
async function statusFor(e: Env, row: Row) {
  const none = { phase: "SEM_FONTE_VIGENTE", enabled: false };

  try {
    const c = await candidate(e, row);
    if (!c) return none;
    const { get, stmt } = repo(e),
      x = await get(c.slot);
    if (!x) {
      const enabled =
        armed(e) && !!(await stmt("SELECT 1 WHERE " + guard(e)).first());
      return {
        ...c.evidence,
        phase: enabled ? "PRONTO" : armed(e) ? "BLOQUEADO" : "DESLIGADO",
        enabled,
      };
    }
    ensure(
      x.version === 1 &&
        x.digest === c.digest &&
        x.receipt === c.evidence.receipt &&
        x.rank === c.evidence.rank &&
        x.url === c.evidence.url &&
        x.grant === c.route.id &&
        x.entity === c.route.entity &&
        stages.includes(x.phase) &&
        Number.isSafeInteger(x.started) &&
        x.started >= c.evidence.at &&
        x.started <= Date.now(),
    );
    const phase =
      x.phase === "RESERVADO" && Date.now() > x.started + duration
        ? "INCERTO"
        : x.phase;
    const state = { ...c.evidence, enabled: false, phase };
    if (phase !== "LIDO") return state;
    ensure(
      Number.isSafeInteger(x.observed) &&
        x.observed >= x.started &&
        x.observed <= Date.now() &&
        x.observed - x.started < duration &&
        Date.now() < state.until,
    );
    return { ...state, observed: x.observed, review: routeFacts(x.facts) };
  } catch {
    return { phase: "VINCULO_INVALIDO", enabled: false };
  }
}

// Restrictive subset. On non-root routes any nonempty Disallow blocks. No general path matching or crawler.
// Unknown access rules, missing groups and prohibitions win over Allow.
export function permitsRoute(raw: string, path: string) {
  let group = false;
  for (const line of raw.split(/[\r\n]/)) {
    const rule = line.split("#", 1)[0].trim();
    if (!rule) continue;
    const m = /^([\w-]+)\s*:\s*(.*)$/.exec(rule);
    if (!m) return false;
    const k = m[1].toLowerCase(),
      v = m[2].trim();
    if (k === "user-agent") {
      if (!/^(\*|[A-Za-z_-][\w-]*)$/.test(v)) return false;
      group = true;
    } else if (k === "disallow" && v) {
      if (
        path !== "/" ||
        !group ||
        !v.startsWith("/") ||
        /^\/\**\$?$/.test(v) ||
        v.startsWith("//") ||
        v.startsWith("/%") ||
        v.startsWith("/.")
      )
        return false;
    } else if (!["allow", "disallow", "sitemap"].includes(k)) return false;
  }
  return group;
}
async function loadPage(
  route: Grant,
  robots: boolean,
  signal: AbortSignal,
  send: typeof fetch,
) {
  const url = route.origin + (robots ? "/robots.txt" : route.path),
    mime = robots ? "text/plain" : "text/html";
  const r = await send(url, {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal,
    headers: { Accept: mime, "User-Agent": "DropAIReader/1.0" },
  });
  const cap = robots ? 512 * 1024 : 1024 * 1024;
  const type = (r.headers.get("content-type") ?? "")
    .toLowerCase()
    .split(";")
    .map((v) => v.trim());
  if (
    r.status !== 200 ||
    r.redirected ||
    r.headers.has("location") ||
    r.headers.has("refresh") ||
    r.headers.has("content-range") ||
    (r.url && r.url !== url) ||
    type[0] !== mime ||
    type.slice(1).some((s) => !/^charset\s*=\s*("?utf-8"?)$/.test(s)) ||
    restricted(r.headers.get("x-robots-tag") ?? "") ||
    Number(r.headers.get("content-length") ?? 0) > cap
  ) {
    await r.body?.cancel();
    throw Error();
  }
  const reader = r.body?.getReader();
  ensure(reader);
  const data = new Uint8Array(cap);
  let n = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      ensure(!signal.aborted && n + value.length <= cap);
      data.set(value, n);
      n += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  ensure(n > 0 && !signal.aborted);
  return new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(0, n));
}

export async function verifyPrimary(
  e: Env,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!owner || !armed(e)) return deny(403);
  if (
    !exact(b, ["op", "id", "receipt", "rank", "confirmation", "grant"]) ||
    b.op !== "primaryRead" ||
    typeof b.id !== "string" ||
    !uuid.test(b.id) ||
    b.confirmation !== "ONE_PUBLIC_PRIMARY_PERMITTED_ZERO_COST"
  )
    return deny();
  const rows = (await batchStatus(e))?.history.filter(
    (x: Row) => x.request_id === b.receipt,
  );
  if (rows?.length !== 1) return deny();
  const c = await candidate(e, rows[0]);
  if (
    !c ||
    c.route.id !== b.grant ||
    c.evidence.receipt !== b.receipt ||
    c.evidence.rank !== b.rank
  )
    return deny();
  const { route } = c;
  const { stmt } = repo(e),
    started = Date.now(),
    signal = AbortSignal.timeout(duration);
  const base = {
      ...c.evidence,
      version: 1,
      id: b.id,
      digest: c.digest,
      started,
    },
    start = JSON.stringify({ ...base, phase: "RESERVADO" });
  const sql =
    guard(e) +
    " AND EXISTS(SELECT 1 FROM records WHERE name=? AND value=?) AND unixepoch()*1000 < ?";
  const params = [c.name, c.value, c.evidence.until];
  const reserved = await stmt(
    "INSERT OR IGNORE INTO records(name,value) SELECT ?,? WHERE " + sql,
    c.slot,
    start,
    ...params,
  ).run();
  if (reserved.meta.changes !== 1) return deny();
  let phase = "INTERROMPIDO";
  async function check() {
    phase = "INTERROMPIDO";
    ensure(
      await stmt(
        "SELECT 1 FROM records WHERE name=? AND value=? AND " + sql,
        c!.slot,
        start,
        ...params,
      ).first(),
    );
    ensure(
      !signal.aborted &&
        Date.now() - started < duration &&
        Date.now() < c!.evidence.until &&
        armed(e),
    );
  }
  try {
    await check();
    phase = "ROBOTS";
    ensure(permitsRoute(await loadPage(route, true, signal, send), route.path));
    await check();
    phase = "PAGINA";
    const html = await loadPage(route, false, signal, send);
    phase = "CONTEUDO";
    const facts = await parsePage(html, route);
    await check();
    const observed = Date.now(),
      value = JSON.stringify({ ...base, observed, facts, phase: "LIDO" });
    const done = await stmt(
      "UPDATE records SET value=? WHERE name=? AND value=? AND " + sql,
      value,
      c.slot,
      start,
      ...params,
    ).run();
    if (done.meta.changes === 1) return Response.json({ ok: true });
  } catch {
    /* Record a closed stage only. Never propagate page data or exceptions. */
  }
  await stmt(
    "UPDATE records SET value=? WHERE name=? AND value=?",
    JSON.stringify({ ...base, phase }),
    c.slot,
    start,
  ).run();
  return deny();
}

// Only the official release calls this adapter. No URL, SKU, destination,
// service, quote ID or price is accepted from the client.
import { repo } from "../db.ts";
import { condition } from "../agents/tavily.ts";
import { exact } from "../agents/contracts.ts";
import { check, uuid } from "../sources/readers.ts";
import type { Row } from "../core.ts";
import {
  active,
  page,
  slot,
  verifyConnection,
  type CatalogEnv,
} from "./official-catalog.ts";
import { guboBody, safeStandardSku } from "./gubo.ts";
import { item, quoteView, regions, sku } from "./gubo-contract.ts";
import { matchDrafts } from "./variant-stock.ts";

const api = "https://api.gubo.com.br/v1";
const path = "/fretes/cotacoes";
const prefix = "production/gubo/manual-v2/";
const scope = "name GLOB '" + prefix + "*'";
const count = "(SELECT count(*) FROM records WHERE " + scope + ")";
const minute = 60000,
  ttl = 5 * minute,
  period = 30 * minute;
const confirmations = {
  renewCatalog: "ONE_CATALOG_REFRESH",
  quoteFreight: "ONE_FREIGHT_SE_UNIT",
  pollFreight: "ONE_PENDING_READ",
} as const;
type Action = keyof typeof confirmations;
// Keep the provider's exact spelling for the digest. Quote IDs have a separate contract.
const connectionId = (s: unknown): s is string =>
  typeof s === "string" &&
  (/^con_[A-Za-z0-9]{8,48}$/.test(s) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      s,
    ));
const qid = (s: unknown): s is string =>
  typeof s === "string" && /^cot_[a-zA-Z0-9]{8,48}$/.test(s);
const valid = (s: unknown): s is string =>
  typeof s === "string" && uuid.test(s);
const official = (e: CatalogEnv) =>
  e.AGENT_ENV === "production" &&
  e.PROD_ACCESS_AUTH_ENABLED === "true" &&
  Number(e.MAX_LEVEL) === 2;
const sql = (e: CatalogEnv) =>
  condition(e) +
  " AND EXISTS(SELECT 1 FROM operators WHERE name='IRIS' AND enabled=1)";
const gate = (e: CatalogEnv, action: Action) =>
  official(e) &&
  e.PROD_PRIMARY_READ_ENABLED === "false" &&
  e.PROD_TAVILY_ENABLED === "false" &&
  e.PROD_TAVILY_BATCH_ENABLED === "false" &&
  (action === "renewCatalog"
    ? active(e)
    : e.PROD_GUBO_FREIGHT_ENABLED === "true" &&
      e.PROD_GUBO_FREIGHT_CONFIRMED === "LIVE_FREIGHT_ONLY_ZERO_COST" &&
      /^gubo_live_[A-Za-z0-9_-]{16,256}$/.test(e.PROD_GUBO_FREIGHT_KEY ?? "") &&
      e.PROD_GUBO_FREIGHT_KEY !== e.PROD_GUBO_CATALOG_KEY);
const deny = (status = 409) =>
  Response.json(
    {
      error:
        "Operação retida. Confira a etapa e a revisão. Não repita a cotação.",
    },
    { status },
  );
const digest = async (s: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
const stages = [
  "RESERVADO",
  "CONEXAO",
  "ESCOPO",
  "CONEXAO_ID_FORMATO",
  "CONEXAO_DIVERGENTE",
  "CATALOGO",
  "ENVIO",
  "POLL",
  "CONTRATO",
  "PAUSA",
  "LIMITE",
  "LIDO",
  "PENDENTE",
  "PRONTA",
  "SEM_SERVICO",
  "FALHOU",
  "EXPIRADA",
];

// Re-validate the stored whitelist before projecting, matching or quoting.
function entries(c: Row) {
  check(
    Array.isArray(c.rows) && c.rows.length <= 10 && typeof c.more === "boolean",
  );
  const used = new Set<string>();
  for (const x of c.rows) {
    check(
      safeStandardSku({
        produto: x.product,
        cor: { codigo: x.color },
        tamanho: x.size,
        sku_padrao: x.standardSku,
        sku: x.boundSku,
      }) &&
        typeof x.available === "boolean" &&
        ((x.referenceCents === null && !x.available) ||
          (Number.isSafeInteger(x.referenceCents) &&
            x.referenceCents > 0 &&
            x.referenceCents <= 100000000)),
    );
    for (const code of new Set<string>([x.boundSku, x.standardSku])) {
      const n = code.toUpperCase();
      check(!used.has(n));
      used.add(n);
    }
  }
  return c.rows as Row[];
}
function safeRows(rows: Row[]) {
  for (const v of rows)
    for (const code of [v.standardSku, v.boundSku])
      check(
        !/gubo_|tvly|secret|token|senha|bearer|cpf|cnpj|auth|api_key|private|sk-|ghp_/i.test(
          code,
        ),
      );
  return rows;
}
async function state(e: CatalogEnv) {
  const { stmt } = repo(e);
  const latest = (what: string) =>
    "(SELECT value FROM records WHERE " +
    scope +
    " AND " +
    what +
    " ORDER BY rowid DESC LIMIT 1)";
  const row = await stmt(
    "SELECT (SELECT value FROM records WHERE name=?) legacy," +
      count +
      " revision," +
      latest("1") +
      " last," +
      latest("json_extract(value,'$.op')='renewCatalog'") +
      " catalog," +
      latest("json_extract(value,'$.op')!='renewCatalog'") +
      " freight",
    slot,
  ).first<Row>();
  check(row?.legacy);
  const now = Date.now(),
    v1 = JSON.parse(row.legacy),
    revision = row.revision;
  check(
    v1.phase === "LIDO" &&
      Number.isSafeInteger(v1.at) &&
      v1.at > 0 &&
      v1.at <= now &&
      Array.isArray(v1.variants) &&
      typeof v1.direct === "boolean",
  );
  const last = JSON.parse(row.last),
    cat = JSON.parse(row.catalog),
    q = JSON.parse(row.freight);
  for (const x of [last, cat, q])
    if (x)
      check(
        x.version === 2 &&
          valid(x.id) &&
          Object.hasOwn(confirmations, x.op) &&
          stages.includes(x.phase) &&
          Number.isSafeInteger(x.at) &&
          x.at >= v1.at &&
          x.at <= now,
      );
  check(!revision || last?.revision === revision);
  if (q)
    check(
      valid(q.catalogId) &&
        Number.isSafeInteger(q.sourceAt) &&
        q.sourceAt <= q.at &&
        q.deadline === q.sourceAt + ttl &&
        Number.isSafeInteger(q.start) &&
        q.start >= q.sourceAt &&
        q.start <= q.at &&
        Number.isSafeInteger(q.polls) &&
        q.polls >= 0 &&
        q.polls <= 3 &&
        (q.phase !== "PENDENTE" ||
          (qid(q.remote) &&
            Number.isSafeInteger(q.retryAt) &&
            q.retryAt > q.at)),
    );
  if (cat?.phase === "LIDO")
    check(
      typeof cat.connection === "string" &&
        /^[a-f0-9]{64}$/.test(cat.connection),
    );
  const busy = last?.phase === "RESERVADO";
  const fresh = cat?.phase === "LIDO" && cat.at + ttl > now;
  const variants = fresh ? safeRows(entries(cat)) : [];
  const variant = variants.find((x) => x.standardSku === sku);
  const pending = q?.phase === "PENDENTE" && q.deadline > now;
  const locked =
    q &&
    (q.phase === "PENDENTE"
      ? !pending || q.polls >= 3
      : !["PRONTA", "SEM_SERVICO", "EXPIRADA", "FALHOU"].includes(q.phase) &&
        q.postPossible !== false);
  const nextCatalog = (cat?.at ?? v1.at) + ttl;
  const nextQuote = q ? Math.max(q.start + period, q.result?.expires ?? 0) : 0;
  const ready =
    !busy &&
    revision < 5000 &&
    !!(await stmt("SELECT 1 WHERE " + sql(e)).first());
  const renew =
    ready && gate(e, "renewCatalog") && !pending && now >= nextCatalog;
  const quote =
    ready &&
    gate(e, "quoteFreight") &&
    !locked &&
    !pending &&
    now >= nextQuote &&
    !!variant?.available &&
    !cat.more &&
    cat.at + ttl > now + 35000 &&
    q?.catalogId !== cat.id;
  const poll =
    ready &&
    gate(e, "pollFreight") &&
    !!pending &&
    fresh &&
    !!variant?.available &&
    !cat.more &&
    q.polls < 3 &&
    qid(q.remote) &&
    cat?.id === q.catalogId;
  return {
    revision,
    legacy: row.legacy,
    v1,
    last,
    cat,
    q,
    variants,
    variant,
    fresh,
    renew,
    quote,
    poll,
    nextCatalog,
    nextQuote,
    pending,
    locked,
  };
}
function resultView(q: Row) {
  const v = q.result;
  check(
    typeof v.service === "string" &&
      [
        "correios",
        "correios-sedex",
        "jadlog",
        "jet",
        "loggi",
        "pax",
        "gfl",
        "imile",
        "outro",
      ].includes(v.service) &&
      Number.isSafeInteger(v.cents) &&
      v.cents > 0 &&
      v.cents <= 100000000 &&
      [v.days, v.productionDays, v.transitDays].every(
        (x) => Number.isSafeInteger(x) && x >= 0 && x <= 365,
      ) &&
      v.days === v.productionDays + v.transitDays &&
      Number.isSafeInteger(v.expires) &&
      v.expires > v.at &&
      v.expires <= v.at + 31 * minute,
  );
  return {
    service: v.service,
    cents: v.cents,
    days: v.days,
    productionDays: v.productionDays,
    transitDays: v.transitDays,
    expires: v.expires,
  };
}
export async function podStatus(e: CatalogEnv, requireShopReceipt = false) {
  const off = { phase: "SEM_RECIBO_VALIDO", enabled: false };
  if (!official(e)) return off;
  try {
    const s = await state(e),
      { last, cat, q, variants } = s,
      now = Date.now();
    const mappings =
      variants.length &&
      !cat.more &&
      e.PROD_SNAPSHOT_DOMAIN &&
      /^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/.test(e.PROD_SNAPSHOT_DOMAIN)
        ? await matchDrafts(
            { DB: e.DB, SHOP_DOMAIN: e.PROD_SNAPSHOT_DOMAIN, requireShopReceipt },
            variants,
            now,
          )
        : [];
    const result =
      q?.phase === "PRONTA" && q.result?.expires > now ? resultView(q) : null;
    const reason = s.locked
      ? "CONCILIAR"
      : s.pending
        ? "POLL_MANUAL"
        : !gate(e, "quoteFreight")
          ? "DESLIGADO"
          : !s.fresh
            ? "RENOVAR_CATALOGO"
            : !s.variant?.available || cat.more
              ? "SEM_VARIANTE_UNICA"
              : !s.quote
                ? "JANELA_OU_CONTROLE"
                : "PRONTO";
    return {
      revision: s.revision,
      legacyAt: s.v1.at,
      catalogRevision: cat?.revision ?? null,
      last: last ? { at: last.at, op: last.op, phase: last.phase } : null,
      phase: s.fresh
        ? "LIDO"
        : cat && cat.phase !== "LIDO"
          ? cat.phase
          : "EXPIRADO",
      enabled: s.renew,
      nextCatalog: s.nextCatalog,
      at: cat?.at ?? s.v1.at,
      until: s.fresh ? cat.at + ttl : null,
      more: s.fresh ? cat.more : null,
      variants: variants.map((x, i) => ({
        sku: x.standardSku,
        boundSku: x.boundSku,
        available: x.available,
        cents: x.referenceCents,
        stock: null,
        capacity: null,
        mapping: mappings[i] ?? null,
      })),
      freight: {
        sku,
        reason,
        revision: q?.revision ?? null,
        referenceAt: q?.sourceAt ?? null,
        sameCatalog: !!q && q.catalogId === cat?.id,
        cep: regions.SE,
        units: 1,
        phase:
          q?.phase === "PRONTA" && !result
            ? "EXPIRADA"
            : q?.phase === "PENDENTE" && !s.pending
              ? "EXPIRADA"
              : (q?.phase ?? "SEM_COTACAO"),
        at: q?.at ?? null,
        result,
        quote: s.quote,
        poll: s.poll,
        retryAt: s.pending ? q.retryAt : null,
        deadline: s.pending ? q.deadline : null,
        polls: q?.polls ?? 0,
        reconcile: !!s.locked,
        nextQuote: s.nextQuote,
      },
      APOLLO: { acquisition: null, landed: null, cac: null, margin: null },
      NEXUS: { finalist: false, approved: false },
    };
  } catch {
    return off;
  }
}

function inspect(
  q: Row,
  r: Response,
  previous: Row | null,
  alias: string,
  now: number,
) {
  check(
    q.objeto === "cotacao_frete" &&
      qid(q.id) &&
      (!previous || q.id === previous.remote) &&
      q.simulada === false &&
      [regions.SE, "01310100"].includes(q.cep) &&
      q.entrega?.preferencia === "mais_barata",
  );
  item(q, alias, false);
  const location = r.headers.get("Location"),
    route = path + "/" + q.id;
  if (location !== null)
    check(location === api + route || location === "/v1" + route);
  if (q.situacao === "pendente") {
    check(
      (previous ? r.status === 200 : r.status === 202 && location !== null) &&
        !q.erro &&
        !q.escolha,
    );
    const delay = r.headers.get("Retry-After");
    check(
      delay !== null && /^[1-9]\d{0,2}$/.test(delay) && Number(delay) <= 300,
    );
    return {
      phase: "PENDENTE",
      remote: q.id,
      retryAt: now + 1000 * Number(delay),
    };
  }
  check(r.status === (previous ? 200 : 201));
  if (previous && ["falhou", "expirada"].includes(q.situacao))
    return { phase: q.situacao === "falhou" ? "FALHOU" : "EXPIRADA" };
  if (
    q.situacao === "pronta" &&
    q.erro === null &&
    q.escolha === null &&
    q.sem_escolha?.codigo === "frete_indisponivel" &&
    Array.isArray(q.opcoes) &&
    !q.opcoes.length
  )
    return { phase: "SEM_SERVICO" };
  check(
    typeof q.valida_ate === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
        q.valida_ate,
      ) &&
      q.pacote?.pecas === 1 &&
      q.escolha?.prazo_em_risco === false,
  );
  const result = quoteView(q, "SE", alias, now);
  check(
    result.productionDays === 7 &&
      result.service !== "outro" &&
      q.recomendacoes?.mais_barata === result.service,
  );
  return { phase: "PRONTA", result };
}

export async function manualGubo(
  e: CatalogEnv,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!owner || !official(e)) return deny(403);
  const op: Action = b.op;
  if (
    !exact(b, ["op", "revision", "id", "confirmation"]) ||
    typeof op !== "string" ||
    !Object.hasOwn(confirmations, op) ||
    !valid(b.id) ||
    b.confirmation !== confirmations[op] ||
    !gate(e, op)
  )
    return deny();
  const s = await state(e).catch(() => null);
  const read = op === "renewCatalog",
    poll = op === "pollFreight";
  if (
    !s ||
    b.revision !== s.revision ||
    !(read ? s.renew : poll ? s.poll && Date.now() >= s.q.retryAt : s.quote)
  )
    return deny();
  const { stmt } = repo(e),
    revision = s.revision + 1,
    at = Date.now(),
    key = prefix + b.id;
  const deadline = read ? at + 15000 : poll ? s.q.deadline : s.cat.at + ttl;
  const base = {
    version: 2,
    id: b.id,
    revision,
    at,
    op,
    confirmation: b.confirmation,
    phase: "RESERVADO",
    ...(!read
      ? {
          catalogId: s.cat.id,
          sourceAt: s.cat.at,
          start: poll ? s.q.start : at,
          deadline,
          polls: poll ? s.q.polls + 1 : 0,
        }
      : {}),
  };
  const raw = JSON.stringify(base);
  const guard =
    sql(e) +
    " AND EXISTS(SELECT 1 FROM records WHERE name=? AND value=?) AND " +
    count +
    "=?";
  const reserve = await stmt(
    "INSERT OR IGNORE INTO records(name,value) SELECT ?,? WHERE " + guard,
    key,
    raw,
    slot,
    s.legacy,
    s.revision,
  ).run();
  if (reserve.meta.changes !== 1) return deny();
  const auth = read ? e.PROD_GUBO_CATALOG_KEY! : e.PROD_GUBO_FREIGHT_KEY!;
  const signal = AbortSignal.timeout(read ? 15000 : poll ? 15000 : 35000);
  const cas = "name=? AND value=? AND " + guard;
  const args = [key, raw, slot, s.legacy, revision];
  let phase = "PAUSA",
    postPossible = poll;
  async function boundary() {
    phase = "PAUSA";
    check(await stmt("SELECT 1 FROM records WHERE " + cas, ...args).first());
    check(!signal.aborted && Date.now() < deadline && gate(e, op));
  }
  try {
    await boundary();
    phase = "CONEXAO";
    const headers = {
      Accept: "application/json",
      Authorization: "Bearer " + auth,
    };
    const opts: RequestInit = {
      method: "GET",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal,
      headers,
    };
    const r = await send(api + "/conexao", { ...opts });
    check(
      r.status === 200 &&
        !r.headers.has("Location") &&
        (!r.url || r.url === api + "/conexao"),
    );
    const c = await guboBody(r, "producao");
    phase = "ESCOPO";
    verifyConnection(c, auth, read ? "catalogo:ler" : "fretes:cotar");
    check(!c.erro);
    phase = "CONEXAO_ID_FORMATO";
    check(connectionId(c.id));
    const connection = await digest(c.id);
    if (!read) {
      phase = "CONEXAO_DIVERGENTE";
      check(connection === s.cat.connection);
    }
    if (op === "quoteFreight") {
      phase = "LIMITE";
      const used = c.consumo_hoje?.cotacoes,
        max = c.limites?.cotacoes_por_dia;
      check(
        Number.isSafeInteger(used) &&
          used >= 0 &&
          Number.isSafeInteger(max) &&
          used < Math.min(max, 1000) &&
          Number.isSafeInteger(c.limites?.cotar_por_minuto) &&
          c.limites.cotar_por_minuto > 0,
      );
    }
    const url =
      api +
      (read
        ? "/catalogo/variantes?limite=10"
        : poll
          ? path + "/" + s.q.remote
          : path);
    if (op === "quoteFreight") {
      opts.method = "POST";
      opts.headers = { ...headers, "Content-Type": "application/json" };
      opts.body = JSON.stringify({
        cep: regions.SE,
        itens: [{ sku: s.variant!.boundSku, quantidade: 1 }],
        entrega: { preferencia: "mais_barata" },
      });
    }
    await boundary();
    phase = read ? "CATALOGO" : poll ? "POLL" : "ENVIO";
    postPossible = !read;
    const res = await send(url, opts);
    if (res.status === 429) phase = "LIMITE";
    check(
      (!res.url || res.url === url) &&
        (read || poll ? res.status === 200 : [201, 202].includes(res.status)) &&
        (!read || !res.headers.has("Location")),
    );
    phase = "CONTRATO";
    const data = await guboBody(res, "producao");
    let fields: Row;
    if (read) {
      check(!data.erro);
      const rows = safeRows(page(data));
      entries({ rows, more: data.tem_mais });
      fields = { phase: "LIDO", connection, rows, more: data.tem_mais };
    } else {
      const alias = s.cat.rows.find(
        (x: Row) => x.standardSku === sku,
      )?.boundSku;
      check(typeof alias === "string");
      fields = inspect(data, res, poll ? s.q : null, alias, Date.now());
    }
    await boundary();
    const done = await stmt(
      "UPDATE records SET value=? WHERE " + cas,
      JSON.stringify({ ...base, ...fields }),
      ...args,
    ).run();
    if (done.meta.changes === 1) return Response.json({ ok: true });
  } catch {
    /* No upstream message, headers, body or exception enters the record. */
  }
  await stmt(
    "UPDATE records SET value=? WHERE name=? AND value=?",
    JSON.stringify({ ...base, phase, postPossible }),
    key,
    raw,
  ).run();
  return deny();
}

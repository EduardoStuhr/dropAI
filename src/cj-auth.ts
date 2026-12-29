// Capability created only after Access and the independent Admin session.
// Never expose an unseal primitive, a generic URL, or provider replies to agents.
import {
  c4Sku,
  detailScope,
  detailCheck,
  type DetailResult,
} from "./cj-variant.ts";
import { CJError, cjJSON, readCJ, root, type CJ } from "./cj.ts";
import {
  check,
  iso,
  logisticsRequest,
  ttl,
  uuid,
  type Logistics,
} from "./sources/readers.ts";
import { repo } from "./db.ts";
import type { Row } from "./core.ts";
import type { IdentityBindings } from "./access.ts";

export interface CJBindings {
  CJ_DETAILS_ENABLED?: string;
  CJ_API_KEY?: string;
  CJ_VAULT_KEY?: string;
  CJ_AUTH_ENABLED?: string;
  CJ_LINK_ENABLED?: string;
  CJ_STOCK_ENABLED?: string;
  CJ_FREIGHT_ENABLED?: string;
  CJ_LOGISTICS_REQUEST_POINTS?: string;
  CJ_LOGISTICS_DAILY_POINTS?: string;
  CJ_TOTAL_DAILY_POINTS?: string;
}
type Env = CJ & IdentityBindings & CJBindings & { DB: D1Database };
type Mode = "issue" | "refresh";
const day = 86400000,
  minute = 60000;
const live =
  "(SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')";
const encoder = new TextEncoder();
const b64 = (data: Uint8Array) => btoa(String.fromCharCode(...data));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const blocked = (message = "Autenticação CJ bloqueada"): never => {
  throw new CJError(message);
};
function vaultBytes(value?: string) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9+/]{43}=$/.test(value))
    return null;
  const raw = bytes(value);
  return raw.length === 32 && new Set(raw).size >= 16 && b64(raw) === value
    ? raw
    : null;
}
function expiry(s: unknown) {
  if (
    typeof s !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(s)
  )
    return blocked("Validade CJ inválida");
  const [year, month, date] = s.slice(0, 10).split("-").map(Number);
  if (
    date < 1 ||
    date > new Date(Date.UTC(year, month, 0)).getUTCDate() ||
    Number(s.slice(11, 13)) > 23
  )
    return blocked("Validade CJ inválida");
  const n = Date.parse(s);
  if (
    !Number.isSafeInteger(n) ||
    n <= Date.now() + minute ||
    n > Date.now() + 181 * day
  )
    return blocked("Validade CJ inválida");
  return n;
}
const token = (s: unknown): s is string =>
  typeof s === "string" && /^[!-~]{1,1024}$/.test(s);
function validate(data: Row) {
  if (
    !token(data?.accessToken) ||
    !token(data?.refreshToken) ||
    data.accessToken === data.refreshToken
  )
    return blocked("Contrato de autenticação CJ inválido");
  return {
    access: data.accessToken,
    refresh: data.refreshToken,
    expires: expiry(data.accessTokenExpiryDate),
    refreshUntil: expiry(data.refreshTokenExpiryDate),
  };
}
function modeFor(last: Row | null, now: number): Mode | null {
  if (!last) return "issue";
  if (last.expires > now + minute) return null;
  return last.refresh_until > now + minute ? "refresh" : "issue";
}
export function ownerCJ(e: Env, send: typeof fetch = fetch) {
  const { stmt, limit } = repo(e);
  const key = vaultBytes(e.CJ_VAULT_KEY);
  const scoped =
    e.AGENT_ENV === "qa" &&
    e.QA_ACCESS_AUTH_ENABLED === "true" &&
    !!e.QA_ACCESS_HOSTNAME &&
    !!e.ACCESS_AUD &&
    !!e.ACCESS_TEAM_DOMAIN &&
    !!e.ACCESS_OWNER_SUB &&
    !!e.ACCESS_OWNER_EMAIL;
  const present =
    typeof e.CJ_API_KEY === "string" && /^[!-~]{1,200}$/.test(e.CJ_API_KEY);
  const rotated = e.CJ_ROTATED === "true";
  const configured =
    scoped &&
    rotated &&
    present &&
    !!key &&
    e.CJ_API_KEY !== e.CJ_VAULT_KEY &&
    !e.CJ_ACCESS_TOKEN &&
    !e.CJ_TOKEN_EXPIRES_AT;
  const auth = configured && e.CJ_AUTH_ENABLED === "true";
  const read =
    configured &&
    e.CJ_DETAILS_ENABLED !== "true" &&
    e.CJ_READ_ENABLED === "true" &&
    e.CJ_DAILY_POINTS === "10" &&
    e.CJ_REQUEST_POINTS === "10";
  const getKey = () =>
    crypto.subtle.importKey("raw", key!, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  const aad = (r: Row) =>
    encoder.encode(
      JSON.stringify([
        "dropai-qa/cj/v1",
        e.QA_ACCESS_HOSTNAME,
        e.ACCESS_TEAM_DOMAIN,
        e.ACCESS_AUD,
        e.ACCESS_OWNER_SUB,
        e.ACCESS_OWNER_EMAIL,
        e.CJ_API_KEY,
        r.id,
        r.mode,
        r.prepared,
        r.expires ?? null,
        r.refresh_until ?? null,
      ]),
    );
  async function seal(r: Row, value: Row) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad(r), tagLength: 128 },
      await getKey(),
      encoder.encode(JSON.stringify(value)),
    );
    return [b64(iv), b64(new Uint8Array(sealed))];
  }
  async function open(r: Row) {
    try {
      const clear = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: bytes(r.iv),
          additionalData: aad(r),
          tagLength: 128,
        },
        await getKey(),
        bytes(r.sealed),
      );
      return JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(clear),
      );
    } catch {
      return blocked("Cofre CJ indisponível • revisar isolamento");
    }
  }
  const lastPair = () =>
    stmt(
      "SELECT * FROM cj_auth WHERE state='complete' ORDER BY started DESC LIMIT 1",
    ).first<Row>();
  const available = async () =>
    !!(await stmt("SELECT 1 WHERE " + live).first());
  async function status() {
    const now = Date.now();
    const [last, attempt, prep] = await Promise.all([
      lastPair(),
      stmt(
        "SELECT state,mode,started,status FROM cj_auth WHERE started IS NOT NULL ORDER BY started DESC LIMIT 1",
      ).first<Row>(),
      stmt(
        "SELECT id,mode,prepared FROM cj_auth WHERE state='prepared' AND prepared>? ORDER BY prepared DESC LIMIT 1",
        now - 2 * minute,
      ).first<Row>(),
    ]);
    const next = modeFor(last, now);
    const cooldown = attempt ? attempt.started + day : 0;
    const allowed = auth && attempt?.state !== "pending" && cooldown <= now;
    return {
      present,
      rotated,
      vault: !!key,
      auth,
      read,
      ready: read && !next && attempt?.state !== "pending",
      expires: last?.expires ?? null,
      refreshUntil: last?.refresh_until ?? null,
      last: attempt,
      cooldown,
      next: allowed ? next : null,
      prepared: allowed && prep?.mode === next ? prep : null,
    };
  }
  async function change(op: string, id: string, mode: Mode) {
    if (
      !auth ||
      !["issue", "refresh"].includes(mode) ||
      !["prepareCJ", "confirmCJ"].includes(op) ||
      !(await available())
    )
      return blocked();
    const now = Date.now();
    const row = await stmt("SELECT * FROM cj_auth WHERE id=?", id).first<Row>();
    if (row) {
      if (row.mode !== mode) return blocked();
      if (row.state === "complete") return { replayed: true };
      if (row.state !== "prepared" || row.prepared <= now - 2 * minute)
        return blocked("Ação expirada ou já registrada");
      if (op === "prepareCJ") return { replayed: true };
    }
    const last = await lastPair();
    if (modeFor(last, now) !== mode)
      return blocked("Operação desnecessária ou expirada");
    // No automatic recovery after an ambiguous send. One attempt per rolling 24 h.
    const fence =
      live +
      " AND NOT EXISTS(SELECT 1 FROM cj_auth WHERE started>? OR state='pending')";
    if (op === "prepareCJ") {
      if (!(await limit("cj-prep/" + Math.floor(now / day), 12)))
        return blocked("Limite de preparações CJ");
      const [iv, sealed] = await seal(
        { id, mode, prepared: now },
        { prepare: true },
      );
      const reserved = await stmt(
        `INSERT OR IGNORE INTO cj_auth(id,mode,state,prepared,iv,sealed)
     SELECT ?,?,'prepared',?,?,? WHERE ${fence} AND NOT EXISTS(SELECT 1 FROM cj_auth WHERE state='prepared' AND prepared>?)`,
        id,
        mode,
        now,
        iv,
        sealed,
        now - day,
        now - 2 * minute,
      ).run();
      if (!reserved.meta.changes)
        return blocked("Preparação existente, pausa ou intervalo de 24 h");
      return { prepared: true };
    }
    if (!row || !(await open(row)).prepare) return blocked();
    // Authenticate the stored envelope even if both dates indicate expiry.
    const previous = last ? await open(last) : null;
    if (modeFor(last, Date.now()) !== mode) return blocked("Operação expirada");
    if (mode === "refresh" && !token(previous?.refresh)) return blocked();
    const start = Date.now();
    const claim = await stmt(
      `UPDATE cj_auth SET state='pending',started=? WHERE id=? AND state='prepared' AND prepared>? AND ${fence}
    AND NOT EXISTS(SELECT 1 FROM supplier_reads WHERE started>? OR (state='pending' AND started>?))`,
      start,
      id,
      start - 2 * minute,
      start - day,
      start - 1100,
      start - 20000,
    ).run();
    if (!claim.meta.changes) return blocked("Pausa, concorrência ou limite CJ");
    try {
      if (
        !(await stmt(
          "SELECT 1 FROM cj_auth WHERE id=? AND state='pending' AND " + live,
          id,
        ).first())
      )
        return blocked("Pausa ativa");
      const renewal = mode === "refresh";
      const res = await send(
        root +
          "authentication/" +
          (renewal ? "refreshAccessToken" : "getAccessToken"),
        {
          method: "POST",
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            renewal
              ? { refreshToken: previous.refresh }
              : { apiKey: e.CJ_API_KEY },
          ),
        },
      );
      const pair = validate(await cjJSON(res, 16384));
      if (
        [pair.access, pair.refresh].some(
          (x) => x === e.CJ_API_KEY || x === e.CJ_VAULT_KEY,
        )
      )
        return blocked("Contrato de autenticação CJ inválido");
      const encrypted = await seal(
        { ...row, expires: pair.expires, refresh_until: pair.refreshUntil },
        { access: pair.access, refresh: pair.refresh },
      );
      const saved = await stmt(
        "UPDATE cj_auth SET state='complete',finished=?,expires=?,refresh_until=?,iv=?,sealed=?,status='Par armazenado' WHERE id=? AND state='pending' AND " +
          live,
        Date.now(),
        pair.expires,
        pair.refreshUntil,
        ...encrypted,
        id,
      ).run();
      if (!saved.meta.changes)
        return blocked("Pausa ou persistência interrompida");
      return { stored: true, expires: pair.expires };
    } catch (err) {
      const message =
        err instanceof CJError
          ? err.message
          : "Falha de autenticação CJ • verificar antes de repetir";
      await stmt(
        "UPDATE cj_auth SET state='failed',status=?,finished=? WHERE id=? AND state='pending'",
        message,
        Date.now(),
        id,
      ).run();
      return blocked(message);
    }
  }
  async function variant(id: string) {
    if (!read || !(await available())) return blocked("Leitura C4 bloqueada");
    const last = await lastPair();
    if (!last || modeFor(last, Date.now()))
      return blocked("Autenticação manual necessária");
    const pair = await open(last);
    if (!token(pair.access)) return blocked();
    return readCJ(
      {
        DB: e.DB,
        CJ_ACCESS_TOKEN: pair.access,
        CJ_TOKEN_EXPIRES_AT: new Date(last.expires).toISOString(),
        CJ_ROTATED: e.CJ_ROTATED,
        CJ_READ_ENABLED: e.CJ_READ_ENABLED,
        CJ_DAILY_POINTS: e.CJ_DAILY_POINTS,
        CJ_REQUEST_POINTS: e.CJ_REQUEST_POINTS,
      },
      "variant",
      id,
      send,
      true,
      e.CJ_LINK_ENABLED === "true"
        ? async (vid, started) => {
            const [iv, sealed] = await seal(
              { id, prepared: started, mode: "variant:C4" },
              { vid },
            );
            return stmt(
              "INSERT INTO cj_links(id,started,iv,sealed) SELECT id,started,?,? FROM supplier_reads WHERE id=? AND started=? AND state='complete' AND scope='C4:CN-BR:1:variant'",
              iv,
              sealed,
              id,
              started,
            );
          }
        : undefined,
    );
  }
  const logisticsLimit = ["10", "20"].includes(
    e.CJ_LOGISTICS_DAILY_POINTS || "",
  )
    ? Number(e.CJ_LOGISTICS_DAILY_POINTS)
    : 0;
  const totalLimit = ["20", "30"].includes(e.CJ_TOTAL_DAILY_POINTS || "")
    ? Number(e.CJ_TOTAL_DAILY_POINTS)
    : 0;
  const allowed = (kind: Logistics) =>
    configured &&
    e.CJ_LINK_ENABLED === "true" &&
    (kind === "stock"
      ? e.CJ_STOCK_ENABLED === "true"
      : kind === "freight" && e.CJ_FREIGHT_ENABLED === "true") &&
    logisticsLimit >= 10 &&
    totalLimit >= 20 &&
    e.CJ_LOGISTICS_REQUEST_POINTS === "10";
  async function logisticsStatus() {
    const info = await status();
    const used =
      (await stmt(
        "SELECT coalesce(sum(points),0) n FROM supplier_reads WHERE day=?",
        iso(Date.now()),
      ).first<number>("n")) || 0;
    return {
      stock: allowed("stock"),
      freight: allowed("freight"),
      totalLimit,
      logisticsLimit,
      used,
      active:
        !!info.expires &&
        info.expires > Date.now() + minute &&
        info.last?.state !== "pending",
    };
  }
  async function logistics(
    kind: Logistics,
    id: string,
    linkId: string,
    guard: () => Promise<void>,
  ) {
    check(
      allowed(kind) &&
        uuid.test(id) &&
        uuid.test(linkId) &&
        (await available()),
      "Logística desativada ou em pausa",
    );
    const last = await lastPair();
    if (!last || modeFor(last, Date.now()))
      return blocked("Autenticação manual necessária");
    const link = await stmt(
      `SELECT l.* FROM cj_links l JOIN supplier_reads r USING(id,started)
       WHERE l.id=? AND r.scope='C4:CN-BR:1:variant' AND r.state='complete' AND r.points=10 AND l.started>?`,
      linkId,
      Date.now() - ttl,
    ).first<Row>();
    check(link, "Sem vínculo C4 fresco");
    const { vid } = await open({
      ...link,
      mode: "variant:C4",
      prepared: link.started,
    });
    const pair = await open(last);
    check(
      token(pair.access) &&
        typeof vid === "string" &&
        /^[A-Za-z0-9_-]{1,200}$/.test(vid),
    );
    await guard();
    const now = Date.now(),
      dayKey = iso(now),
      scope = "L1:CN-BR:1:" + kind;
    check(
      iso(link.started) === dayKey &&
        link.started <= now &&
        link.started > now - ttl,
      "Vínculo C4 fora da janela",
    );
    // Same atomic points ledger as C4. At most one of each extra read per UTC day.
    const inserted = await stmt(
      `INSERT OR IGNORE INTO supplier_reads(id,scope,day,points,started,state)
    SELECT ?,?,?,10,?,'pending' WHERE ${live}
    AND 10+(SELECT coalesce(sum(points),0) FROM supplier_reads WHERE day=?)<=?
    AND 10+(SELECT coalesce(sum(points),0) FROM supplier_reads WHERE day=? AND scope LIKE 'L1:%')<=?
    AND NOT EXISTS(SELECT 1 FROM supplier_reads WHERE (scope=? AND day=?) OR started>? OR (state='pending' AND started>?))
    AND NOT EXISTS(SELECT 1 FROM cj_auth WHERE state='pending' OR started>? OR finished>?)`,
      id,
      scope,
      dayKey,
      now,
      dayKey,
      totalLimit,
      dayKey,
      logisticsLimit,
      scope,
      dayKey,
      now - 1100,
      now - 20000,
      now - 1100,
      now - 1100,
    ).run();
    check(
      inserted.meta.changes,
      "Limite CJ, intervalo ou leitura já registrada",
    );
    try {
      await guard();
      check(
        (await available()) &&
          link.started > Date.now() - ttl &&
          last.expires > Date.now() + minute,
      );
      const body = await logisticsRequest(kind, vid, pair.access, send);
      await guard();
      check(link.started > Date.now() - ttl, "Vínculo expirado");
      const saved = await stmt(
        "UPDATE supplier_reads SET state='complete',summary=? WHERE id=? AND state='pending' AND " +
          live,
        JSON.stringify({
          source: "CJ API 2.0",
          kind,
          observed: now,
          reference: linkId,
          body,
        }),
        id,
      ).run();
      check(saved.meta.changes, "Pausa ativa");
      return { body, observed: now };
    } catch (err) {
      await stmt(
        "UPDATE supplier_reads SET state='failed' WHERE id=? AND state='pending'",
        id,
      ).run();
      throw err;
    }
  }
  // Exclusive, opt-in QA window. Uses the same ten-point bucket as variant/query.
  const manual = `${live} AND (SELECT json_extract(value,'$.scheduled')=0 FROM records WHERE name='control')`;
  const detailEnabled =
    configured &&
    e.CJ_DETAILS_ENABLED === "true" &&
    e.CJ_READ_ENABLED === "false" &&
    !auth &&
    e.CJ_STOCK_ENABLED !== "true" &&
    e.CJ_FREIGHT_ENABLED !== "true" &&
    e.CJ_DAILY_POINTS === "10" &&
    e.CJ_REQUEST_POINTS === "10";
  async function probe(id: string, utc: string) {
    check(
      detailEnabled &&
        uuid.test(id) &&
        utc === iso(Date.now()) &&
        (await available()),
    );
    const last = await lastPair();
    check(last && !modeFor(last, Date.now()));
    const pair = await open(last);
    check(token(pair.access));
    const now = Date.now();
    const claim = await stmt(
      `INSERT OR IGNORE INTO supplier_reads(id,scope,day,points,started,state)
      SELECT ?,?,?,10,?,'pending' WHERE ${manual}
      AND NOT EXISTS(SELECT 1 FROM supplier_reads WHERE day=? OR started>? OR state='pending')
      AND NOT EXISTS(SELECT 1 FROM cj_auth WHERE state='pending' OR started>? OR finished>?)
      AND ?=(SELECT id FROM cj_auth WHERE started IS NOT NULL ORDER BY started DESC LIMIT 1)`,
      id,
      detailScope,
      utc,
      now,
      utc,
      now - 1100,
      now - 1100,
      now - 1100,
      last.id,
    ).run();
    check(claim.meta.changes === 1);
    let result: DetailResult = "interrupted";
    if (
      (await stmt("SELECT 1 WHERE " + manual).first()) &&
      iso(Date.now()) === utc &&
      last.expires > Date.now() + minute
    ) {
      const signal = AbortSignal.timeout(8000);
      result = await detailCheck(
        () =>
          send(root + "product/query?variantSku=" + c4Sku, {
            method: "GET",
            redirect: "error",
            signal,
            headers: { "CJ-Access-Token": pair.access },
          }),
        signal,
      );
    }
    const saved = await stmt(
      "UPDATE supplier_reads SET state=?,summary=? WHERE id=? AND scope=? AND state='pending' AND " +
        live,
      result === "match" ? "complete" : "failed",
      JSON.stringify({ result }),
      id,
      detailScope,
    ).run();
    if (!saved.meta.changes) {
      await stmt(
        "UPDATE supplier_reads SET state='failed' WHERE id=? AND scope=? AND state='pending'",
        id,
        detailScope,
      ).run();
      return "interrupted" as const;
    }
    return result;
  }
  return {
    status,
    change,
    variant,
    logisticsStatus,
    logistics,
    detailEnabled,
    probe,
  };
}

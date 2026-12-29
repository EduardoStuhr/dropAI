import { laboratory, type Lab } from "./policy.ts";
import { repo } from "./db.ts";
import {
  access,
  ReadError,
  VERSION,
  ready,
  openReader,
  kinds,
  type Shop,
  type Kind,
} from "./shopify.ts";
import type { Row } from "./core.ts";
type Env = Shop & Lab & { DB: D1Database };
const live =
  "(SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')";
const fence =
  "store=? AND run=? AND owner=? AND state='open' AND lease>? AND " + live;
const limit = 2000;
// A snapshot is published by moving a single per-store pointer. Readers never use staging rows.
export async function shopStatus(e: Env) {
  if (!e.SHOP_DOMAIN) return null;
  const { stmt } = repo(e),
    s = e.SHOP_DOMAIN;
  let current = await stmt(
    "SELECT r.run,finished,policy,pages,r.version,r.started,r.points,r.stage FROM shop_active a JOIN shop_runs r USING(store,run) WHERE a.store=? AND state='complete'",
    s,
  ).first<Row>();
  const last = await stmt(
    "SELECT run,stage,pages,state,resume,error,policy,points,started,lease FROM shop_runs WHERE store=? ORDER BY rowid DESC LIMIT 1",
    s,
  ).first<Row>();
  if (!current && !last) return null;
  function checked(raw: string) {
    try {
      const p = JSON.parse(raw);
      if (laboratory(e)) return p;
      if (
        !Array.isArray(p?.granted) ||
        !p.granted.every((v: unknown) => typeof v === "string")
      )
        return null;
      const checked = access(p.granted);
      if (
        Object.keys(p).some((k) => !Object.hasOwn(checked, k)) ||
        ["extra", "missing"].some(
          (k) =>
            Object.hasOwn(p, k) &&
            JSON.stringify(p[k]) !== JSON.stringify((checked as Row)[k]),
        )
      )
        return null;
      if (p.allowed !== checked.allowed || p.locations !== checked.locations)
        return null;
      return {
        ...checked,
        extra: checked.extra.length ? ["escopo adicional"] : [],
        granted: checked.granted.filter((x) =>
          ["read_products", "read_inventory", "read_locations"].includes(x),
        ),
      };
    } catch {
      return null;
    }
  }
  const policy = checked(current?.policy);
  if (
    current &&
    !laboratory(e) &&
    (!policy?.allowed ||
      current.stage !== "verify" ||
      current.version !== VERSION ||
      !Number.isSafeInteger(current.started) ||
      current.started <= 0 ||
      !Number.isSafeInteger(current.finished) ||
      current.finished > Date.now() ||
      current.started > current.finished ||
      current.pages < 2 ||
      current.points <= 0 ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(current.run))
  )
    current = null;
  if (
    last?.error &&
    !/^(?:Shopify HTTP [45]\d\d|GraphQL incompleto(?: ou inválido)?|Shopify • (?:limite de consultas|versão divergente|lote ou validade esgotada|limite de custo do lote|paginação inválida|paginação duplicada)|Revise os escopos de leitura|Execução interrompida|Lote expirado ou limite atingido|Sem autorização Shopify|Shopify indisponível ou resposta inválida|Falha de persistência|Relacionamento incompleto no retrato|Página excede o limite local)$/.test(
      last.error,
    )
  )
    last.error = "Falha de leitura • revisar lote";
  const totals = current
    ? (
        await stmt(
          "SELECT kind,count(*) n FROM shop_rows WHERE store=? AND run=? GROUP BY kind",
          s,
          current.run,
        ).all<Row>()
      ).results
    : [];
  // Only projected fields from the four read contracts may leave the store.
  if (current && !laboratory(e)) {
    const bad = await stmt(
      `SELECT 1 FROM shop_rows r WHERE store=? AND run=? AND (
       r.kind NOT IN ('products','variants','levels','locations')
       OR r.id IS NOT json_extract(body,'$.id') OR upper(r.id) GLOB 'DEMO-*'
       OR (?=0 AND r.kind IN ('levels','locations'))
       OR EXISTS(SELECT 1 FROM json_each(r.body) j WHERE j.key NOT IN ('id') AND NOT (
          (r.kind='locations' AND j.key IN ('name','isActive'))
          OR (r.kind='products' AND j.key IN ('title','description','status','productType','vendor','tags','image','updatedAt'))
          OR (r.kind='variants' AND j.key IN ('title','sku','price','compareAtPrice','updatedAt','product','item','tracked','inventoryQuantity','inventoryPolicy'))
          OR (r.kind='levels' AND j.key IN ('updatedAt','item','location','available','committed','tracked','variant'))
       ))) LIMIT 1`,
      s,
      current.run,
      Number(policy.locations),
    ).first();
    if (bad) current = null;
  }
  const count = (k: string) => totals.find((v) => v.kind === k)?.n ?? 0;

  return {
    run: current?.run,
    at: current?.finished,
    policy: current ? policy : null,
    totals: current
      ? {
          products: count("products"),
          variants: count("variants"),
          levels: policy.locations ? count("levels") : null,
          locations: policy.locations ? count("locations") : null,
        }
      : null,
    last: last ? { ...last, policy: checked(last.policy) } : null,
    origin: current
      ? Date.now() - current.finished > 86400000
        ? "desatualizado"
        : "sincronizado"
      : "indisponível",
  };
}
export async function shopRows(e: Env, kind: Kind, run: string, offset = 0) {
  if (
    !e.SHOP_DOMAIN ||
    !kinds.includes(kind) ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw new ReadError("Consulta inválida");
  const rows = await repo(e)
    .stmt(
      `SELECT r.body FROM shop_rows r JOIN shop_active a USING(store,run)
 WHERE r.store=? AND r.run=? AND r.kind=? ORDER BY r.rowid LIMIT 51 OFFSET ?`,
      e.SHOP_DOMAIN,
      run,
      kind,
      offset,
    )
    .all<Row>();
  return {
    items: rows.results.slice(0, 50).map((x) => JSON.parse(x.body)),
    more: rows.results.length > 50,
  };
}
export async function batchShop(
  e: Env,
  run: string,
  expected: number,
  send: typeof fetch = fetch,
) {
  if (
    !ready(e) ||
    !/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(
      run,
    ) ||
    !Number.isSafeInteger(expected) ||
    expected < 0
  )
    throw new ReadError("Shopify desconectada ou lote inválido");
  const { stmt, log } = repo(e),
    store = e.SHOP_DOMAIN!,
    owner = crypto.randomUUID(),
    now = Date.now();
  if (expected === 0)
    await stmt(
      `INSERT OR IGNORE INTO shop_runs(store,run,version,started,watermark)
 SELECT ?,?,?,?,COALESCE((SELECT max(rowid) FROM events),0) WHERE ${live}`,
      store,
      run,
      VERSION,
      now,
    ).run();
  const row = await stmt(
    `UPDATE shop_runs SET owner=?,lease=? WHERE store=? AND run=? AND pages=? AND state='open' AND lease<=? AND resume<=? AND ${live} RETURNING *`,
    owner,
    now + 60000,
    store,
    run,
    expected,
    now,
    now,
  ).first<Row>();
  if (!row) {
    const previous = await stmt(
      "SELECT state,pages FROM shop_runs WHERE store=? AND run=?",
      store,
      run,
    ).first<Row>();
    if (
      previous &&
      (previous.state === "complete" || previous.pages > expected)
    )
      return { replayed: true };
    throw new ReadError(
      "Aguarde o lote, verifique a pausa ou atualize o painel",
    );
  }
  let policy: string | null = row.policy;
  const args = () => [store, run, owner, Date.now()];
  const check = async () => {
    if (
      !(await stmt("SELECT 1 FROM shop_runs WHERE " + fence, ...args()).first())
    )
      throw new ReadError("Execução interrompida");
  };
  try {
    if (
      row.version !== VERSION ||
      row.pages >= limit ||
      now - row.started >= 86400000
    )
      throw new ReadError("Lote expirado ou limite atingido", true);
    const client = await openReader(e, check, send);
    policy = JSON.stringify(client.policy);
    if (!client.policy.allowed || (row.policy && row.policy !== policy))
      throw new ReadError("Revise os escopos de leitura", true);
    const stage = row.stage as Kind | "verify";
    if (stage === "verify") {
      // Both ends of each relationship must be present. Missing levels are unknown, never zero.
      const bad = await stmt(
        `SELECT 1 FROM shop_rows r WHERE store=? AND run=? AND (
 (kind='variants' AND NOT EXISTS(SELECT 1 FROM shop_rows p WHERE p.store=r.store AND p.run=r.run AND p.kind='products' AND p.id=json_extract(r.body,'$.product'))) OR
 (kind='products' AND NOT EXISTS(SELECT 1 FROM shop_rows v WHERE v.store=r.store AND v.run=r.run AND v.kind='variants' AND json_extract(v.body,'$.product')=r.id)) OR
 (kind='levels' AND NOT EXISTS(SELECT 1 FROM shop_rows l WHERE l.store=r.store AND l.run=r.run AND l.kind='locations' AND l.id=json_extract(r.body,'$.location')))
 ) LIMIT 1`,
        store,
        run,
      ).first();
      if (bad)
        throw new ReadError("Relacionamento incompleto no retrato", true);
      await check();
      const finished = Date.now();
      const [done] = await e.DB.batch([
        stmt(
          "UPDATE shop_runs SET state='complete',finished=?,error=NULL WHERE " +
            fence,
          finished,
          ...args(),
        ),
        stmt(
          "INSERT INTO shop_active(store,run) SELECT store,run FROM shop_runs WHERE store=? AND run=? AND owner=? AND state='complete' ON CONFLICT(store) DO UPDATE SET run=excluded.run",
          store,
          run,
          owner,
        ),
        stmt(
          "UPDATE events SET synced=1 WHERE rowid<=? AND id GLOB ? AND topic IN ('products/create','products/update','products/delete','inventory_levels/update') AND EXISTS(SELECT 1 FROM shop_runs WHERE store=? AND run=? AND owner=? AND state='complete')",
          row.watermark,
          store + "|*",
          store,
          run,
          owner,
        ),
        stmt(
          "INSERT INTO activity(actor,task,status,result) SELECT 'Shopify','Sincronizar','Concluído',? FROM shop_runs WHERE store=? AND run=? AND owner=? AND state='complete'",
          JSON.stringify({
            summary: "Retrato completo • " + row.pages + " páginas",
          }),
          store,
          run,
          owner,
        ),
      ]);
      if (!done.meta.changes) throw new ReadError("Execução interrompida");
      return { complete: true };
    }
    let position = row.position,
      place: Row | undefined;
    if (stage === "levels") {
      const item = await stmt(
        "SELECT rowid seq,body FROM shop_rows WHERE store=? AND run=? AND kind='locations' AND rowid>? ORDER BY rowid LIMIT 1",
        store,
        run,
        position,
      ).first<Row>();
      if (item) {
        place = JSON.parse(item.body);
        position = item.seq;
      }
    }
    const { rows, next, cost, wait } =
      stage === "levels" && !place
        ? { rows: [], next: null, cost: 0, wait: 0 }
        : await client.page(stage, row.cursor, place);
    if (stage === "levels" && rows.length) {
      const ids = JSON.stringify(rows.map((r) => r.item));
      const linked = (
        await stmt(
          "SELECT body FROM shop_rows WHERE store=? AND run=? AND kind='variants' AND json_extract(body,'$.item') IN (SELECT value FROM json_each(?))",
          store,
          run,
          ids,
        ).all<Row>()
      ).results;
      const lookup = new Map(
        linked.map((r) => {
          const v = JSON.parse(r.body);
          return [v.item, v];
        }),
      );
      for (const level of rows) {
        const v = lookup.get(level.item);
        if (!v || v.tracked !== level.tracked)
          throw new ReadError("Relacionamento incompleto no retrato", true);
        level.variant = v.id;
      }
    }
    const packed = JSON.stringify(rows);
    if (new TextEncoder().encode(packed).length > 1000000)
      throw new ReadError("Página excede o limite local", true);
    const nextStage = next
      ? stage
      : stage === "products"
        ? "variants"
        : stage === "variants"
          ? client.policy.locations
            ? "locations"
            : "verify"
          : stage === "locations"
            ? "levels"
            : place
              ? "levels"
              : "verify";
    const pageFence = args();
    const writes = [
      stmt(
        "INSERT INTO shop_rows(store,run,kind,id,body) SELECT ?,?,?,json_extract(j.value,'$.id'),j.value FROM json_each(?) j WHERE EXISTS(SELECT 1 FROM shop_runs WHERE " +
          fence +
          ")",
        store,
        run,
        stage,
        packed,
        ...pageFence,
      ),
    ];
    if (next)
      writes.push(
        stmt(
          "INSERT INTO shop_pages(store,run,stage,position,cursor) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM shop_runs WHERE " +
            fence +
            ")",
          store,
          run,
          stage,
          row.position,
          next,
          ...pageFence,
        ),
      );
    writes.push(
      stmt(
        "UPDATE shop_runs SET stage=?,cursor=?,position=?,pages=pages+1,points=points+?,policy=?,error=NULL,owner=NULL,lease=0,resume=? WHERE " +
          fence,
        nextStage,
        next,
        next ? row.position : position,
        cost,
        policy,
        wait ? Date.now() + wait : 0,
        ...pageFence,
      ),
    );
    const result = await e.DB.batch(writes);
    if (!result.at(-1)?.meta.changes)
      throw new ReadError("Execução interrompida");
    return { complete: false };
  } catch (err) {
    const failure =
      err instanceof ReadError
        ? err
        : /UNIQUE constraint/i.test(String(err))
          ? new ReadError("Shopify • paginação duplicada", true)
          : new ReadError("Falha de persistência", false, 15000);
    await e.DB.batch([
      stmt(
        "UPDATE shop_runs SET state=?,owner=NULL,lease=0,error=?,resume=?,policy=? WHERE store=? AND run=? AND owner=? AND state='open'",
        failure.terminal ? "failed" : "open",
        failure.message,
        Date.now() + failure.wait,
        policy,
        store,
        run,
        owner,
      ),
      log("Shopify", "Lote", "Erro", { summary: failure.message }),
    ]);
    throw failure;
  }
}

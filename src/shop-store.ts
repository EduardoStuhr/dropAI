import { repo } from "./db.ts";
import {
  ReadError,
  VERSION,
  ready,
  openReader,
  kinds,
  type Shop,
  type Kind,
} from "./shopify.ts";
import type { Row } from "./core.ts";
type Env = Shop & { DB: D1Database };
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
  const current = await stmt(
    "SELECT r.run,finished,policy,pages FROM shop_active a JOIN shop_runs r USING(store,run) WHERE a.store=? AND state='complete'",
    s,
  ).first<Row>();
  const last = await stmt(
    "SELECT run,stage,pages,state,resume,error,policy,points FROM shop_runs WHERE store=? ORDER BY rowid DESC LIMIT 1",
    s,
  ).first<Row>();
  if (!current && !last) return null;
  const policy = JSON.parse(current?.policy || "null");
  return {
    run: current?.run,
    at: current?.finished,
    policy,
    last: last ? { ...last, policy: JSON.parse(last.policy || "null") } : null,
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

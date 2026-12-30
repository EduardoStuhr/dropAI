import type { CatalogEnv } from "./official-catalog.ts";
import { condition } from "../agents/tavily.ts";
import { exact } from "../agents/contracts.ts";
import { uniqueObject } from "../access.ts";
import { repo } from "../db.ts";
import type { Row } from "../core.ts";
import { access, VERSION } from "../shopify.ts";
import { shopStatus } from "../shop-store.ts";
import { check, uuid } from "../sources/readers.ts";
import {
  grantsQuery,
  stockQuery,
  store,
  receipt,
  ttl,
  project,
  byLocation,
} from "./shop-snapshot.ts";

export type OfficialShop = CatalogEnv & {
  PROD_SHOP_READ_ENABLED?: string;
  PROD_SHOP_READ_CONFIRMED?: string;
  PROD_SHOP_CLIENT_ID?: string;
  PROD_SHOP_SECRET?: string;
};
const confirm = "ONE_OFFICIAL_STOCK_SNAPSHOT";

const gate = (e: OfficialShop) =>
  e.AGENT_ENV === "production" &&
  e.PROD_ACCESS_AUTH_ENABLED === "true" &&
  Number(e.MAX_LEVEL) === 2 &&
  e.PROD_SHOP_READ_ENABLED === "true" &&
  e.PROD_SHOP_READ_CONFIRMED === "EXACT_SCOPES_ZERO_COST" &&
  e.PROD_TAVILY_ENABLED === "false" &&
  e.PROD_TAVILY_BATCH_ENABLED === "false" &&
  e.PROD_PRIMARY_READ_ENABLED === "false" &&
  e.PROD_GUBO_CATALOG_ENABLED === "false" &&
  e.PROD_GUBO_FREIGHT_ENABLED === "false" &&
  /^[a-zA-Z0-9_-]{12,128}$/.test(e.PROD_SHOP_CLIENT_ID ?? "") &&
  /^[a-zA-Z0-9_-]{16,256}$/.test(e.PROD_SHOP_SECRET ?? "") &&
  e.PROD_SHOP_CLIENT_ID !== e.PROD_SHOP_SECRET;
const permitted = (e: OfficialShop) =>
  condition(e) +
  " AND NOT EXISTS(SELECT 1 FROM events WHERE synced=0 AND id GLOB '" +
  store +
  "|*')";
const quota = `SELECT count(*) revision,max(started) latest,
 count(*) FILTER(WHERE started>?) recent, count(*) FILTER(WHERE state='open') busy FROM shop_runs WHERE store=?`;
const reasons = [
  "OAUTH",
  "ESCOPO",
  "TRANSPORTE",
  "VERSAO",
  "GRAPHQL",
  "CUSTO",
  "INCOMPLETO",
  "PAUSA",
  "PERSISTENCIA",
  "LIMITE",
];
const deny = (status = 409) =>
  Response.json(
    {
      error:
        "Leitura Shopify retida. Confira o recibo antes de qualquer nova autorização.",
    },
    { status },
  );
export async function officialShopStatus(e: OfficialShop) {
  const { stmt } = repo(e),
    now = Date.now();
  const q = await stmt(quota, now - 86400000, store).first<Row>();
  check(q);
  const status: Row | null = await shopStatus({ DB: e.DB, SHOP_DOMAIN: store });
  const last: Row = status?.last ?? {};
  const ready =
    gate(e) &&
    !q.busy &&
    q.recent < 4 &&
    (!q.revision || q.latest + ttl <= now) &&
    !!(await stmt("SELECT 1 WHERE " + permitted(e)).first());
  let current =
    status?.run &&
    status.run === last?.run &&
    status.policy?.locations &&
    last.started + ttl > now &&
    (await stmt(
      "SELECT 1 FROM shop_runs WHERE store=? AND run=? AND owner=? AND EXISTS(SELECT 1 FROM records WHERE name=?)",
      store,
      status.run,
      confirm,
      receipt + status.run,
    ).first());
  const drafts: Row[] = [];
  if (current && status) {
    const proof = await repo(e).get(receipt + status.run);
    const places = await byLocation(e, status.run, status.totals.locations);
    const rows = (
      await stmt(
        `SELECT v.id,json_extract(v.body,'$.item') item,json_type(v.body,'$.tracked') tracked,
    json_extract(p.body,'$.status') status FROM shop_rows v JOIN shop_rows p ON p.store=v.store
    AND p.run=v.run AND p.kind='products' AND p.id=json_extract(v.body,'$.product')
    WHERE v.store=? AND v.run=? AND v.kind='variants' ORDER BY v.id LIMIT 21`,
        store,
        status.run,
      ).all<Row>()
    ).results;
    current =
      places &&
      proof?.confirmation === confirm &&
      proof.at === last.started &&
      proof.finished === status.at &&
      Object.keys(status.totals).every(
        (k) => proof.totals?.[k] === status.totals[k],
      ) &&
      rows.length <= 20 &&
      rows.length === status.totals.variants &&
      rows.every(
        (r) =>
          typeof r.id === "string" &&
          /^gid:\/\/shopify\/ProductVariant\/[1-9]\d{0,19}$/.test(r.id),
      ) &&
      (await stmt(
        `SELECT 1 FROM shop_active WHERE store=? AND run=? AND run=(SELECT run FROM shop_runs WHERE store=? ORDER BY rowid DESC LIMIT 1) AND NOT EXISTS(SELECT 1 FROM events WHERE synced=0 AND id GLOB ?)`,
        store,
        status.run,
        store,
        store + "|*",
      ).first());
    if (current && places)
      for (const variant of rows)
        if (variant.status === "DRAFT")
          drafts.push({
            variant: variant.id.split("/").pop(),
            tracked: variant.tracked === "true",
            locations: places(variant),
          });
  }
  const failure =
    last?.state === "failed"
      ? await stmt(
          "SELECT error FROM shop_runs WHERE store=? AND run=?",
          store,
          last.run,
        ).first<string>("error")
      : null;
  const phase = !status?.last
    ? "SEM_RETRATO"
    : q.busy
      ? "RESERVADO"
      : failure
        ? reasons.includes(failure)
          ? failure
          : "FALHA"
        : current
          ? "CONCLUÍDO"
          : "SEM_RETRATO_VIGENTE";
  return {
    drafts,
    enabled: ready,
    revision: q.revision,
    phase,
    gate: gate(e),
    scopesVerified: !!current,
    observed: current ? status?.at : null,
    at: q.latest,
    until: current ? last.started + ttl : null,
    totals: current ? status?.totals : null,
    points: last?.points || null,
    version: VERSION,
    next: q.latest ? q.latest + ttl : null,
    remaining: Math.max(0, 4 - q.recent),
  };
}
async function decode(r: Response, url: string, limit: number) {
  check(
    r.status === 200 &&
      !r.redirected &&
      !r.headers.has("location") &&
      (!r.url || r.url === url) &&
      /^application\/(?:json|graphql-response\+json)(?:;|$)/i.test(
        r.headers.get("content-type") ?? "",
      ) &&
      Number(r.headers.get("content-length") ?? 0) <= limit &&
      r.body,
  );
  const reader = r.body.getReader(),
    bytes = new Uint8Array(limit);
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      check(n + value.length <= limit);
      bytes.set(value, n);
      n += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return uniqueObject(bytes.subarray(0, n));
}
function policy(handles: string[]) {
  check(
    Array.isArray(handles) &&
      handles.length === 3 &&
      handles.every((x) => typeof x === "string"),
  );
  const p = access(handles);
  check(p.allowed && p.locations && !p.missing.length && !p.extra.length);
  return p;
}
export async function readOfficialShop(
  e: OfficialShop,
  b: Row,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!owner || e.AGENT_ENV !== "production") return deny(403);
  if (
    !gate(e) ||
    !exact(b, ["op", "id", "revision", "confirmation"]) ||
    b.op !== "shopSnapshot" ||
    b.confirmation !== confirm ||
    typeof b.id !== "string" ||
    !uuid.test(b.id) ||
    !Number.isSafeInteger(b.revision) ||
    b.revision < 0
  )
    return deny();
  const { stmt } = repo(e),
    run = b.id,
    at = Date.now();
  // One atomic admission across tabs, UUIDs and Worker instances. Failures also spend a slot.
  const reserve = await stmt(
    `INSERT OR IGNORE INTO shop_runs(store,run,owner,version,started,watermark,stage)
 SELECT ?,?,?,?,?,0,'verify' FROM (${quota}) WHERE revision=? AND recent<4 AND busy=0 AND
 (revision=0 OR latest<=?) AND ${permitted(e)}`,
    store,
    run,
    confirm,
    VERSION,
    at,
    at - 86400000,
    store,
    b.revision,
    at - ttl,
  ).run();
  if (reserve.meta.changes !== 1) return deny();
  const signal = AbortSignal.timeout(20000);
  const held = "store=? AND run=? AND owner=? AND state='open' AND started=?";
  const fence = held + " AND " + permitted(e);
  const args = [store, run, confirm, at];
  let stage = "PAUSA",
    points = 0,
    pages = 0;
  const guard = async () => {
    stage = "PAUSA";
    check(
      gate(e) &&
        (await stmt(
          "SELECT 1 FROM shop_runs WHERE " + fence,
          ...args,
        ).first()) &&
        !signal.aborted &&
        Date.now() < at + 20000,
    );
  };
  try {
    await guard();
    stage = "OAUTH";
    const root = "https://" + store + "/admin/",
      oauth = root + "oauth/access_token",
      graphql = root + "api/" + VERSION + "/graphql.json";
    const transport = {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal,
    } as const;
    const res = await send(oauth, {
      ...transport,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: e.PROD_SHOP_CLIENT_ID!,
        client_secret: e.PROD_SHOP_SECRET!,
      }).toString(),
    });
    const grant = await decode(res, oauth, 8192);
    check(
      !grant.error &&
        !grant.errors &&
        typeof grant.access_token === "string" &&
        /^[A-Za-z0-9_-]{16,512}$/.test(grant.access_token) &&
        Number.isSafeInteger(grant.expires_in) &&
        grant.expires_in > 60 &&
        grant.expires_in <= 86400,
    );
    stage = "ESCOPO";
    check(typeof grant.scope === "string");
    const scopes = policy(grant.scope.split(",").map((s: string) => s.trim()));
    let data: Row = {};
    for (const query of [grantsQuery, stockQuery]) {
      await guard();
      stage = "TRANSPORTE";
      const reply = await send(graphql, {
        ...transport,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Shopify-Access-Token": grant.access_token,
        },
        body: JSON.stringify({ query }),
      });
      if (reply.status === 429) stage = "LIMITE";
      const d = await decode(
        reply,
        graphql,
        query === grantsQuery ? 16384 : 131072,
      );
      stage = "VERSAO";
      check(reply.headers.get("X-Shopify-API-Version") === VERSION);
      stage = "GRAPHQL";
      check(!Object.hasOwn(d, "errors") && !d.error && d.data);
      stage = "CUSTO";
      const cost = d.extensions?.cost;
      check(
        Number.isSafeInteger(cost?.actualQueryCost) &&
          cost.actualQueryCost > 0 &&
          Number.isSafeInteger(cost.requestedQueryCost) &&
          cost.requestedQueryCost >= cost.actualQueryCost &&
          Number.isFinite(cost.throttleStatus?.currentlyAvailable) &&
          cost.throttleStatus.currentlyAvailable >= 0,
      );
      points += cost.actualQueryCost;
      pages++;
      check(
        points <= 500 &&
          cost.requestedQueryCost <= 500 &&
          (query !== grantsQuery ||
            cost.throttleStatus.currentlyAvailable >= 500),
      );
      stage = "ESCOPO";
      policy(
        d.data.currentAppInstallation.accessScopes.map((s: Row) => s.handle),
      );
      data = d.data;
    }
    stage = "INCOMPLETO";
    const { rows, codes, totals } = await project(data, run);
    await guard();
    stage = "PERSISTENCIA";
    const finished = Date.now(),
      proof = JSON.stringify({
        confirmation: confirm,
        at,
        finished,
        totals,
        codes,
      });
    // Each write depends on the guarded transition. D1 rolls the entire batch back on error.
    const done =
      "SELECT 1 FROM shop_runs WHERE store=? AND run=? AND state='complete' AND owner=? AND finished=?";
    const promoted = [store, run, confirm, finished];
    const result = await e.DB.batch([
      stmt(
        "UPDATE shop_runs SET state='complete',finished=?,pages=?,points=?,policy=? WHERE " +
          fence,
        finished,
        pages,
        points,
        JSON.stringify(scopes),
        ...args,
      ),
      stmt(
        `INSERT INTO shop_rows(store,run,kind,id,body)
      SELECT ?,?,json_extract(j.value,'$.kind'),json_extract(j.value,'$.body.id'),json_extract(j.value,'$.body')
      FROM json_each(?) j WHERE EXISTS(${done})`,
        store,
        run,
        JSON.stringify(rows),
        ...promoted,
      ),
      stmt(
        "INSERT INTO records(name,value) SELECT ?,? WHERE EXISTS(" + done + ")",
        receipt + run,
        proof,
        ...promoted,
      ),
      stmt(
        `INSERT INTO shop_active(store,run) SELECT ?,? WHERE EXISTS(${done}) ON CONFLICT(store) DO UPDATE SET run=excluded.run`,
        store,
        run,
        ...promoted,
      ),
    ]);
    if (result[0].meta.changes === 1) return Response.json({ ok: true });
    stage = "PAUSA";
  } catch {
    /* Never propagate exceptions, private fields, OAuth or provider messages. */
  }
  await stmt(
    "UPDATE shop_runs SET state='failed',finished=?,error=?,pages=?,points=? WHERE " +
      held,
    Date.now(),
    stage,
    pages,
    points,
    ...args,
  ).run();
  return deny();
}

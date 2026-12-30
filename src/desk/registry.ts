import { stockGate } from "./stock-gate.ts";
import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { exact, check, uuid, day } from "../sources/readers.ts";
import { live } from "../sources/registry.ts";
import { shopStatus } from "../shop-store.ts";
import type { Shop } from "../shopify.ts";
import { nationalInput, nationalSummary } from "./national.ts";

type Env = Shop & {
  DB: D1Database;
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
};
const markets = [
  [
    "Mercado Livre",
    /^https:\/\/(?:www\.mercadolivre\.com\.br\/p\/MLB\d{5,15}|produto\.mercadolivre\.com\.br\/MLB-\d{5,15}-[A-Za-z0-9_-]{1,160})$/,
  ],
  [
    "Magalu",
    /^https:\/\/www\.magazineluiza\.com\.br\/[a-z0-9]+(?:-[a-z0-9]+)*\/p\/[a-z0-9]{8,12}\/[a-z0-9]{2}\/[a-z0-9]{4}\/$/,
  ],
  [
    "CJ",
    /^https:\/\/(?:eur\.)?cjdropshipping\.com\/product\/[a-z0-9]+(?:-[a-z0-9]+)*-p-[1-9]\d{18}\.html$/,
  ],
  [
    "C7 Drop",
    /^https:\/\/www\.c7drop\.com\.br\/produto\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
  ],
  ["Droyp", /^https:\/\/droyp\.com\.br\/produtos\/[1-9]\d{12}$/],
  ["Amazon Brasil", /^https:\/\/www\.amazon\.com\.br\/dp\/[A-Z0-9]{10}$/],
  ["Shopee", /^https:\/\/shopee\.com\.br\/product\/\d{1,16}\/\d{1,16}$/],
] as const;
const validSKU = (s: unknown): s is string =>
  typeof s === "string" &&
  /^(?=[A-Za-z0-9_-]*[A-Za-z])(?=.*[0-9])[A-Za-z0-9][A-Za-z0-9_-]{2,39}$/.test(
    s,
  ) &&
  !/(?:^demo|fixture|sample|test[e_-]|secret|token|^sk-|ghp_|password|\d{11})/i.test(
    s,
  );
// Missing mode identifies a pre-11.1 entry. Never infer the collection method.
function rowInput(x: Row) {
  const tagged = Object.hasOwn(x, "mode");
  const national = x.mode === "national";
  exact(x, [
    "url",
    "observed",
    "cents",
    "currency",
    ...(tagged ? ["mode"] : []),
    ...(national ? ["national"] : []),
  ]);
  return {
    url: x.url,
    observed: x.observed,
    cents: x.cents,
    currency: x.currency,
    ...(tagged ? { mode: x.mode } : {}),
    ...(national ? { national: nationalInput(x.national) } : {}),
  };
}
function reviewRows(rows: unknown, at: number) {
  check(Array.isArray(rows) && rows.length > 0 && rows.length <= 3);
  const seen = new Set<string>();
  return rows.map((x) => {
    const input = rowInput(x);
    check(
      typeof x.url === "string" && x.url.length <= 240 && !/\s/.test(x.url),
    );
    const market = markets.find(([, re]) => re.test(x.url))?.[0];
    const cj = market === "CJ",
      national = market === "C7 Drop" || market === "Droyp";
    check(market && !seen.has(market));
    if (cj) check(x.mode === "listing");
    else if (national) check(x.mode === "national");
    else if (Object.hasOwn(x, "mode"))
      check(["analog", "index", "match"].includes(x.mode));
    else check(market !== "Magalu");
    check(
      x.currency === (cj ? "USD" : "BRL") &&
        (((x.mode === "index" || national) && x.cents === null) ||
          (Number.isSafeInteger(x.cents) &&
            x.cents > 0 &&
            x.cents <= 10000000)) &&
        Number.isSafeInteger(x.observed) &&
        x.observed <= at &&
        x.observed > at - 7 * day,
    );
    seen.add(market);
    return { market, ...input };
  });
}
function confirm(rows: Row[], decision: Row) {
  const modern = Object.hasOwn(decision, "checked");
  exact(
    decision,
    modern ? ["share", "comparable", "checked"] : ["share", "comparable"],
  );
  check(
    typeof decision.share === "boolean" &&
      typeof decision.comparable === "boolean",
  );
  // Replay the original attestation, but it did not record how a price was collected.
  if (!modern) {
    check(decision.comparable === true && rows.every((r) => !r.mode));
    return false;
  }
  check(decision.checked === true);
  if (decision.comparable)
    check(rows.filter((r) => r.mode === "match").length >= 2);
  return decision.comparable;
}
function spread(p: SkuEntry) {
  if (p.status !== "Revisado" || p.expires <= Date.now() || !p.comparable)
    return null;
  const prices = p.rows
    .filter(
      (r) => r.mode === "match" && r.currency === "BRL" && r.market !== "CJ",
    )
    .map((r) => r.cents);
  return prices.length >= 2 ? Math.max(...prices) - Math.min(...prices) : null;
}
type SkuEntry = {
  sku: string;
  version: number;
  at: number;
  status: string;
  expires: number;
  rows: Row[];
  reviewedAt: number | null;
  comparable: boolean;
  shared: boolean;
  proof: Row | null;
  rev: number;
};
async function load(e: Env) {
  const rows = (
    await repo(e)
      .stmt(`SELECT rowid AS seq,* FROM sku_journal ORDER BY rowid LIMIT 1001`)
      .all<Row>()
  ).results;
  check(rows.length <= 1000);
  const all = new Map<string, SkuEntry>();
  let focus = "",
    stamp = 0;
  for (const r of rows) {
    const x = JSON.parse(r.body),
      p = all.get(r.sku);
    check(
      r.reviewer === "owner-access" &&
        uuid.test(r.id) &&
        validSKU(r.sku) &&
        r.version === (p?.version ?? 0) + 1 &&
        Number.isSafeInteger(r.at) &&
        r.at > 0 &&
        r.at <= Date.now() &&
        r.at >= (p?.at ?? 0),
    );
    stamp = r.seq;
    if (r.op === "save") {
      exact(x, ["rows"]);
      const reviews = reviewRows(x.rows, r.at);
      all.set(r.sku, {
        sku: r.sku,
        at: r.at,
        version: r.version,
        rev: r.seq,
        rows: reviews,
        status: "Em revisão",
        expires: Math.min(...reviews.map((a) => a.observed)) + 7 * day,
        reviewedAt: null,
        comparable: false,
        shared: false,
        proof: null,
      });
      continue;
    }
    check(p);
    if (r.op === "approve") {
      p.comparable = confirm(p.rows, x);
      check(p.status === "Em revisão" && r.at < p.expires);
      p.reviewedAt = r.at;
      p.status = "Revisado";
      p.shared = x.share;
      if (x.share) focus = r.sku;
    } else if (r.op === "reject" || r.op === "revoke") {
      p.status = r.op === "reject" ? "Rejeitado" : "Revogado";
      p.comparable = false;
      p.shared = false;
      p.proof = null;
    } else if (r.op === "link") {
      exact(x, ["product", "run", "variant", "created", "manual"]);
      check(
        p.status === "Revisado" &&
          !p.proof &&
          r.at < p.expires &&
          Number.isSafeInteger(x.created) &&
          x.created > 0 &&
          x.created <= r.at &&
          x.manual === true &&
          /^\d{1,20}$/.test(x.product) &&
          uuid.test(x.run) &&
          typeof x.variant === "string",
      );
      p.proof = x;
    } else if (r.op === "unlink") p.proof = null;
    else check(false);
    p.version = r.version;
    p.at = r.at;
  }
  for (const p of all.values()) {
    if (
      p.expires <= Date.now() &&
      ["Revisado", "Em revisão"].includes(p.status)
    )
      p.status = "Expirado";
    p.shared = p.shared && p.sku === focus && p.status === "Revisado";
  }
  return { list: [...all.values()].reverse(), stamp };
}
// Agent receives a closed, time-bounded projection, never SKU, URL, title or shop identifiers.
export async function comparison(e: Env) {
  const item = (await load(e)).list.find((p) => p.shared);
  if (!item || !item.reviewedAt) return null;
  const delta = spread(item);
  return {
    reviewedAt: item.reviewedAt,
    expires: item.expires,
    origin: "Transcrição manual de fontes públicas",
    unit: "centavos por peça",
    apiVerified: false,
    identityVerified: false,
    approved: false,
    observations: item.rows.map(
      ({ market, mode, cents, currency, observed, national }) => ({
        market,
        observed,
        currency,
        source:
          mode === "listing"
            ? "anúncio CJ"
            : mode === "national"
              ? "anúncio nacional"
              : "varejo",
        method:
          mode === "index" ? "índice" : mode ? "página" : "não registrado",
        equivalent: mode === "match" && item.comparable,
        // An index is a lead only. Its indexed price stays in the private journal.
        announcedCents: mode && mode !== "index" ? cents : null,
        ...(mode === "national"
          ? {
              national: {
                ...national,
                ...nationalSummary(cents, national),
                origin:
                  "Transcrição de página pública; condições anunciadas para envio nacional",
              },
            }
          : {}),
      }),
    ),
    spread: delta,
    spreadCurrency: delta === null ? null : "BRL",
    deliveredCost: null,
    stock: null,
    freight: null,
    demand: null,
    margin: null,
    cost: null,
  };
}
async function snapshot(e: Env) {
  const status: Row | null = await shopStatus(e);
  if (
    !e.SHOP_DOMAIN ||
    !status?.run ||
    status.origin !== "sincronizado" ||
    status.last?.run !== status.run ||
    status.last.state !== "complete"
  )
    return null;
  const rows = (
    await repo(e)
      .stmt(
        `SELECT v.id variant,json_extract(v.body,'$.sku') sku,p.id product,json_extract(p.body,'$.status') status,json_extract(p.body,'$.title') title,json_extract(p.body,'$.updatedAt') updated,json_type(v.body,'$.tracked') trackedType,CASE WHEN json_type(v.body,'$.inventoryQuantity')='integer' THEN json_extract(v.body,'$.inventoryQuantity') ELSE NULL END quantity,json_extract(v.body,'$.inventoryPolicy') inventoryPolicy
 FROM shop_rows v JOIN shop_active a USING(store,run)
 JOIN shop_rows p ON p.store=v.store AND p.run=v.run AND p.kind='products' AND p.id=json_extract(v.body,'$.product')
 WHERE a.store=? AND a.run=? AND v.kind='variants' LIMIT 2001`,
        e.SHOP_DOMAIN,
        status.run,
      )
      .all<Row>()
  ).results;
  if (rows.length > 2000 || rows.length !== status.totals?.variants)
    return null;
  const pending = await repo(e)
    .stmt(
      "SELECT 1 FROM events WHERE synced=0 AND id GLOB ? AND topic IN ('products/create','products/update','products/delete','inventory_levels/update') LIMIT 1",
      e.SHOP_DOMAIN + "|*",
    )
    .first();
  const started =
    Number.isSafeInteger(status.last.started) &&
    status.last.started > 0 &&
    status.last.started <= status.at
      ? status.last.started
      : null;
  return {
    run: status.run,
    at: status.at,
    started,
    pendingChanges: !!pending,
    rows,
  };
}
function draft(
  s: Awaited<ReturnType<typeof snapshot>>,
  p: SkuEntry,
  id: string,
  created: number,
) {
  if (
    !s ||
    p.status !== "Revisado" ||
    p.expires <= Date.now() ||
    s.at <= Date.now() - day
  )
    return null;
  const matches = s.rows.filter(
    (r) =>
      typeof r.sku === "string" &&
      r.sku.trim().toLowerCase() === p.sku.toLowerCase(),
  );
  const v = matches[0];
  if (
    matches.length !== 1 ||
    v.sku !== p.sku ||
    v.product !== "gid://shopify/Product/" + id ||
    v.status !== "DRAFT" ||
    typeof v.updated !== "string" ||
    !Number.isFinite(Date.parse(v.updated)) ||
    Date.parse(v.updated) < created ||
    Date.parse(v.updated) > s.at ||
    !/^gid:\/\/shopify\/ProductVariant\/[1-9]\d{0,19}$/.test(v.variant) ||
    typeof v.title !== "string" ||
    !v.title.trim() ||
    v.title.length > 120 ||
    /[<>@$%]|https?:|www\.|\b(?:frete|desconto|oferta|promoção|avaliações|estoque|garantia|entrega|demo|fixture|cpf|whatsapp|telefone)\b|\d{11}/iu.test(
      v.title,
    )
  )
    return null;
  return {
    variant: v.variant,
    title: v.title.slice(0, 120),
    at: s.at,
    stock: {
      at: s.started,
      pendingChanges: s.pendingChanges,
      tracked: v.trackedType === "true",
      quantity: v.quantity,
      policy: v.inventoryPolicy,
    },
  };
}
const reply = (value: Row, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function desk(e: Env, b: Row | null, owner: boolean) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Somente titular em QA." }, 403);
  const { stmt, limit } = repo(e);
  try {
    if (
      !(await limit(
        "sku/" + (b ? "write/" : "view/") + Math.floor(Date.now() / 60000),
        b ? 20 : 60,
      ))
    )
      return reply({ error: "Limite do minuto." }, 429);
    const { list, stamp } = await load(e);
    if (!b) {
      const s = await snapshot(e);
      return reply({
        writeShopify: false,
        approved: false,
        readAt: s?.at ?? null,
        list: list.map((p) => {
          const d = p.proof
            ? draft(s, p, p.proof.product, p.proof.created)
            : null;
          const card =
            d && d.variant === p.proof?.variant
              ? {
                  title: d.title,
                  at: d.at,
                  validUntil: Math.min(p.expires, d.at + day),
                }
              : null;
          return {
            sku: p.sku,
            version: p.version,
            status: p.status,
            revision: p.rev,
            at: p.at,
            expires: p.expires,
            rows: p.rows.map((r) =>
              r.mode === "national"
                ? {
                    ...r,
                    nationalSummary: nationalSummary(r.cents, r.national),
                  }
                : r,
            ),
            spread: spread(p),
            shared: p.shared,
            linked: !!p.proof,
            card,
            stockGate: stockGate(card ? d!.stock : null),
            supplier: null,
          };
        }),
      });
    }
    const { id, op, sku, version } = b;
    check(
      typeof id === "string" &&
        uuid.test(id) &&
        validSKU(sku) &&
        Number.isSafeInteger(version) &&
        version >= 0 &&
        typeof op === "string" &&
        ["save", "approve", "reject", "revoke", "link", "unlink"].includes(op),
    );
    exact(b, [
      "op",
      "id",
      "sku",
      "version",
      ...(op === "save"
        ? ["rows"]
        : op === "approve"
          ? [
              "share",
              "comparable",
              ...(Object.hasOwn(b, "checked") ? ["checked"] : []),
            ]
          : op === "link"
            ? ["manual", "product", "created"]
            : []),
    ]);
    const prev = await stmt(
      "SELECT * FROM sku_journal WHERE id=?",
      id,
    ).first<Row>();
    if (op === "save") check(Array.isArray(b.rows) && b.rows.length <= 3);
    const input =
      op === "save"
        ? {
            rows: b.rows.map(rowInput),
          }
        : op === "approve"
          ? {
              share: b.share,
              comparable: b.comparable,
              ...(Object.hasOwn(b, "checked") ? { checked: b.checked } : {}),
            }
          : op === "link"
            ? { manual: b.manual, product: b.product, created: b.created }
            : {};
    if (prev) {
      const { run, variant, ...original } = JSON.parse(prev.body);
      check(
        prev.sku === sku &&
          prev.version === version + 1 &&
          prev.op === op &&
          JSON.stringify(original) === JSON.stringify(input),
      );
      return reply({ replayed: true });
    }
    const p = list.find((r) => r.sku.toLowerCase() === sku.toLowerCase());
    check(version === (p?.version ?? 0) && (!p || p.sku === sku));
    const now = Date.now();
    let body: Row = input;
    if (op === "save") {
      check(!!p || list.length < 50);
      reviewRows(b.rows, now);
      if (p)
        check(
          JSON.stringify(
            input.rows.map((x: Row) => JSON.stringify(x)).sort(),
          ) !==
            JSON.stringify(
              p.rows.map(({ market, ...r }) => JSON.stringify(r)).sort(),
            ),
        );
    } else {
      check(p);
      if (op === "approve") {
        check(p.status === "Em revisão");
        confirm(p.rows, input);
      }
      if (op === "reject")
        check(p.status === "Em revisão" || p.status === "Revisado");
      if (op === "revoke")
        check(p.status === "Revisado" || p.status === "Expirado");
      if (op === "unlink") check(p.proof);
      if (op === "link") {
        check(
          b.manual === true &&
            typeof b.product === "string" &&
            /^[1-9]\d{0,19}$/.test(b.product) &&
            Number.isSafeInteger(b.created) &&
            b.created > 0,
        );
        const s = await snapshot(e),
          d = draft(s, p, b.product, b.created);
        check(
          s && d && b.created <= s.at && !p.proof,
          "Sem DRAFT único no retrato atual. Confira SKU, ID e data da criação manual.",
        );
        body = { ...input, run: s.run, variant: d.variant };
      }
    }
    const removing = ["revoke", "reject", "unlink"].includes(op);
    if (p && ["approve", "link"].includes(op)) check(p.expires > Date.now());
    const written = await stmt(
      `INSERT OR IGNORE INTO sku_journal(id,sku,version,at,op,body,reviewer)
 SELECT ?,?,?,?,?,?,'owner-access' WHERE (?=1 OR ${live}) AND coalesce((SELECT max(rowid) FROM sku_journal),0)=?
 AND (SELECT count(*) FROM sku_journal)<? AND (? IS NULL OR EXISTS(SELECT 1 FROM shop_active WHERE store=? AND run=?))`,
      id,
      sku,
      version + 1,
      now,
      op,
      JSON.stringify(body),
      +removing,
      stamp,
      removing ? 1000 : 900,
      body.run ?? null,
      e.SHOP_DOMAIN ?? "",
      body.run ?? null,
    ).run();
    check(written.meta.changes === 1);
    return reply({ ok: true });
  } catch (error) {
    return reply(
      {
        error:
          error instanceof Error && error.message.startsWith("Sem DRAFT único")
            ? "Sem DRAFT único no retrato atual. Confira SKU, ID e data de criação."
            : "Registro recusado. Confira revisão, pausa, SKU, links canônicos, datas e valores.",
      },
      409,
    );
  }
}

// Internal, short-lived comparator. Never serialize this closure or return the
// private journal, shop identifiers, title or quantity to the agent.
export async function researchReference(e: Env) {
  if (e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true") return null;
  const { list, stamp } = await load(e);
  const item = list.find(
    (p) => p.shared && p.reviewedAt && p.status === "Revisado",
  );
  if (!item) return null;
  const proof = item.proof;
  const s = proof ? await snapshot(e) : null;
  const match =
    proof && s && !s.pendingChanges && proof.run === s.run
      ? draft(s, item, proof.product, proof.created)
      : null;
  const linked = !!(
    match &&
    match.variant === proof?.variant &&
    stockGate(match.stock).validUntil
  );
  const current = await repo(e)
    .stmt("SELECT max(rowid) AS latest FROM sku_journal")
    .first<number>("latest");
  if (current !== stamp) return null;
  return (sku: string, page: string) => {
    if (!sku || item.sku !== sku || item.expires <= Date.now()) return null;
    const rows = item.rows.filter(
      (r) =>
        r.url === page &&
        r.currency === "BRL" &&
        (r.mode === "national" || (r.mode === "match" && item.comparable)),
    );
    if (rows.length !== 1) return null;
    const r = rows[0];
    return {
      method: r.mode,
      observed: r.observed,
      reviewed: item.reviewedAt,
      until: item.expires,
      cents: r.cents,
      draftUntil: linked && match ? stockGate(match.stock).validUntil : null,
      draftAt:
        linked && match && stockGate(match.stock).validUntil ? match.at : null,
    };
  };
}

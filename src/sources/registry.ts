import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { cachedCJ } from "../cj.ts";
import { c4Sku } from "../cj-variant.ts";
import { check, day, exact, iso, ttl, uuid } from "./readers.ts";

export type Store = { DB: D1Database };
export const topics = ["cabos", "mala", "rolo"];
export const sources = {
  operator: {
    origin: "Titular",
    method: "Referência manual datada",
    authority: "Declaração não independente",
    scope: "Preço observado informado, sem uso financeiro",
    unit: "centavos BRL por peça",
    currency: "BRL",
  },
  candidate: {
    origin: "Titular",
    method: "Seleção manual",
    authority: "Referência do operador",
    scope: "Tema para investigação",
    unit: "tema",
    currency: null,
  },
  fx: {
    origin: "BCB • SGS 1",
    method: "GET JSON • série diária",
    authority: "Indicador oficial",
    scope: "Brasil • dólar venda",
    unit: "BRL por USD × 10000",
    currency: "BRL",
  },
  variant: {
    origin: "CJ API 2.0",
    method: "Cache de variant/query",
    authority: "Referência de plataforma",
    scope: c4Sku,
    unit: "centavos USD por peça e gramas",
    currency: "USD",
  },
  stock: {
    origin: "CJ API 2.0",
    method: "GET stock/queryByVid",
    authority: "Inventário informado",
    scope: c4Sku + " • CN por área",
    unit: "unidades",
    currency: null,
  },
  freight: {
    origin: "CJ API 2.0",
    method: "POST freightCalculate",
    authority: "Estimativa de transporte",
    scope: c4Sku + " • CN → BR • 1 peça • sem CEP",
    unit: "centavos USD por envio",
    currency: "USD",
  },
};
export type Kind = keyof typeof sources;
const positive = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0;
const nonnegative = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;
export const keyFor = (
  kind: Kind,
  topic: string,
  external: string | null,
  observed: number,
) => JSON.stringify([kind, topic, kind === "candidate" ? observed : external]);
// Tamper detection for accidental changes, not authentication of a privileged writer.
export async function digest(r: Row) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      r.id,
      r.kind,
      r.topic,
      r.parent,
      r.external_id,
      r.observed,
      r.collected,
      r.expires,
      r.body,
      r.fingerprint,
    ]),
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export function validateFact(r: Row, now: number) {
  const k: Kind = r.kind;
  check(
    uuid.test(r.id) &&
      Object.hasOwn(sources, k) &&
      positive(r.observed) &&
      r.observed <= r.collected &&
      r.collected <= now &&
      positive(r.expires) &&
      r.expires > r.collected &&
      r.fingerprint === keyFor(k, r.topic, r.external_id, r.observed),
  );
  const b = JSON.parse(r.body);
  if (k === "candidate") {
    exact(b, []);
    check(
      topics.includes(r.topic) &&
        r.parent === null &&
        r.external_id === null &&
        r.expires === r.observed + 30 * day,
    );
  } else if (k === "operator") {
    exact(b, ["date", "price"]);
    check(
      topics.includes(r.topic) &&
        uuid.test(r.parent) &&
        r.external_id === b.date &&
        iso(r.observed) === b.date &&
        Date.parse(b.date + "T00:00:00-03:00") === r.observed &&
        positive(b.price) &&
        b.price <= 10000000 &&
        r.expires <= r.observed + 7 * day,
    );
  } else if (k === "fx") {
    exact(b, ["date", "rate"]);
    check(
      r.topic === "BR" &&
        r.parent === null &&
        iso(r.observed) === b.date &&
        r.external_id === b.date &&
        Date.parse(b.date + "T00:00:00-03:00") === r.observed &&
        positive(b.rate) &&
        b.rate < 1000000 &&
        r.expires === Math.min(r.observed + 4 * day, r.collected + day),
    );
  } else {
    check(
      r.topic === "cabos" &&
        uuid.test(r.external_id) &&
        uuid.test(r.parent) &&
        r.expires <= r.observed + ttl,
    );
    if (k === "variant") {
      exact(b, ["price", "grams"]);
      check(positive(b.price) && positive(b.grams));
    } else if (k === "stock") {
      exact(b, ["warehouses"]);
      check(
        Array.isArray(b.warehouses) &&
          b.warehouses.length &&
          b.warehouses.length <= 80,
      );
      const ids = new Set();
      for (const w of b.warehouses) {
        exact(w, ["units", "area"]);
        check(
          typeof w.area === "string" &&
            /^[1-9]\d{0,8}$/.test(w.area) &&
            nonnegative(w.units) &&
            !ids.has(w.area),
        );
        ids.add(w.area);
      }
    } else {
      exact(b, ["low", "high", "options"]);
      check(
        nonnegative(b.low) &&
          nonnegative(b.high) &&
          b.low <= b.high &&
          positive(b.options) &&
          b.options <= 100,
      );
    }
  }
  return b;
}
export async function variantCache(e: Store) {
  const v = await cachedCJ(e, "variant");
  if (!v) return null;
  const row = await repo(e)
    .stmt(
      "SELECT id FROM supplier_reads WHERE scope='C4:CN-BR:1:variant' AND state='complete' AND started=? AND points=10",
      v.observed,
    )
    .first<Row>();
  return row && uuid.test(row.id)
    ? {
        id: row.id,
        observed: v.observed,
        body: { price: v.price, grams: v.grams },
      }
    : null;
}
// Recompute eligibility and ancestry on every read. A terminal decision cannot revive an earlier value.
export async function records(e: Store) {
  const { stmt } = repo(e);
  const rows = (
    await stmt(
      `SELECT f.*,a.action,r.decision,r.reason,r.at,r.seq,r.reviewer,
 f.rowid=(SELECT max(newer.rowid) FROM source_facts newer WHERE newer.kind=f.kind AND newer.topic=f.topic) AS latest,
 (SELECT action FROM candidate_checks cc WHERE cc.candidate=f.id ORDER BY cc.version DESC LIMIT 1) AS ruling,
 (SELECT max(cc.at) FROM candidate_checks cc WHERE cc.candidate=f.id AND cc.action='reject') AS rejected_at
 FROM source_facts f JOIN source_attempts a ON f.id=a.id AND a.fact=f.id AND a.state='complete'
 LEFT JOIN source_reviews r ON r.fact=f.id AND r.seq=(SELECT max(seq) FROM source_reviews WHERE fact=f.id)
 ORDER BY (f.expires>?) DESC,f.rowid DESC LIMIT 100`,
      Date.now(),
    ).all<Row>()
  ).results;
  const now = Date.now(),
    result: Row[] = [];
  for (const r of rows) {
    try {
      const body = validateFact(r, now);
      check(
        r.action === actionKey(r.kind, r.topic, r.parent, body) &&
          (await digest(r)) === r.digest,
      );
      if (r.seq !== null) {
        check(
          Number.isSafeInteger(r.at) &&
            r.at >= r.collected &&
            r.at <= now &&
            r.reviewer === "owner-access",
        );
        check(
          (r.seq === 1 && r.decision === "approve" && r.reason === "checked") ||
            (r.seq === 2 &&
              r.decision === "revoke" &&
              r.reason === "withdraw") ||
            ([1, 2].includes(r.seq) &&
              r.decision === "invalidate" &&
              ["scope", "conflict"].includes(r.reason)),
        );
      }
      const status =
        r.decision === "invalidate"
          ? "Inválida"
          : r.decision === "revoke"
            ? "Revogada"
            : r.expires <= now
              ? "Expirada"
              : !r.latest
                ? "Substituída"
                : r.decision === "approve" &&
                    r.seq === 1 &&
                    r.reason === "checked"
                  ? "Revisada"
                  : "Em revisão";
      result.push({
        id: r.id,
        ...(r.kind === "candidate"
          ? {
              latest: !!r.latest,
              rejected: r.ruling === "reject",
              rejectedAt: r.rejected_at,
            }
          : {}),
        kind: r.kind,
        topic: r.topic,
        parent: r.parent,
        external: r.external_id,
        ...sources[r.kind as Kind],
        body,
        observed: r.observed,
        collected: r.collected,
        expires: r.expires,
        status,
        version: r.seq || 0,
        decision: r.decision,
        reviewed: r.at,
        reason: r.reason,
      });
    } catch {
      /* No arbitrary DB fields in output. */
    }
  }
  const variant = result.find(
    (r) => r.kind === "variant" && r.status === "Revisada",
  );
  if (variant) {
    const cached = await variantCache(e);
    if (
      !cached ||
      cached.id !== variant.external ||
      cached.observed !== variant.observed ||
      cached.body.price !== variant.body.price ||
      cached.body.grams !== variant.body.grams
    )
      variant.status = "Origem indisponível";
  }
  for (const kind of ["operator", "variant", "stock", "freight"]) {
    for (const r of result.filter(
      (r) => r.kind === kind && ["Revisada", "Em revisão"].includes(r.status),
    )) {
      const parent = result.find(
        (p) =>
          p.id === r.parent &&
          p.kind ===
            (kind === "variant" || kind === "operator"
              ? "candidate"
              : "variant") &&
          p.topic === r.topic &&
          p.status === "Revisada",
      );
      // A withdrawn rejection permits new observations, never reuse of old ones.
      if (
        !parent ||
        r.expires > parent.expires ||
        parent.rejected ||
        (parent.rejectedAt != null && r.observed <= parent.rejectedAt)
      )
        r.status = "Vínculo indisponível";
      else if (kind !== "variant" && kind !== "operator") {
        const linked = await stmt(
          "SELECT summary FROM supplier_reads WHERE id=? AND scope=? AND state='complete' AND started=? AND points=10 AND day=?",
          r.external,
          "L1:CN-BR:1:" + kind,
          r.observed,
          iso(r.observed),
        ).first<Row>();
        if (
          kind === "freight" &&
          !result.some(
            (w) =>
              w.kind === "stock" &&
              w.parent === parent.id &&
              w.status === "Revisada" &&
              w.body.warehouses.some((a: Row) => a.units > 0),
          )
        )
          r.status = "Vínculo indisponível";
        if (
          linked?.summary !==
          JSON.stringify({
            source: "CJ API 2.0",
            kind,
            observed: r.observed,
            reference: parent.external,
            body: r.body,
          })
        )
          r.status = "Origem indisponível";
      }
    }
  }
  return result;
}
export const actionKey = (
  kind: Kind,
  topic: string,
  parent: string | null,
  fields?: Row,
) =>
  [
    kind,
    topic,
    parent || "",
    ...(kind === "operator" ? [fields?.date, fields?.price] : []),
  ].join(":");
export const live =
  "(SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')";
export function subtotal(
  product: Row | null,
  freight: Row | null,
  fx: Row | null,
) {
  if (
    !product ||
    !freight ||
    product.currency !== "USD" ||
    freight.currency !== "USD" ||
    freight.parent !== product.id
  )
    return null;
  const low = product.body.price + freight.body.low,
    high = product.body.price + freight.body.high;
  if (!nonnegative(low) || !nonnegative(high) || high < low) return null;
  const convert = (x: number) =>
    Number((BigInt(x) * BigInt(fx!.body.rate) + 5000n) / 10000n);
  return {
    usdCents: [low, high],
    brlCents:
      fx?.currency === "BRL" && positive(fx.body.rate) && fx.body.rate < 1000000
        ? [convert(low), convert(high)]
        : null,
  };
}
export function business(rows: Row[], topic: string, tool: string) {
  const valid = rows.filter(
    (r) =>
      r.kind !== "operator" &&
      r.status === "Revisada" &&
      r.expires > Date.now(),
  );
  const find = (k: string) =>
    valid.find(
      (r) => r.kind === k && r.topic === (k === "fx" ? "BR" : topic),
    ) || null;
  const candidate = find("candidate"),
    fx = find("fx");
  if (
    rows.some((r) => r.topic === topic && r.kind === "candidate") &&
    (!candidate?.latest || candidate.rejected)
  )
    return null;
  const child = (kind: string, parent: Row | null) => {
    const r = find(kind);
    return r &&
      parent &&
      r.parent === parent.id &&
      r.expires <= parent.expires &&
      (parent.rejectedAt == null || r.observed > parent.rejectedAt)
      ? r
      : null;
  };
  const variant = child("variant", candidate),
    stock = child("stock", variant);
  const freight = stock?.body.warehouses.some((a: Row) => a.units > 0)
    ? child("freight", variant)
    : null;
  const facts = (
    tool === "evidence"
      ? [fx]
      : tool === "supplier"
        ? [variant, stock, freight]
        : [variant, freight, fx]
  ).filter((x): x is Row => !!x);
  if (!facts.length) return null;
  const references = facts.map((x) => ({
    kind: x.kind,
    source: x.origin,
    scope: x.scope,
    unit: x.unit,
    currency: x.currency,
    asOf: x.observed,
    until: x.expires,
    value: x.body,
  }));
  return {
    origin: "Referências revisadas",
    date: Math.max(...facts.map((x) => x.observed)),
    validUntil: Math.min(...facts.map((x) => x.expires)),
    references,
    ...(tool === "economics"
      ? {
          subtotal: subtotal(variant, freight, fx),
          contribution: null,
          missing: [
            "Receita efetiva",
            "Tributos",
            "Taxas",
            "Logística reversa",
            "Demais custos",
          ],
        }
      : {}),
    ...(tool === "evidence"
      ? {
          candidate: candidate ? "Tema indicado pelo titular" : null,
          retail: null,
          eligible: false,
        }
      : {}),
    demand: null,
    margin: null,
  };
}

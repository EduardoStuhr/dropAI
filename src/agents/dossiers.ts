import { repo } from "../db.ts";
// A private, rebuildable view. No row from a caller; no stock or price promotion.
import type { Row } from "../core.ts";
import type { researchReference } from "../desk/registry.ts";
import { watchCard } from "./monitor.ts";
import { ensure, exact } from "./contracts.ts";
import {
  isResearch,
  researchTopic,
  sourceURL,
  validateFields,
} from "./research.ts";

export const batchSQL = `SELECT t.id,t.run,t.actor,t.kind,t.mode,t.created,t.updated,t.result,
 l.status AS receipt,l.created AS sent,l.inputs,l.outputs,l.model
 FROM tasks t JOIN ledger l ON l.task=t.id AND l.run=t.run AND l.actor=t.actor AND l.web=1
 WHERE t.input_policy=? AND t.state='Concluída' AND t.mode='Pesquisa' AND t.approval=1
 AND t.sender='Titular' AND t.market='Brasil' AND t.result IS NOT NULL`;

const day = 86400000;
const columns = [
  "kind",
  "name",
  "supplier",
  "sku",
  "origin",
  "availability",
  "priceKind",
  "priceCents",
  "evidence",
  "sourceUrls",
  "observedAt",
  "status",
  "demand",
  "confirmedStock",
  "eligible",
];
const canonical = (s: string) =>
  s.normalize("NFC").toLocaleLowerCase("pt-BR").replace(/ +/g, " ");
// Do not merge punctuation variants of SKU, or names across suppliers.
const identity = (r: Row) =>
  JSON.stringify([
    r.kind,
    canonical(r.supplier),
    r.sku,
    r.sku ? null : canonical(r.name),
  ]);

export function checkedBatch(
  t: Row,
  offline: boolean,
  now = Date.now(),
): Row[] {
  ensure(
    t &&
      isResearch(t) &&
      t.id === t.run + ":0" &&
      /^[a-f0-9-]{36}$/.test(t.run) &&
      Number.isSafeInteger(t.created) &&
      t.created > 0 &&
      Number.isSafeInteger(t.updated) &&
      Number.isSafeInteger(t.sent) &&
      Number.isSafeInteger(t.inputs) &&
      Number.isSafeInteger(t.outputs) &&
      t.inputs > 0 &&
      t.outputs > 0 &&
      t.model === "gpt-6-luna" &&
      t.receipt?.startsWith("Resposta validada · itens ") &&
      t.created <= t.sent &&
      t.sent <= t.updated &&
      t.updated <= now,
  );
  const r = JSON.parse(t.result),
    b = r.research;
  ensure(
    r.skill?.channel === (offline ? "offline" : "qa") &&
      r.skill?.actor === t.actor &&
      r.run === t.run &&
      r.model === t.model &&
      r.verdict === "sem_prova" &&
      r.origin === "Externo • QA" &&
      Number.isSafeInteger(r.observedAt) &&
      r.observedAt >= t.sent &&
      r.observedAt <= t.updated &&
      r.observedAt > now - day &&
      b?.version === 1 &&
      b.eligible === false &&
      b.subject === t.kind.slice(4) &&
      Array.isArray(b.observations) &&
      b.observations.length <= 4 &&
      Array.isArray(r.sources) &&
      r.sources.length <= 12,
  );
  const type = researchTopic(b.subject)!.kind;
  const links = new Set<string>(),
    seen = new Set<string>();
  for (const x of b.observations) {
    ensure(
      exact(x, columns) &&
        x.kind === type &&
        x.status === "citado_nao_verificado" &&
        x.eligible === false &&
        x.demand === null &&
        x.confirmedStock === null &&
        Number.isSafeInteger(x.observedAt) &&
        x.observedAt >= t.sent &&
        x.observedAt <= r.observedAt &&
        x.observedAt > now - day &&
        Array.isArray(x.sourceUrls) &&
        x.sourceUrls.length >= 1 &&
        x.sourceUrls.length <= 12 &&
        new Set(x.sourceUrls).size === x.sourceUrls.length,
    );
    const {
      name,
      supplier,
      sku,
      origin,
      availability,
      priceKind,
      priceCents,
      evidence,
    } = x;
    ensure(
      priceCents === null ||
        (Number.isSafeInteger(priceCents) &&
          priceCents > 0 &&
          priceCents < 1e7),
    );
    const price =
      priceCents === null
        ? null
        : "R$ " +
          Math.floor(priceCents / 100) +
          "," +
          String(priceCents % 100).padStart(2, "0");
    ensure(
      validateFields(
        {
          name,
          supplier,
          sku,
          origin,
          availability,
          priceKind,
          price,
          evidence,
        },
        type,
      ) === priceCents,
    );
    const key = identity(x);
    ensure(!seen.has(key));
    seen.add(key);
    for (const link of x.sourceUrls) {
      ensure(
        sourceURL(link) === link &&
          r.sources.some(
            (s: Row) =>
              s.url === link &&
              s.at === x.observedAt &&
              s.confidence === "Citação externa a verificar",
          ),
      );
      links.add(link);
    }
  }
  ensure(links.size === r.sources.length);
  return b.observations;
}

export function dossiers(
  tasks: Row[],
  offline: boolean,
  now = Date.now(),
  reference: Awaited<ReturnType<typeof researchReference>> = null,
) {
  const index = new Map<string, Row>();
  const recent: Record<string, { run: string; accepted: number; at: number }> =
    {};
  let held = 0,
    expired = 0,
    duplicate = 0;
  const receipts = new Set<string>(),
    repeated = new Set<string>();
  for (const task of tasks) {
    if (receipts.has(task.id)) repeated.add(task.id);
    receipts.add(task.id);
  }
  for (const task of tasks) {
    if (repeated.has(task.id)) {
      held++;
      duplicate++;
      continue;
    }
    let rows: Row[];
    try {
      rows = checkedBatch(task, offline, now);
    } catch {
      held++;
      // Separate structurally valid but expired receipts from invalid ones.
      // Never return stale observations or use them for comparisons.
      if (Number.isSafeInteger(task.updated) && task.updated <= now) {
        try {
          checkedBatch(task, offline, task.updated);
          expired++;
        } catch {
          /* quarantine */
        }
      }
      continue;
    }
    const subject = task.kind.slice(4);
    if (!recent[subject] || task.updated > recent[subject].at)
      recent[subject] = {
        run: task.run.slice(0, 8),
        accepted: rows.length,
        at: task.updated,
      };
    for (const r of rows) {
      const key = identity(r);
      if (!index.has(key))
        index.set(key, {
          kind: r.kind,
          supplier: r.supplier,
          name: r.name,
          sku: r.sku,
          observations: [],
          conflicts: [],
          eligible: false,
          verdict: "sem_prova",
          stock: null,
          landedCents: null,
          contributionCents: null,
        });
      const card = index.get(key)!;
      card.observations.push({
        subject,
        actor: task.actor,
        run: task.run.slice(0, 8),
        page: r.sourceUrls.length === 1 ? r.sourceUrls[0] : null,
        at: r.observedAt,
        until: r.observedAt + day,
        name: r.name,
        origin: r.origin,
        availability: r.availability,
        priceKind: r.priceKind,
        cents: r.priceCents,
        hosts: [
          ...new Set(r.sourceUrls.map((u: string) => new URL(u).hostname)),
        ],
      });
    }
  }
  const cards = Array.from(index.values());
  for (const card of cards) {
    const entries: Row[] = card.observations;
    for (const [field, description] of [
      ["name", "identidade"],
      ["origin", "origem"],
      ["availability", "disponibilidade"],
    ]) {
      if (
        new Set(
          entries
            .map((x) => canonical(x[field]))
            .filter((x) => x !== "sem_prova"),
        ).size > 1
      )
        card.conflicts.push(description);
    }
    for (const k of ["aquisicao", "varejo", "frete"]) {
      if (
        new Set(entries.filter((x) => x.priceKind === k).map((x) => x.cents))
          .size > 1
      )
        card.conflicts.push(k);
    }
    card.revisions = entries.length;
    entries.sort((a, b) => b.at - a.at);
    card.name = entries[0].name;
    card.monitor = watchCard(card, now);
    const last = entries[0];
    const checked =
      card.kind === "product" &&
      card.sku &&
      last.page &&
      !card.conflicts.length &&
      entries[1]?.at !== last.at
        ? reference?.(card.sku, last.page)
        : null;
    const comparable =
      checked?.cents != null &&
      last.cents != null &&
      checked.method === "match" &&
      last.priceKind === "varejo";
    card.validation = {
      runs: entries.length,
      distinctHosts: new Set(entries.flatMap((x) => x.hosts)).size,
      journalAt: checked?.reviewed ?? null,
      observed: checked?.observed ?? null,
      expires: checked?.until ?? null,
      draftAt: checked?.draftAt ?? null,
      draftUntil: checked?.draftUntil ?? null,
      retailAgreement: comparable ? checked!.cents === last.cents : null,
      pageVerified: false,
      commercial: false,
    };
    if (card.validation.retailAgreement === false)
      card.monitor.flags.push("Preço divergente do diário revisado");
    card.observations = entries.slice(0, 4).map(({ page, ...safe }) => safe);
  }
  return {
    version: 1,
    monitor: {
      expired,
      duplicate,
      invalid: held - expired - duplicate,
      flagged: cards.filter((x) => x.monitor.flags.length).length,
      products: cards.filter((x) => x.kind === "product").length,
      nextExpiry: cards.length
        ? Math.min(...cards.map((x) => x.monitor.reviewBy))
        : null,
      automatic: false,
    },
    recent,
    held,
    offline,
    total: cards.length,
    asOf: now,
    cards: cards
      .sort(
        (a, b) =>
          Number(!!b.monitor.flags.length) - Number(!!a.monitor.flags.length) ||
          a.monitor.reviewBy - b.monitor.reviewBy,
      )
      .slice(0, 60),
  };
}

export async function localIndex(db: D1Database) {
  // Do not page, request a URL, reissue research or mix fixture and QA receipts.
  const { stmt } = repo({ DB: db });
  return (
    await stmt(
      batchSQL +
        " AND t.updated>? AND length(CAST(t.result AS BLOB))<=16384 ORDER BY t.updated DESC,t.id DESC LIMIT 20",
      "live-v1",
      Date.now() - 86400000,
    ).all<Row>()
  ).results;
}

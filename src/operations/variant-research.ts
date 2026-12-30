// A single authorized catalog read can supply all three deterministic readers.
// No fetch, model, credential, task creation, raw URL or catalog write here.
import { researchSku } from "../agents/research.ts";
import type { Row } from "../core.ts";
import { dossiers } from "../agents/dossiers.ts";
import { check } from "../sources/readers.ts";

export const researchConfirmation = "GUBO_CATALOG_TRIAGE_ONCE";
export const lifetime = 300000;
export async function enabledReaders(db: D1Database) {
  check(
    (await db
      .prepare(
        "SELECT count(*)=3 AS ok FROM operators WHERE enabled=1 AND name IN ('ATLAS','MERCURY','TITAN')",
      )
      .first<number>("ok")) === 1,
  );
}
export function screenVariants(
  entries: Row[],
  more: boolean,
  tasks: Row[],
  observed: number,
  offline: boolean,
  now = Date.now(),
) {
  check(
    Number.isSafeInteger(observed) &&
      observed > 0 &&
      observed <= now &&
      observed + lifetime > now &&
      tasks.length <= 20 &&
      entries.length <= 10,
  );
  const own = new Set<string>(),
    codes = new Map<string, string>();
  // Reject ambiguous merchant aliases even though they are not returned.
  for (const v of entries) {
    const primary = v.standardSku.toUpperCase();
    check(!own.has(primary));
    own.add(primary);
    for (const code of [primary, v.boundSku.toUpperCase()]) {
      check(!codes.has(code) || codes.get(code) === primary);
      codes.set(code, primary);
    }
  }
  const view = dossiers(tasks, offline, now);
  // With up to 80 observations, the card projection may be truncated to 60.
  // Never use a truncated index to claim a unique match.
  const full = view.total === view.cards.length;
  let until = observed + lifetime;
  const variants = entries.map((v, idx) => {
    const supported = researchSku(v.standardSku);
    const exact =
      full && supported
        ? view.cards.filter(
            (c) => c.kind === "product" && c.sku === v.standardSku,
          )
        : [];
    for (const c of exact) until = Math.min(until, c.monitor.reviewBy);
    const ambiguous = exact.length > 1 || exact.some((c) => c.conflicts.length);
    const atlas = !supported
      ? "código fora do contrato de citação"
      : !full
        ? "recorte incompleto"
        : !exact.length
          ? "sem citação exata no recorte"
          : ambiguous
            ? "conflito de fichas"
            : "coincidência textual a verificar";
    // Same code is only a lead. It cannot establish seller, product or price equivalence.
    return {
      line: idx + 1,
      standardSku: v.standardSku,
      product: v.product,
      color: v.color,
      size: v.size,
      available: v.available,
      reason: v.reason,
      referenceCents: v.referenceCents,
      currency: "BRL",
      unit: "unidade",
      atlas,
      mentions: full && supported ? exact.length : null,
      lastMention: exact.length
        ? Math.max(...exact.map((c) => c.observations[0].at))
        : null,
      mercury: ambiguous
        ? "Reconciliar identidade antes de comparar."
        : !v.available
          ? "Reter variante indisponível."
          : "Conferir identidade física e direitos.",
      titan: !v.available
        ? "Bloquear por indisponibilidade."
        : "Exigir capacidade, reserva e cotação por destino.",
      demand: null,
      originCountry: null,
      stock: null,
      freight: null,
      acquisition: null,
      margin: null,
      approved: false,
    };
  });
  check(until > now);
  const uniqueProducts = new Set(variants.map((v) => v.product));
  return {
    edition: 1,
    source: "Gubo v1 · catálogo da marca · modo teste",
    channel: offline ? "fixture interceptada" : "QA · leitura de teste",
    observed,
    until,
    more,
    variants,
    products: uniqueProducts.size,
    available: variants.filter((v) => v.available).length,
    retained: tasks.length - view.held,
    held: view.held,
    inference: "local",
    modelCalls: 0,
    additionalProviderRequests: 0,
    commercialEvidence: false,
    verdict: "sem_prova",
  };
}

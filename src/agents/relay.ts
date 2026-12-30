// Fixed local pass over a single signed-in owner's retained research receipt.
// There is no model, browser, URL dereference or queue consumer in this path.
import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { live } from "../control.ts";
import { policy } from "../policy.ts";
import { researchReference } from "../desk/registry.ts";
import { batchSQL, checkedBatch, dossiers } from "./dossiers.ts";
import { analyzeResearch } from "./research.ts";
import { ensure } from "./tools.ts";
import type { Runtime } from "./runtime.ts";

export const readers = [
  "ATLAS",
  "MERCURY",
  "TITAN",
  "APOLLO",
  "SENTINEL",
  "NEXUS",
] as const;
type Reader = (typeof readers)[number];

export function pass(row: Row): Record<Reader, string> {
  const supplier = row.kind === "supplier";
  return {
    ATLAS:
      row.sourceUrls.length === 1
        ? "Uma página citada. Demanda N/D."
        : "Várias citações. Independência e demanda N/D.",
    MERCURY: supplier
      ? "Identificar produto e variante."
      : !row.sku
        ? "Sem SKU. Não associar por nome."
        : "SKU citado. Confrontar com o diário e o rascunho.",
    TITAN: supplier
      ? "Conferir origem, contrato e produção."
      : row.availability === "indisponivel_anunciado"
        ? "Indisponibilidade anunciada. Não encaminhar ao fornecedor."
        : !row.sku
          ? "Falta variante para verificar saldo e frete."
          : "Verificar capacidade, saldo, destino e validade da cotação.",
    APOLLO:
      row.priceKind === "varejo"
        ? "Varejo não comprova aquisição. Margem N/D."
        : row.priceKind === "aquisicao"
          ? "Aquisição anunciada. Confirmar unidade, taxas e custo entregue."
          : row.priceKind === "frete"
            ? "Frete sem serviço e destino confirmados. Margem N/D."
            : "Sem preço aplicável. Margem N/D.",
    SENTINEL:
      "Exigir fonte primária independente e conferir vigência antes de decidir.",
    NEXUS: supplier
      ? "Pendente de catálogo e políticas."
      : !row.sku
        ? "Retornar para identificação da variante."
        : "Reter para verificação independente. Sem aprovação.",
  };
}
export async function relay(e: Runtime, id: string, sourceId: string) {
  const { stmt } = repo(e),
    scope = policy(e);
  const input = await stmt(
    batchSQL + " AND t.id=?",
    scope,
    sourceId,
  ).first<Row>();
  ensure(input, "Lote indisponível");
  const stamp = await stmt(
    "SELECT coalesce(max(rowid),0) n FROM sku_journal",
  ).first<number>("n");
  const [recent, reference] = await Promise.all([
    stmt(
      batchSQL + " ORDER BY t.updated DESC,t.id DESC LIMIT 200",
      scope,
    ).all<Row>(),
    e.testTransport ? null : await researchReference(e),
  ]);
  // A standalone APOLLO review can predate this version. Reuse only a
  // completed receipt that can be reconstructed from this exact batch.
  const priorSQL = `SELECT id,run,actor,mode,state,sender,market,created,updated,result
    FROM tasks WHERE input_policy=? AND kind='research:review'
    AND json_extract(result,'$.reviewOf')=?`;
  const prior = (await stmt(priorSQL + " LIMIT 2", scope, sourceId).all<Row>())
    .results;
  const previous = prior[0];
  const now = Date.now();
  const rows = checkedBatch(input, !!e.testTransport, now);
  ensure(rows.length > 0, "Lote sem linhas citadas");
  if (previous) {
    const p = JSON.parse(previous.result);
    ensure(
      prior.length === 1 &&
        previous.actor === "APOLLO" &&
        previous.mode === "Local" &&
        previous.sender === "Titular" &&
        previous.market === "Brasil" &&
        previous.state === "Concluída" &&
        /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(previous.run) &&
        previous.id === previous.run + ":0" &&
        Number.isSafeInteger(previous.created) &&
        previous.created >= input.updated &&
        previous.updated === previous.created &&
        p.observedAt === previous.created &&
        p.observedAt <= now &&
        p.origin ===
          (scope === "lab" ? "Fixture interceptada" : "Externo • QA") &&
        p.verdict === "sem_prova" &&
        JSON.stringify(p.apolloResearch) ===
          JSON.stringify(analyzeResearch(rows)),
      "Revisão APOLLO divergente. Conferir origem.",
    );
  }
  let until = Math.min(...rows.map((x) => x.observedAt + 86400000));
  ensure(
    recent.results.some((x) => x.id === sourceId && x.result === input.result),
    "Origem fora do recorte atual",
  );
  const view = dossiers(recent.results, !!e.testTransport, now, reference);
  const refs = rows.map((row) => {
    // Never attach unrelated observations by resemblance, title, price or domain.
    const card =
      row.kind === "product" && row.sku
        ? view.cards.find(
            (c) =>
              c.sku === row.sku &&
              c.supplier === row.supplier &&
              c.name === row.name &&
              c.kind === row.kind,
          )
        : null;
    const v = pass(row);
    if (card) {
      const info = card.validation;
      until = Math.min(
        until,
        card.monitor.reviewBy,
        info.expires ?? Infinity,
        info.draftUntil ?? Infinity,
      );
      v.ATLAS +=
        " Mesma variante citada em " +
        info.runs +
        " registro(s), " +
        info.distinctHosts +
        " domínio(s).";
      if (info.draftAt)
        v.MERCURY =
          "SKU coincide com rascunho do retrato. Equivalência física N/D.";
      if (info.journalAt)
        v.TITAN +=
          " URL e SKU constam no diário compartilhado. Página não revalidada.";
      if (info.retailAgreement === false)
        v.APOLLO = "Varejo divergente do diário. Custo e margem N/D.";
      if (card.monitor.flags.length) {
        v.SENTINEL =
          card.monitor.flags.join(" · ") +
          ". Conferência independente pendente.";
        v.NEXUS = "Reter para reconciliação de alertas com SENTINEL.";
      }
    }
    return v;
  });
  const outputs = readers
    .map((actor, i) => ({
      id: id + ":" + i,
      actor,
      parents:
        previous && actor === "SENTINEL"
          ? [id + ":2", previous.id]
          : i
            ? [id + ":" + (i - 1)]
            : [],
      result: {
        origin: "Local · revisão histórica",
        observedAt: now,
        verdict: "sem_prova",
        answer: "Triagem local de citações. Nenhuma autorização comercial.",
        reviewOf: sourceId,
        ...(previous && actor === "SENTINEL"
          ? { reusedApollo: previous.id }
          : {}),
        until,
        // Reference is source task + ordinal among accepted observations.
        routing: refs.map((v, j) => ({ line: j + 1, actor, check: v[actor] })),
      },
    }))
    .filter((step) => !(previous && step.actor === "APOLLO"));
  // Compare-and-set both paths. If a standalone review wins after our read,
  // reject the whole insert. A subsequent manual pass will see that receipt.
  const priorGuard = previous
    ? `(SELECT count(*) FROM (${priorSQL}))=1 AND EXISTS(SELECT 1 FROM (${priorSQL})
      WHERE id=? AND run=? AND actor='APOLLO' AND mode='Local' AND sender='Titular' AND market='Brasil'
      AND state='Concluída' AND created=? AND updated=? AND result=?)`
    : `NOT EXISTS(${priorSQL})`;
  // All missing task receipts or none. Not pending, not eligible for dispatch.
  const inserted = await stmt(
    `WITH steps AS (SELECT value AS v FROM json_each(?))
    INSERT INTO tasks(id,run,actor,sender,goal,kind,mode,priority,parents,created,due,deadline,state,updated,market,input_policy,result)
    SELECT json_extract(v,'$.id'),?,json_extract(v,'$.actor'),'Titular','Conferência de lote','research:route','Local',2,json_extract(v,'$.parents'),?,?,?,'Concluída',?,'Brasil',?,json_extract(v,'$.result')
    FROM steps WHERE ${live}
    AND (SELECT json_extract(value,'$.scheduled') FROM records WHERE name='control')=0
    AND (SELECT count(*) FROM operators WHERE enabled=1 AND name IN ('ATLAS','MERCURY','TITAN','APOLLO','SENTINEL','NEXUS'))=6
    AND ${priorGuard}
    AND NOT EXISTS(SELECT 1 FROM tasks WHERE run=? OR (input_policy=? AND kind='research:route' AND json_extract(result,'$.reviewOf')=?))
    AND EXISTS(SELECT 1 FROM (${batchSQL}) WHERE id=? AND result=? AND receipt=? AND updated=? AND actor=? AND kind=? AND sent=?)
    AND (SELECT coalesce(max(rowid),0) FROM sku_journal)=?
    AND ? < ? AND unixepoch()*1000+1000 < ? RETURNING id`,
    JSON.stringify(outputs),
    id,
    now,
    now,
    until,
    now,
    scope,
    scope,
    sourceId,
    ...(previous
      ? [
          scope,
          sourceId,
          previous.id,
          previous.run,
          previous.created,
          previous.updated,
          previous.result,
        ]
      : []),
    id,
    scope,
    sourceId,
    scope,
    sourceId,
    input.result,
    input.receipt,
    input.updated,
    input.actor,
    input.kind,
    input.sent,
    stamp,
    Date.now(),
    until,
    until,
  ).all();
  ensure(
    inserted.results.length === outputs.length,
    "Lote já encaminhado, alterado ou bloqueado",
  );
  return {
    run: id,
    local: true,
    commercial: false,
    created: outputs.length,
    reusedApollo: !!previous,
  };
}

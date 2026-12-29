import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { ownerCJ, type CJBindings } from "../cj-auth.ts";
import type { IdentityBindings } from "../access.ts";
import type { CJ } from "../cj.ts";
import {
  actionKey,
  business,
  digest,
  keyFor,
  live,
  records,
  sources,
  topics,
  validateFact,
  variantCache,
  type Kind,
  type Store,
} from "./registry.ts";
import {
  check,
  day,
  exact,
  fxRead,
  iso,
  SourceError,
  ttl,
  uuid,
} from "./readers.ts";
type Env = Store &
  IdentityBindings &
  CJBindings &
  CJ & { BCB_READ_ENABLED?: string };
const answer = (data: Row, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const safe = (x: unknown) =>
  x instanceof SourceError
    ? x.message
    : "Fonte indisponível ou resposta incompatível";
// Re-project old failures from D1. Do not echo arbitrary persisted diagnostics.
const diagnostics = new Set([
  "Limite de frequência ou pontos CJ",
  "Acesso CJ recusado",
  "CJ suspensa • reativação manual",
  "Limite de pontos CJ",
  "Resposta CJ incompatível",
  "Sem observação de estoque na China",
  "Sem modalidade retornada",
  "Sem boletim no período",
  "Boletim BCB desatualizado",
  "Boletim repetido. Validade anterior preservada",
  "Pausa global ativa",
  "Contrato de fonte inválido",
  "BCB indisponível ou resposta incompatível",
]);
const decisions = {
  approve: ["checked"],
  revoke: ["withdraw"],
  invalidate: ["scope", "conflict"],
};
const state = (e: Store) =>
  repo(e)
    .stmt("SELECT 1 WHERE " + live)
    .first();
async function review(e: Store, b: Row) {
  exact(b, ["op", "id", "fact", "version", "decision", "reason"]);
  check(
    typeof b.fact === "string" &&
      uuid.test(b.fact) &&
      [0, 1].includes(b.version) &&
      typeof b.decision === "string" &&
      Object.hasOwn(decisions, b.decision) &&
      decisions[b.decision as keyof typeof decisions].includes(b.reason),
  );
  const { stmt } = repo(e);
  const prior = await stmt(
    "SELECT * FROM source_reviews WHERE id=?",
    b.id,
  ).first<Row>();
  if (prior) {
    check(
      prior.fact === b.fact &&
        prior.seq === b.version + 1 &&
        prior.decision === b.decision &&
        prior.reason === b.reason,
      "Identificador em conflito",
    );
    return answer({ replayed: true });
  }
  const r = (await records(e)).find((x) => x.id === b.fact);
  check(
    r &&
      r.version === b.version &&
      r.status === (b.version ? "Revisada" : "Em revisão"),
    "Referência expirada ou alterada",
  );
  check(b.version === 0 ? b.decision !== "revoke" : b.decision !== "approve");
  const now = Date.now();
  // Terminal decisions remain available under emergency pause.
  const result = await stmt(
    `INSERT OR IGNORE INTO source_reviews(id,fact,seq,decision,reason,reviewer,at)
 SELECT ?,?,?,?,?,'owner-access',? WHERE (?!='approve' OR ${live}) AND EXISTS(SELECT 1 FROM source_facts WHERE id=? AND expires>?)
 AND (SELECT count(*) FROM source_reviews WHERE fact=?)=?`,
    b.id,
    b.fact,
    b.version + 1,
    b.decision,
    b.reason,
    now,
    b.decision,
    b.fact,
    now,
    b.fact,
    b.version,
  ).run();
  check(result.meta.changes, "Pausa ou versão alterada");
  return answer({ ok: true });
}
export async function sourceAPI(
  e: Env,
  b: Row | null,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true" || !owner)
    return answer(
      { error: "Fontes restritas ao titular no QA com Access" },
      403,
    );
  const vault = ownerCJ(e, send),
    { stmt, limit } = repo(e);
  if (b === null) {
    const rows = await records(e);
    const warnings = (
      await stmt(
        "SELECT action,started,state,error FROM source_attempts WHERE state!='complete' ORDER BY started DESC LIMIT 10",
      ).all<Row>()
    ).results;
    const cache = await variantCache(e);
    const last = await stmt(
      "SELECT state,started FROM supplier_reads WHERE scope='C4:CN-BR:1:variant' ORDER BY started DESC LIMIT 1",
    ).first<Row>();
    const linked =
      cache &&
      (await stmt(
        "SELECT 1 FROM cj_links WHERE id=? AND started=?",
        cache.id,
        cache.observed,
      ).first());
    return answer({
      rows,
      topics,
      logistics: await vault.logisticsStatus(),
      fx: e.BCB_READ_ENABLED === "true",
      c4: {
        state: cache
          ? "Fresca"
          : last?.state === "complete"
            ? last.started <= Date.now() - ttl
              ? "Expirada"
              : "Incompatível"
            : last?.state === "failed"
              ? "Falha na leitura"
              : last
                ? "Pendente"
                : "Sem leitura",
        at: last?.started ?? null,
        linked: !!linked,
      },
      warnings: warnings
        .filter(
          (w) =>
            ["pending", "failed"].includes(w.state) &&
            Number.isSafeInteger(w.started) &&
            Object.hasOwn(sources, w.action.split(":")[0]),
        )
        .map((w) => ({
          kind: w.action.split(":")[0],
          at: w.started,
          state: w.state,
          error:
            w.state === "pending"
              ? null
              : diagnostics.has(w.error)
                ? w.error
                : "Fonte indisponível ou resposta incompatível",
        })),
      calculation: business(rows, "cabos", "economics")?.subtotal ?? null,
    });
  }
  if (!(await limit("sources/" + Math.floor(Date.now() / 60000), 30)))
    return answer({ error: "Aguarde antes de solicitar novamente" }, 429);
  let claimed = false;
  try {
    check(b && typeof b.id === "string" && uuid.test(b.id));
    if (b.op === "review") return await review(e, b);
    exact(b, [
      "op",
      "id",
      "kind",
      "topic",
      "parent",
      "confirm",
      ...(b.kind === "operator" ? ["date", "price"] : []),
    ]);
    check(
      b.op === "collect" &&
        b.confirm === true &&
        typeof b.kind === "string" &&
        Object.hasOwn(sources, b.kind),
    );
    const kind = b.kind as Kind,
      topic = b.topic;
    const cj = ["variant", "stock", "freight"].includes(kind);
    const manual = kind === "operator";
    if (manual) {
      check(
        topics.includes(topic) &&
          typeof b.parent === "string" &&
          uuid.test(b.parent) &&
          typeof b.date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(b.date) &&
          Number.isSafeInteger(b.price) &&
          b.price > 0 &&
          b.price <= 10000000,
      );
      const at = Date.parse(b.date + "T00:00:00-03:00");
      check(
        Number.isSafeInteger(at) &&
          iso(at) === b.date &&
          at <= Date.now() &&
          Date.now() < at + 7 * day,
        "Data fora da janela de sete dias",
      );
    } else
      check(
        cj
          ? topic === "cabos" &&
              typeof b.parent === "string" &&
              uuid.test(b.parent)
          : b.parent === null &&
              (kind === "fx" ? topic === "BR" : topics.includes(topic)),
      );
    const action = actionKey(kind, topic, b.parent, b);
    const prior = await stmt(
      "SELECT action,state,fact FROM source_attempts WHERE id=?",
      b.id,
    ).first<Row>();
    if (prior) {
      check(
        prior.action === action && prior.state === "complete",
        "Pedido registrado, ambíguo ou em conflito",
      );
      return answer({ id: prior.fact, replayed: true });
    }
    const guard = async () => {
      check(await state(e), "Pausa global ativa");
      if (!cj && !manual) return null;
      const list = await records(e);
      const parent = list.find(
        (r) =>
          r.id === b.parent &&
          !r.rejected &&
          r.status === "Revisada" &&
          r.kind === (kind === "variant" || manual ? "candidate" : "variant") &&
          r.topic === topic,
      );
      check(parent, "Revise o vínculo e sua validade");
      if (kind === "freight")
        check(
          list.some(
            (r) =>
              r.kind === "stock" &&
              r.parent === b.parent &&
              r.status === "Revisada" &&
              r.body.warehouses.some((w: Row) => w.units > 0),
          ),
          "Origem CN sem estoque positivo revisado",
        );
      return parent;
    };
    const parent = await guard(),
      now = Date.now();
    if (kind === "fx")
      check(e.BCB_READ_ENABLED === "true", "Leitura BCB desligada");
    const reserved = await stmt(
      `INSERT OR IGNORE INTO source_attempts(id,action,started,state)
    SELECT ?,?,?,'pending' WHERE ${live}
    AND NOT EXISTS(SELECT 1 FROM source_attempts WHERE action=? AND started>? AND (state='pending' OR ?='fx'))
    AND (SELECT count(*) FROM source_attempts WHERE action=? AND started>?)<?
    AND NOT EXISTS(SELECT 1 FROM source_facts WHERE kind=? AND topic=? AND expires>?)`,
      b.id,
      action,
      now,
      action,
      now - (kind === "fx" ? 3600000 : 30000),
      kind,
      action,
      now - day,
      kind === "fx" ? 4 : 12,
      kind,
      topic,
      now,
    ).run();
    check(
      reserved.meta.changes,
      "Registro em cache, intervalo, pausa ou limite de consultas",
    );
    claimed = true;
    let body: Row = {},
      external: string | null = null,
      observed = now,
      expires = now + 30 * day;
    if (manual) {
      external = b.date;
      observed = Date.parse(b.date + "T00:00:00-03:00");
      body = { date: b.date, price: b.price };
      expires = Math.min(parent!.expires, observed + 7 * day);
    } else if (kind === "fx") {
      await guard();
      body = await fxRead(now, send);
      external = body.date;
      observed = Date.parse(body.date + "T00:00:00-03:00");
      check(
        !(await stmt(
          "SELECT 1 FROM source_facts WHERE kind='fx' AND external_id=?",
          external,
        ).first()),
        "Boletim repetido. Validade anterior preservada",
      );
    } else if (kind === "variant") {
      const v = await variantCache(e);
      check(
        v && (parent!.rejectedAt == null || v.observed > parent!.rejectedAt),
        "C4 sem referência válida no cache",
      );
      body = v.body;
      external = v.id;
      observed = v.observed;
      expires = Math.min(parent!.expires, observed + ttl);
    } else if (kind === "stock" || kind === "freight") {
      const v = await vault.logistics(
        kind,
        b.id,
        parent!.external,
        async () => {
          await guard();
        },
      );
      body = v.body;
      external = b.id;
      observed = v.observed;
      expires = Math.min(parent!.expires, observed + ttl);
    }
    await guard();
    const collected = Date.now();
    if (kind === "fx") expires = Math.min(observed + 4 * day, collected + day);
    const row = {
      id: b.id,
      kind,
      topic,
      parent: b.parent,
      external_id: external,
      observed,
      collected,
      expires,
      body: JSON.stringify(body),
      fingerprint: keyFor(kind, topic, external, observed),
    };
    validateFact(row, collected);
    const [, saved] = await e.DB.batch([
      stmt(
        `INSERT INTO source_facts(id,kind,topic,parent,external_id,observed,collected,expires,body,fingerprint,digest)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${live} AND EXISTS(SELECT 1 FROM source_attempts WHERE id=? AND state='pending')`,
        ...Object.values(row),
        await digest(row),
        b.id,
      ),
      stmt(
        "UPDATE source_attempts SET state='complete',fact=? WHERE id=? AND state='pending' AND EXISTS(SELECT 1 FROM source_facts WHERE id=?)",
        b.id,
        b.id,
        b.id,
      ),
    ]);
    check(saved.meta.changes, "Pausa ou conflito durante a gravação");
    return answer({ id: b.id });
  } catch (err) {
    const error = safe(err);
    if (claimed)
      await stmt(
        "UPDATE source_attempts SET state='failed',error=? WHERE id=? AND state='pending'",
        error,
        b.id,
      ).run();
    return answer({ error }, 409);
  }
}

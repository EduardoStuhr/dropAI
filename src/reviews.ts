import { repo } from "./db.ts";
import type { Row } from "./core.ts";
import { briefs, dossier, type Dossier } from "./assessment.ts";
import { revision, products } from "./research.ts";

type Env = { DB: D1Database; REVIEW_OWNER_SHA256?: string };
const live =
  "(SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')";
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const deny = (error: string, status = 409) => reply({ error }, status);
export function owner(r: Request, e: Env, role: string) {
  const pin = e.REVIEW_OWNER_SHA256;
  const cert = r.cf?.tlsClientAuth as
    IncomingRequestCfProperties["tlsClientAuth"] | undefined;
  return (
    role === "Admin" &&
    !!pin &&
    /^[a-f0-9]{64}$/i.test(pin) &&
    cert?.certVerified === "SUCCESS" &&
    cert.certRevoked === "0" &&
    cert.certPresented === "1" &&
    cert.certFingerprintSHA256?.toLowerCase() === pin.toLowerCase()
  );
}
const reasons = [
  "Custos pendentes",
  "Conflito de evidências",
  "Risco regulatório",
  "Sem fornecedor comprovado",
  "Documentação revisada",
];
export async function review(r: Request, e: Env, role: string, b: Row) {
  const { stmt, limit, log } = repo(e);
  const now = Date.now(),
    day = new Date(now).toISOString().slice(0, 10);
  const authorized = owner(r, e, role);
  if (r.method === "GET") {
    const history = (
      await stmt(
        "SELECT product,revision,sequence,reviewer,decision,reason,at,snapshot FROM product_decisions ORDER BY rowid DESC LIMIT 60",
      ).all<Row>()
    ).results;
    const seq = (
      await stmt(
        "SELECT product,max(sequence) n FROM product_decisions WHERE revision=? GROUP BY product",
        revision,
      ).all<Row>()
    ).results;
    return reply({
      authorized,
      reasons,
      history,
      seq: Object.fromEntries(seq.map((x) => [x.product, x.n])),
      day,
      revision,
    });
  }
  if (
    r.method !== "POST" ||
    role !== "Admin" ||
    (b.op === "decide" && !authorized)
  )
    return deny("Identidade não autorizada", 403);
  if (
    !["analyze", "decide"].includes(b.op) ||
    typeof b.request !== "string" ||
    !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(b.request) ||
    !products.some((p) => p.id === b.product) ||
    b.revision !== revision
  )
    return deny("Revise produto e versão", 400);
  if (!(await limit("review/" + day, 100))) return deny("Limite diário", 429);
  const d = dossier(b.product, day);
  if (b.op === "analyze") return runLocal(e, d, b.request, now);
  if (
    !Number.isSafeInteger(b.expected) ||
    b.expected < 0 ||
    !reasons.includes(b.reason) ||
    !["Pedir evidências", "Rejeitar", "Aprovar"].includes(b.decision)
  )
    return deny("Decisão inválida", 400);
  // No client-supplied facts, costs, role, identity, score or simulation enter this decision.
  if (b.decision === "Aprovar" && !d.eligible)
    return deny("Aprovação bloqueada por evidência insuficiente");
  const { request, decision, reason, expected, product } = b;
  const reviewer = "Titular 01";
  const [write] = await e.DB.batch([
    stmt(
      `INSERT OR IGNORE INTO product_decisions(request,product,revision,sequence,reviewer,decision,reason,at,snapshot)
 SELECT ?,?,?,?,?,?,?,?,? WHERE ${live}
 AND (SELECT coalesce(max(sequence),0) FROM product_decisions WHERE product=? AND revision=?)=?
 AND NOT EXISTS(SELECT 1 FROM product_decisions WHERE product=? AND revision=? AND decision IN ('Aprovar','Rejeitar'))`,
      request,
      product,
      revision,
      expected + 1,
      reviewer,
      decision,
      reason,
      now,
      JSON.stringify(d),
      product,
      revision,
      expected,
      product,
      revision,
    ),
    stmt(
      "INSERT INTO activity(actor,task,status,result) SELECT ?,?,?,? WHERE changes()=1",
      reviewer,
      "Revisão documental • " + product,
      decision,
      JSON.stringify({ summary: reason, revision, request }),
    ),
  ]);
  if (write.meta.changes) return reply({ recorded: true });
  const prev = await stmt(
    "SELECT 1 FROM product_decisions WHERE request=? AND product=? AND revision=? AND sequence=? AND decision=? AND reason=?",
    request,
    product,
    revision,
    expected + 1,
    decision,
    reason,
  ).first();
  if (prev) return reply({ replayed: true });
  await log(reviewer, "Revisão documental", "Bloqueada", {
    summary: "Pausa, versão encerrada ou conflito",
  }).run();
  return deny("Recarregue a revisão ou confira a pausa");
}
// Synchronous local pipeline. Publish the six completed tasks and their memories in one D1 transaction.
// No generic tick here: it could dispatch another job or a paid provider.
async function runLocal(e: Env, d: Dossier, id: string, now: number) {
  const { stmt } = repo(e),
    run = "review-" + id,
    goal = d.product.id + " • " + revision;
  const plan = briefs(d).map((value, i) => ({
    id: run + "-" + i,
    actor: value.actor,
    sender: i ? "NEXUS" : "Admin",
    result: JSON.stringify(value),
    parents: JSON.stringify(Array.from({ length: i }, (_, j) => run + "-" + j)),
    memory: goal + " • " + value.answer,
  }));
  const [write] = await e.DB.batch([
    stmt(
      `INSERT INTO tasks(id,run,actor,sender,goal,kind,mode,priority,parents,created,due,deadline,state,attempts,result,updated,market)
 SELECT json_extract(value,'$.id'),?,json_extract(value,'$.actor'),json_extract(value,'$.sender'),?,'Revisão comercial','Local',1,json_extract(value,'$.parents'),?,?,?,'Concluída',1,json_extract(value,'$.result'),?,'Brasil'
 FROM json_each(?) WHERE ${live} AND NOT EXISTS (SELECT 1 FROM tasks WHERE run=?)
 AND (SELECT count(*) FROM operators WHERE enabled=1 AND name IN ('ATLAS','MERCURY','TITAN','APOLLO','SENTINEL','NEXUS'))=6`,
      run,
      goal,
      now,
      now,
      now + 86400000,
      now,
      JSON.stringify(plan),
      run,
    ),
    stmt(
      `INSERT INTO memory(actor,body,source,confidence,created,expires)
 SELECT json_extract(value,'$.actor'),json_extract(value,'$.memory'),json_extract(value,'$.id'),'Documental • revisar',?,? FROM json_each(?) WHERE changes()=6`,
      now,
      now + 30 * 86400000,
      JSON.stringify(plan),
    ),
    stmt(
      "INSERT INTO activity(actor,task,status,result) SELECT 'NEXUS',?,'Concluído',? WHERE changes()=6",
      goal,
      JSON.stringify({
        summary: "Seis análises locais • sem efeitos comerciais",
        run,
      }),
    ),
  ]);
  if (write.meta.changes === 6) return reply({ run });
  if (
    await stmt(
      "SELECT 1 FROM tasks WHERE run=? AND goal=? GROUP BY run HAVING count(*)=6",
      run,
      goal,
    ).first()
  )
    return reply({ run, replayed: true });
  return deny("Pausa, agente desativado ou identificador em conflito");
}

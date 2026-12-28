import { repo } from "../db.ts";
import { owner } from "../reviews.ts";
import {
  revision,
  letters,
  topics,
  decisions,
  reasons,
  comments,
} from "./model.ts";
import type { Row } from "../core.ts";
const response = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const deny = (error: string, status: number) => response({ error }, status);
export async function designReview(
  r: Request,
  e: { DB: D1Database; REVIEW_OWNER_SHA256?: string },
  role: string,
  b: Row,
) {
  const { stmt } = repo(e),
    authorized = owner(r, e, role);
  const concept = new URL(r.url).searchParams.get("concept");
  if (!letters.some((c) => c === concept))
    return deny("Conceito inválido", 400);
  if (r.method === "GET") {
    const history = (
      await stmt(
        "SELECT revision,topic,seq,reviewer,decision,reason,comment,at FROM design_reviews WHERE concept=? AND (rowid IN (SELECT rowid FROM design_reviews WHERE concept=? ORDER BY rowid DESC LIMIT 100) OR rowid IN (SELECT max(rowid) FROM design_reviews WHERE concept=? AND revision=? GROUP BY topic)) ORDER BY rowid DESC",
        concept,
        concept,
        concept,
        revision,
      ).all()
    ).results;
    return response({ revision, authorized, history });
  }
  if (r.method !== "POST" || !authorized)
    return deny("Apenas o titular identificado pode revisar", 403);
  const { request, topic, expected, decision, reason, comment } = b;
  if (
    Object.keys(b).some(
      (k) =>
        ![
          "request",
          "revision",
          "topic",
          "expected",
          "decision",
          "reason",
          "comment",
        ].includes(k),
    ) ||
    typeof request !== "string" ||
    !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(request) ||
    b.revision !== revision ||
    !topics.includes(topic) ||
    !Number.isSafeInteger(expected) ||
    expected < 0 ||
    !decisions.includes(decision) ||
    !reasons.includes(reason) ||
    !comments.includes(comment)
  )
    return deny("Revise versão, motivo e comentário", 400);
  const key = [concept, revision, topic],
    reviewer = "Titular 01";
  const [added] = await e.DB.batch([
    stmt(
      `INSERT OR IGNORE INTO design_reviews(request,concept,revision,topic,seq,reviewer,decision,reason,comment,at)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')
 AND (SELECT coalesce(max(seq),0) FROM design_reviews WHERE concept=? AND revision=? AND topic=?)=?
 AND NOT EXISTS(SELECT 1 FROM design_reviews WHERE concept=? AND revision=? AND topic=? AND decision IN ('Aprovar design','Rejeitar design'))`,
      request,
      ...key,
      expected + 1,
      reviewer,
      decision,
      reason,
      comment,
      Date.now(),
      ...key,
      expected,
      ...key,
    ),
    stmt(
      "INSERT INTO activity(actor,task,status,result) SELECT ?,?,?,? WHERE changes()=1",
      reviewer,
      "Design • " + concept + " • " + topic,
      decision,
      JSON.stringify({ summary: reason + " • " + comment, revision, request }),
    ),
  ]);
  if (added.meta.changes) return response({ recorded: true });
  const repeat = await stmt(
    "SELECT 1 FROM design_reviews WHERE request=? AND concept=? AND revision=? AND topic=? AND seq=? AND decision=? AND reason=? AND comment=?",
    request,
    ...key,
    expected + 1,
    decision,
    reason,
    comment,
  ).first();
  return repeat
    ? response({ replayed: true })
    : deny(
        "Pausa ativa, versão encerrada ou conflito. Atualize o histórico.",
        409,
      );
}

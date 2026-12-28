import { repo } from "../db.ts";
import { owner } from "../reviews.ts";
import type { Row } from "../core.ts";
import { version, calendar, decisions, reasons, notes } from "./plan.ts";
import { briefs } from "./jobs.ts";
import { audit } from "./audit.ts";
const live =
  "(SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')";
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const deny = (status = 409) =>
  reply(
    {
      error:
        "Operação bloqueada. Confira versão, autorização, pausa ou conflito.",
    },
    status,
  );
export async function marketing(
  r: Request,
  e: { DB: D1Database; REVIEW_OWNER_SHA256?: string },
  role: string,
  b: Row,
) {
  const { stmt } = repo(e),
    authorized = owner(r, e, role),
    admin = role === "Admin";
  const campaignId = new URL(r.url).searchParams.get("campaign");
  const x = calendar.find((x) => x.id === campaignId);
  if (!x) return deny(400);
  const run = "marketing-" + version + "-" + x.id,
    now = Date.now(),
    plan = briefs(x);
  const done = async () =>
    !!(await stmt(
      "SELECT 1 FROM tasks WHERE run=? AND state='Concluída' AND mode='Local' GROUP BY run HAVING count(*)=?",
      run,
      plan.length,
    ).first());
  if (r.method === "GET") {
    const history = (
      await stmt(
        "SELECT revision,seq,reviewer,at,decision,reason,comment FROM marketing_reviews WHERE campaign=? ORDER BY rowid DESC LIMIT 100",
        x.id,
      ).all()
    ).results;
    const states = (
      await stmt(
        "SELECT campaign,decision FROM marketing_reviews WHERE rowid IN (SELECT max(rowid) FROM marketing_reviews WHERE revision=? GROUP BY campaign)",
        version,
      ).all<Row>()
    ).results;
    return reply({
      revision: version,
      admin,
      authorized,
      history,
      analyzed: await done(),
      states: Object.fromEntries(states.map((v) => [v.campaign, v.decision])),
      canPublish: false,
    });
  }
  if (r.method !== "POST" || !admin || (b.op === "decide" && !authorized))
    return deny(403);
  const fields =
    b.op === "analyze"
      ? ["op", "revision"]
      : [
          "op",
          "revision",
          "request",
          "decision",
          "reason",
          "comment",
          "expected",
        ];
  if (
    b.revision !== version ||
    Object.keys(b).some((k) => !fields.includes(k)) ||
    !["analyze", "decide"].includes(b.op)
  )
    return deny(400);
  if (b.op === "analyze") {
    // Bound to one server-owned plan per campaign and version. Never tick the provider queue.
    const goal = x.id + " • " + version;
    const jobs = plan.map((p, i) => ({
      id: run + "-" + i,
      actor: p.actor,
      sender: i ? "NEXUS" : "Admin",
      parents: JSON.stringify(plan.slice(0, i).map((_, n) => run + "-" + n)),
      result: JSON.stringify(p),
      memory: goal + " • " + p.answer,
    }));
    const source = JSON.stringify(jobs);
    const [added] = await e.DB.batch([
      stmt(
        `INSERT INTO tasks(id,run,actor,sender,goal,kind,mode,priority,parents,created,due,deadline,state,attempts,result,updated,market)
 SELECT json_extract(value,'$.id'),?,json_extract(value,'$.actor'),json_extract(value,'$.sender'),?,'Marketing • rascunho','Local',1,json_extract(value,'$.parents'),?,?,?,'Concluída',1,json_extract(value,'$.result'),?,'Brasil'
 FROM json_each(?) WHERE ${live} AND NOT EXISTS(SELECT 1 FROM tasks WHERE run=?)
 AND (SELECT count(*) FROM operators WHERE enabled=1 AND name IN (SELECT json_extract(value,'$.actor') FROM json_each(?)))=?`,
        run,
        goal,
        now,
        now,
        now + 86400000,
        now,
        source,
        run,
        source,
        jobs.length,
      ),
      stmt(
        `INSERT INTO memory(actor,body,source,confidence,created,expires)
 SELECT json_extract(value,'$.actor'),json_extract(value,'$.memory'),json_extract(value,'$.id'),'Simulação • sem validação',?,? FROM json_each(?) WHERE changes()=?`,
        now,
        now + 30 * 86400000,
        source,
        jobs.length,
      ),
      stmt(
        "INSERT INTO activity(actor,task,status,result) SELECT 'NEXUS',?,'Concluído',? WHERE changes()=?",
        goal,
        JSON.stringify({ summary: "Marketing local • sem publicação", run }),
        jobs.length,
      ),
    ]);
    return added.meta.changes > 0
      ? reply({ run })
      : (await done())
        ? reply({ run, replayed: true })
        : deny();
  }
  const { request, decision, comment, reason, expected } = b;
  if (
    typeof request !== "string" ||
    !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(request) ||
    !decisions.includes(decision) ||
    !reasons.includes(reason) ||
    !notes.includes(comment) ||
    !Number.isSafeInteger(expected) ||
    expected < 0
  )
    return deny(400);
  const check = audit(x);
  if (decision === decisions[2] && !check.draftEligible) return deny();
  const reviewer = "Titular 01";
  const [added] = await e.DB.batch([
    stmt(
      `INSERT OR IGNORE INTO marketing_reviews(request,campaign,revision,seq,reviewer,at,decision,reason,comment,snapshot)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${live}
 AND (SELECT count(*) FROM tasks WHERE run=? AND mode='Local' AND state='Concluída')=?
 AND (SELECT coalesce(max(seq),0) FROM marketing_reviews WHERE campaign=? AND revision=?)=?
 AND NOT EXISTS (SELECT 1 FROM marketing_reviews WHERE campaign=? AND revision=? AND decision IN ('Aprovar rascunho','Rejeitar rascunho'))`,
      request,
      x.id,
      version,
      expected + 1,
      reviewer,
      now,
      decision,
      reason,
      comment,
      JSON.stringify({ campaign: x, inspection: check, run }),
      run,
      plan.length,
      x.id,
      version,
      expected,
      x.id,
      version,
    ),
    stmt(
      "INSERT INTO activity(actor,task,status,result) SELECT ?,?,?,? WHERE changes()=1",
      reviewer,
      "Marketing • " + x.id,
      decision,
      JSON.stringify({ summary: reason + " • " + comment, request, version }),
    ),
  ]);
  if (added.meta.changes) return reply({ recorded: true, canPublish: false });
  return (await stmt(
    "SELECT 1 FROM marketing_reviews WHERE request=? AND campaign=? AND revision=? AND seq=? AND decision=? AND reason=? AND comment=?",
    request,
    x.id,
    version,
    expected + 1,
    decision,
    reason,
    comment,
  ).first())
    ? reply({ replayed: true, canPublish: false })
    : deny();
}

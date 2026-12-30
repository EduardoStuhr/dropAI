import { repo } from "../db.ts";
import { clock, people } from "../team.ts";
import type { Runtime } from "../agents/runtime.ts";
import type { Row } from "../core.ts";
import { check } from "../sources/readers.ts";

// A register of existing receipts, never an execution. Historical outcomes
// are distinct from today's ledger. A task can have two charged rounds.
export async function activityReport(e: Runtime, now: number) {
  const day = clock(now).slice(0, 10);
  const { stmt } = repo(e);
  const query = await stmt(
    `
    WITH scoped AS (
      SELECT t.actor,t.state,t.mode,t.lease,t.deadline,
        CASE WHEN json_valid(t.result) THEN json_extract(t.result,'$.skill.channel')='offline'
          OR json_extract(t.result,'$.origin')='Fixture interceptada' ELSE 0 END AS simulated,
        CASE WHEN json_valid(t.result) THEN
          json_extract(t.result,'$.origin')='Externo • QA'
          AND json_extract(t.result,'$.skill.channel')='qa'
          AND json_extract(t.result,'$.skill.actor')=t.actor
          AND json_extract(t.result,'$.model')=a.model
          AND json_extract(t.result,'$.run')=t.run AND t.approval=1
          AND a.charge>0 AND a.inputs>0 AND a.outputs>0 AND (
            (t.mode='Assistida' AND a.status='Ferramenta solicitada'
              AND b.charge>0 AND b.inputs>0 AND b.outputs>0
              AND b.model=a.model AND b.status='Resposta validada')
            OR (t.mode IN ('Pesquisa','Proposta') AND
              (a.status='Resposta validada' OR a.status LIKE 'Resposta validada · itens %'))
          ) ELSE 0 END AS verified
      FROM tasks t LEFT JOIN ledger a ON a.task=t.id AND a.actor=t.actor AND a.run=t.run
      LEFT JOIN ledger b ON b.task=t.id||':2' AND b.actor=t.actor AND b.run=t.run
      WHERE t.input_policy='live-v1'
    ), work AS (
      SELECT actor,
        count(*) FILTER(WHERE state='Concluída' AND verified=1) AS external,
        count(*) FILTER(WHERE state='Concluída' AND mode='Local' AND simulated IS NOT 1) AS local,
        count(*) FILTER(WHERE state='Concluída' AND simulated=1) AS offline,
        count(*) FILTER(WHERE state='Concluída' AND mode IS NOT 'Local' AND verified IS NOT 1 AND simulated IS NOT 1) AS unclassified,
        count(*) FILTER(WHERE state='Falhou') AS failed,
        count(*) FILTER(WHERE state='Aguardando aprovação') AS waiting,
        count(*) FILTER(WHERE state='Em execução') AS running,
        count(*) FILTER(WHERE state IN ('Pendente','Aguardando integração','Aguardando aprovação','Na fila','Pausada','Em execução')
          AND (deadline<=? OR (state='Em execução' AND lease<=?))) AS overdue
      FROM scoped GROUP BY actor
    ), costs AS (
      SELECT actor,count(*) AS entries,coalesce(sum(charge),0) AS estimate,
        count(*) FILTER(WHERE charge IS NULL) AS pending,
        coalesce(sum(reserved) FILTER(WHERE charge IS NULL),0) AS held,
        count(*) FILTER(WHERE typeof(reserved)!='integer' OR reserved<0 OR
          (charge IS NOT NULL AND (typeof(charge)!='integer' OR charge<0))) AS invalid
        FROM ledger WHERE day=? GROUP BY actor
    )
    SELECT o.name,o.enabled,o.cap,w.external,w.local,w.offline,w.unclassified,w.failed,w.waiting,w.running,w.overdue,
      c.entries,c.estimate,c.pending,c.held,c.invalid
    FROM operators o LEFT JOIN work w ON w.actor=o.name LEFT JOIN costs c ON c.actor=o.name
  `,
    now,
    now,
    day,
  ).all<Row>();
  return {
    day,
    profiles: people.map((actor) => {
      const r = query.results.find((x) => x.name === actor);
      check(r && Number.isSafeInteger(r.cap) && r.cap >= 0 && !r.invalid);
      const counts: Record<string, number> = {};
      for (const key of [
        "external",
        "local",
        "offline",
        "unclassified",
        "failed",
        "waiting",
        "running",
        "overdue",
        "entries",
        "estimate",
        "pending",
        "held",
      ]) {
        check(Number.isSafeInteger(r[key] ?? 0) && (r[key] ?? 0) >= 0);
        counts[key] = r[key] ?? 0;
      }
      const alerts = [];
      if (counts.pending)
        alerts.push("Reserva sem desfecho. Conciliar antes de repetir.");
      if (counts.overdue)
        alerts.push(
          "Prazo ou trava vencida. Conferir recuperação e duplicidade.",
        );
      if (counts.waiting) alerts.push("Há decisão pendente do titular.");
      if (counts.failed)
        alerts.push(
          "Há falhas no histórico. Conferir a última decisão antes de agir.",
        );
      if (counts.estimate + counts.held >= r.cap)
        alerts.push("Limite padrão do perfil atingido ou zerado.");
      return { actor, enabled: r.enabled === 1, cap: r.cap, ...counts, alerts };
    }),
  };
}

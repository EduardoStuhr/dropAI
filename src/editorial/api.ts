import { privateLaunch } from "./launch.ts";
import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { live, type Store } from "../sources/registry.ts";
import { check, exact, uuid } from "../sources/readers.ts";
import { settings } from "../atelier/options.ts";
import { deadline, validPlan, fields } from "./plan.ts";
type Env = Store & { AGENT_ENV?: string; QA_ACCESS_AUTH_ENABLED?: string };
const reply = (v: Row, status = 200) =>
  Response.json(v, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const activeStyle =
  "(SELECT CASE WHEN brief=1 THEN version END FROM atelier_drafts ORDER BY version DESC LIMIT 1)";
export async function consentedStyle(e: Store) {
  const s = await repo(e)
    .stmt(
      "SELECT version,direction,palette,face,brief FROM atelier_drafts ORDER BY version DESC LIMIT 1",
    )
    .first<Row>();
  return s?.brief === 1 &&
    Number.isSafeInteger(s.version) &&
    Object.entries(settings).every(
      ([k, v]) => typeof s[k] === "string" && Object.hasOwn(v, s[k]),
    )
    ? {
        version: s.version,
        direction: s.direction,
        palette: s.palette,
        face: s.face,
      }
    : null;
}
const view = `SELECT v.*,v.rowid AS serial,d.decision,d.seq,d.rights,d.privacy,d.share,d.at AS decided
 FROM editorial_versions v LEFT JOIN editorial_decisions d ON d.revision=v.id AND d.seq=(SELECT max(seq) FROM editorial_decisions WHERE revision=v.id)`;
const keys = Object.keys(fields);
const safe = (r: Row) =>
  validPlan(r) &&
  uuid.test(r.plan) &&
  uuid.test(r.id) &&
  deadline(r.day) > 0 &&
  Number.isSafeInteger(r.at) &&
  r.at <= Date.now() &&
  r.reviewer === "owner-access";
function status(r: Row, s: Row | null) {
  if (r.decision === "revoke") return "Revogado";
  if (r.decision === "reject") return "Reprovado";
  if (deadline(r.day) <= Date.now()) return "Prazo encerrado";
  if (r.style !== null && r.style !== s?.version) return "Estilo desvinculado";
  if (
    r.decision === "approve" &&
    r.seq === 1 &&
    r.rights === 1 &&
    r.privacy === 1 &&
    r.decided >= r.at &&
    r.decided <= Date.now()
  )
    return "Estrutura revisada";
  return "Em revisão";
}
// Only the most recently saved version across the agenda can supply a brief.
// A revocation or edit never selects another entry by default.
export async function creativeContext(e: Store, actor: string) {
  if (!["PIXEL", "ORION", "VISION"].includes(actor)) return null;
  const style = await consentedStyle(e);
  if (!style) return null;
  const row = await repo(e)
    .stmt(view + " ORDER BY v.rowid DESC LIMIT 1")
    .first<Row>();
  const base = { kind: "Rascunho visual sem valor comercial", ...style };
  if (!row) return actor === "VISION" ? null : base;
  if (
    !safe(row) ||
    row.style !== style.version ||
    row.share !== 1 ||
    status(row, style) !== "Estrutura revisada"
  )
    return null;
  const { format, focus, framing, finish, experiment } = row;
  return {
    ...base,
    proposal: {
      format,
      focus,
      framing,
      finish,
      experiment,
      revision: row.serial,
    },
  };
}
export async function editorial(e: Env, b: Row | null, owner: boolean) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Área privada do titular no QA." }, 403);
  const { stmt, limit } = repo(e);
  try {
    const style = await consentedStyle(e);
    if (!b) {
      const rows = (
        await stmt(
          view +
            " WHERE v.id=(SELECT id FROM editorial_versions WHERE plan=v.plan ORDER BY version DESC LIMIT 1) ORDER BY v.rowid DESC LIMIT 100",
        ).all<Row>()
      ).results;
      const list = rows.filter(safe).map((r) => ({
        ...r,
        status: status(r, style),
        expires: deadline(r.day),
        active:
          r === rows[0] &&
          r.style !== null &&
          r.share === 1 &&
          status(r, style) === "Estrutura revisada",
      }));
      return reply({
        style,
        list,
        launch: await privateLaunch(e.DB, list[0]),
        proof: {
          audience: null,
          claim: null,
          promotion: null,
          price: null,
          benchmark: null,
          results: null,
        },
      });
    }
    if (!(await limit("editorial/" + Math.floor(Date.now() / 60000), 20)))
      return reply({ error: "Limite de revisões por minuto atingido." }, 429);
    check(
      typeof b.id === "string" &&
        uuid.test(b.id) &&
        typeof b.plan === "string" &&
        uuid.test(b.plan) &&
        Number.isSafeInteger(b.version) &&
        b.version >= 0,
    );
    const now = Date.now();
    if (b.op === "save") {
      exact(b, ["op", "id", "plan", "version", "style", "day", ...keys]);
      check(
        validPlan(b) &&
          b.version < 40 &&
          (b.version === 0 ? b.plan === b.id : b.plan !== b.id) &&
          (b.style === null || (Number.isSafeInteger(b.style) && b.style > 0)),
      );
      const prior = await stmt(
        "SELECT * FROM editorial_versions WHERE id=?",
        b.id,
      ).first<Row>();
      if (prior) {
        check(
          prior.version === b.version + 1 &&
            ["day", "style", "plan", ...keys].every((k) => prior[k] === b[k]),
        );
        return reply({ replayed: true });
      }
      const end = deadline(b.day);
      check(
        end > now &&
          end <= now + 366 * 86400000 &&
          (b.style === null || b.style === style?.version),
      );
      const write = await stmt(
        `INSERT OR IGNORE INTO editorial_versions(id,plan,version,style,day,format,focus,framing,finish,experiment,reviewer,at)
  SELECT ?,?,?,?,?,?,?,?,?,?,'owner-access',? WHERE ${live} AND (? IS NULL OR ?=${activeStyle})
  AND NOT EXISTS(SELECT 1 FROM editorial_decisions WHERE id=?)
  AND coalesce((SELECT max(version) FROM editorial_versions WHERE plan=?),0)=?
  AND (SELECT count(*) FROM editorial_versions WHERE at>?)<100`,
        b.id,
        b.plan,
        b.version + 1,
        b.style,
        b.day,
        b.format,
        b.focus,
        b.framing,
        b.finish,
        b.experiment,
        now,
        b.style,
        b.style,
        b.id,
        b.plan,
        b.version,
        now - 86400000,
      ).run();
      check(write.meta.changes === 1);
    } else {
      exact(b, [
        "op",
        "id",
        "plan",
        "version",
        "decision",
        "rights",
        "privacy",
        "share",
      ]);
      check(
        b.op === "decide" &&
          ["approve", "reject", "revoke"].includes(b.decision) &&
          [b.rights, b.privacy, b.share].every((x) => typeof x === "boolean"),
      );
      const approve = b.decision === "approve",
        withdraw = b.decision === "revoke";
      check(
        approve ? b.rights && b.privacy : !b.rights && !b.privacy && !b.share,
      );
      const prior = await stmt(
        "SELECT v.plan,v.version,d.* FROM editorial_decisions d JOIN editorial_versions v ON d.revision=v.id WHERE d.id=?",
        b.id,
      ).first<Row>();
      if (prior) {
        check(
          prior.plan === b.plan &&
            prior.version === b.version &&
            prior.decision === b.decision &&
            prior.share === Number(b.share),
        );
        return reply({ replayed: true });
      }
      const r = await stmt(
        view + " WHERE v.plan=? ORDER BY v.version DESC LIMIT 1",
        b.plan,
      ).first<Row>();
      check(r && safe(r) && r.version === b.version);
      check(
        withdraw
          ? r.decision === "approve"
          : !r.decision && status(r, style) === "Em revisão",
      );
      check(!b.share || (r.style !== null && style?.version === r.style));
      const write = await stmt(
        `INSERT OR IGNORE INTO editorial_decisions(id,revision,seq,decision,rights,privacy,share,reviewer,at)
  SELECT ?,?,?,?,?,?,?,'owner-access',? WHERE (?=1 OR (${live} AND (? IS NULL OR ?=${activeStyle}) AND ?>?))
  AND NOT EXISTS(SELECT 1 FROM editorial_versions WHERE id=?)
  AND (SELECT max(version) FROM editorial_versions WHERE plan=?)=?`,
        b.id,
        r.id,
        withdraw ? 2 : 1,
        b.decision,
        +b.rights,
        +b.privacy,
        +b.share,
        now,
        +withdraw,
        r.style,
        r.style,
        deadline(r.day),
        now,
        b.id,
        b.plan,
        b.version,
      ).run();
      check(write.meta.changes === 1);
    }
    return reply({ ok: true });
  } catch {
    return reply(
      {
        error:
          "Ação recusada. Atualize a agenda e confira a versão, a pausa, a data e os consentimentos.",
      },
      409,
    );
  }
}

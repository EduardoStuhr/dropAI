import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { records, live, type Store } from "../sources/registry.ts";
import { exact, check, uuid } from "../sources/readers.ts";
import { assess } from "./matrix.ts";
type Env = Store & { AGENT_ENV?: string; QA_ACCESS_AUTH_ENABLED?: string };
const reply = (body: Row, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const reasons: Record<string, string[]> = {
  review: ["gaps"],
  reject: ["risk", "cost", "identity", "market"],
  revoke: ["withdraw"],
};
const stamp = `(SELECT json_array((SELECT max(rowid) FROM source_facts),(SELECT max(rowid) FROM source_reviews),(SELECT max(rowid) FROM supplier_reads),(SELECT max(rowid) FROM candidate_checks)))`;
async function fingerprint(deps: unknown) {
  const d = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(["06B-v1", deps])),
  );
  return Array.from(new Uint8Array(d), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function matrices(e: Store, rows: Row[], now = Date.now()) {
  const { stmt } = repo(e);
  const candidates = rows.filter((x) => x.kind === "candidate");
  const latest = candidates.filter(
    (r, i) => candidates.findIndex((o) => o.topic === r.topic) === i,
  );
  return Promise.all(
    latest.map(async (c) => {
      const { dependencies, ...m } = assess(rows, c, now);
      // A reviewed edge can disappear and restore the same set of values. Never revive
      // an old decision after an intervening revision, even when the values match.
      const revision = await stmt(
        `SELECT coalesce(max(r.rowid),0) AS revision FROM source_reviews r JOIN source_facts f ON f.id=r.fact WHERE f.topic IN (?, 'BR')`,
        c.topic,
      ).first<number>("revision");
      const snapshot = await fingerprint([revision, dependencies]);
      const history = (
        await stmt(
          "SELECT action,reason,version,reviewer,at,snapshot,valid_until FROM candidate_checks WHERE candidate=? ORDER BY version DESC LIMIT 10",
          c.id,
        ).all<Row>()
      ).results;
      const last = history[0];
      const current =
        !!last &&
        last.action !== "revoke" &&
        m.valid &&
        last.snapshot === snapshot &&
        last.valid_until > now;
      const rejected = last?.action === "reject";
      return {
        ...m,
        id: c.id,
        topic: c.topic,
        status: c.status,
        observed: c.observed,
        dependencies,
        snapshot,
        version: last?.version ?? 0,
        history,
        current,
        rejected,
        decision: !last
          ? "Sem decisão"
          : last.action === "revoke"
            ? "Revogada"
            : rejected
              ? "Reprovada"
              : current
                ? "Lacunas revisadas"
                : "Revisão sem vigência",
        eligible:
          m.eligible && current && last.action === "review" && !rejected,
      };
    }),
  );
}
export async function validationAPI(e: Env, b: Row | null, owner: boolean) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Área privada do titular em QA." }, 403);
  const { stmt, limit } = repo(e);
  try {
    if (b) {
      if (!(await limit("checks/" + Math.floor(Date.now() / 60000), 20)))
        return reply({ error: "Limite de revisões atingido." }, 429);
      exact(b, ["id", "candidate", "snapshot", "version", "action", "reason"]);
      check(
        typeof b.id === "string" &&
          uuid.test(b.id) &&
          typeof b.candidate === "string" &&
          uuid.test(b.candidate) &&
          typeof b.snapshot === "string" &&
          /^[0-9a-f]{64}$/.test(b.snapshot) &&
          Number.isSafeInteger(b.version) &&
          b.version >= 0 &&
          typeof b.action === "string" &&
          Object.hasOwn(reasons, b.action) &&
          reasons[b.action].includes(b.reason),
      );
      const prior = await stmt(
        "SELECT * FROM candidate_checks WHERE id=?",
        b.id,
      ).first<Row>();
      if (prior) {
        check(
          prior.candidate === b.candidate &&
            prior.snapshot === b.snapshot &&
            prior.version === b.version + 1 &&
            prior.action === b.action &&
            prior.reason === b.reason,
        );
        return reply({ replayed: true });
      }
    }
    const before = await stmt("SELECT " + stamp + " AS mark").first<string>(
      "mark",
    );
    const list = await matrices(e, await records(e));
    if (!b) {
      check(
        before ===
          (await stmt("SELECT " + stamp + " AS mark").first<string>("mark")),
      );
      return reply({
        list,
        market: { mercadoLivre: "Bloqueado", googleTrends: "Bloqueado" },
      });
    }
    const c = list.find((x) => x.id === b.candidate);
    check(c && c.snapshot === b.snapshot && c.version === b.version);
    const last = c.history[0],
      revoke = b.action === "revoke";
    check(
      revoke
        ? last && last.action !== "revoke"
        : c.valid && !c.rejected && !(c.current && b.action === "review"),
    );
    const at = Date.now();
    const result = await stmt(
      `INSERT OR IGNORE INTO candidate_checks(id,candidate,version,snapshot,dependencies,action,reason,reviewer,at,valid_until)
    SELECT ?,?,?,?,?,?,?,'owner-access',?,? WHERE ${stamp}=? AND (?=1 OR (${live} AND ?>?))
    AND (SELECT count(*) FROM candidate_checks WHERE candidate=?)=?`,
      b.id,
      c.id,
      c.version + 1,
      c.snapshot,
      JSON.stringify(c.dependencies),
      b.action,
      b.reason,
      at,
      c.until,
      before,
      revoke ? 1 : 0,
      c.until,
      at,
      c.id,
      c.version,
    ).run();
    check(result.meta.changes === 1);
    return reply({ ok: true });
  } catch {
    return reply(
      {
        error:
          "Revisão indisponível. Confira a pausa, as fontes e a versão antes de atualizar.",
      },
      409,
    );
  }
}

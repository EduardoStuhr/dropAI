import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { type Store, live, records } from "../sources/registry.ts";
import { check, exact, uuid } from "../sources/readers.ts";
import { matrices } from "../validation/api.ts";
import { settings } from "./options.ts";

const respond = (v: Row, status = 200) =>
  Response.json(v, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
type Env = Store & { AGENT_ENV?: string; QA_ACCESS_AUTH_ENABLED?: string };
const valid = (b: Row) =>
  Object.entries(settings).every(
    ([key, values]) =>
      typeof b[key] === "string" && Object.hasOwn(values, b[key]),
  );
export async function atelier(e: Env, b: Row | null, owner: boolean) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return respond({ error: "Estúdio privado do titular no QA." }, 403);
  const { stmt, limit } = repo(e);
  try {
    if (!b) {
      const versions = (
        await stmt(
          "SELECT direction,face,palette,version,at,brief FROM atelier_drafts ORDER BY version DESC LIMIT 10",
        ).all<Row>()
      ).results;
      check(versions.every(valid));
      // No client-selected SKU or saved product binding. Only a fresh read-only projection.
      const available = (await matrices(e, await records(e)))
        .filter(
          (c) =>
            c.eligible &&
            c.valid &&
            c.current &&
            !c.rejected &&
            c.until > Date.now(),
        )
        .map((c) => ({ topic: c.topic, until: c.until, version: c.version }));
      return respond({ versions, available });
    }
    if (!(await limit("atelier/" + Math.floor(Date.now() / 60000), 12)))
      return respond({ error: "Limite de versões por minuto atingido." }, 429);
    const shared = Object.hasOwn(b, "brief");
    exact(b, [
      "id",
      "version",
      "direction",
      "face",
      "palette",
      ...(shared ? ["brief"] : []),
    ]);
    check(!shared || typeof b.brief === "boolean");
    const brief = b.brief === true ? 1 : 0;
    check(
      valid(b) &&
        typeof b.id === "string" &&
        uuid.test(b.id) &&
        Number.isSafeInteger(b.version) &&
        b.version >= 0,
    );
    const prior = await stmt(
      "SELECT * FROM atelier_drafts WHERE id=?",
      b.id,
    ).first<Row>();
    if (prior) {
      check(
        prior.version === b.version + 1 &&
          prior.brief === brief &&
          Object.keys(settings).every((k) => b[k] === prior[k]),
      );
      return respond({ replayed: true });
    }
    const r = await stmt(
      `INSERT OR IGNORE INTO atelier_drafts(id,version,direction,face,palette,brief,reviewer,at)
 SELECT ?,?,?,?,?,?,'owner-access',? WHERE ${live} AND coalesce((SELECT max(version) FROM atelier_drafts),0)=?`,
      b.id,
      b.version + 1,
      b.direction,
      b.face,
      b.palette,
      brief,
      Date.now(),
      b.version,
    ).run();
    check(r.meta.changes === 1);
    return respond({ ok: true });
  } catch {
    return respond(
      {
        error:
          "Não foi possível confirmar a versão. Confira o acesso, a pausa e o histórico.",
      },
      409,
    );
  }
}

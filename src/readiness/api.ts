import { ownerCJ, type CJBindings } from "../cj-auth.ts";
import type { Runtime } from "../agents/runtime.ts";
import type { IdentityBindings } from "../access.ts";
import { repo } from "../db.ts";
import type { Row } from "../core.ts";
import { detailResults } from "../cj-variant.ts";
import { exact, check, uuid, iso } from "../sources/readers.ts";
import { report } from "./report.ts";
const reply = (body: Row, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export async function readiness(
  e: Runtime & IdentityBindings & CJBindings,
  b: Row | null,
  owner: boolean,
  probe = false,
) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Área exclusiva do titular em QA." }, 403);
  if (probe !== !!b) return reply({ error: "Método indisponível." }, 405);
  try {
    const { limit } = repo(e);
    if (
      !(await limit(
        (probe ? "details/" : "audit/") + Math.floor(Date.now() / 60000),
        probe ? 3 : 30,
      ))
    )
      return reply({ error: "Limite de consultas." }, 429);
    if (!b)
      return reply(
        await report(
          e,
          e.CJ_DETAILS_ENABLED === "true" && ownerCJ(e).detailEnabled,
        ),
      );
    exact(b, ["id", "day", "confirmation"]);
    check(
      typeof b.id === "string" &&
        uuid.test(b.id) &&
        b.day === iso(Date.now()) &&
        b.confirmation === "C4_PRODUCT_QUERY_ONCE_10",
    );
    const result = await ownerCJ(e).probe(b.id, b.day);
    return reply({ diagnostic: detailResults[result], commercial: false });
  } catch {
    return reply(
      {
        error: probe
          ? "Sonda bloqueada ou interrompida. Confira a reserva e não repita."
          : "Auditoria indisponível. NO-GO mantido.",
      },
      probe ? 409 : 503,
    );
  }
}

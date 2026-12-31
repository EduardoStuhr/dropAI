import { guboRead, guboStatus } from "./gubo.ts";
import { flowStatus, guboFlow, type FlowBindings } from "./gubo-flow.ts";
import { exercise } from "./exercise.ts";
import { titanC7Board } from "./c7-order.ts";
import { logisticsBoard } from "./logistics.ts";
import { agentsBoard } from "../agents/governance.ts";
import { C7_MAP_SQL, c7LaunchMaps, mapFromRow } from "./c7-catalog.ts";
import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { live, type Store } from "../sources/registry.ts";
import { check, exact, uuid } from "../sources/readers.ts";
import { edition, procedures } from "./protocol.ts";
import {
  orderRead,
  ordersConfigured,
  type OrderBindings,
} from "./orders-read.ts";
type Env = Store & OrderBindings & FlowBindings;
const reply = (v: Row, status = 200) =>
  Response.json(v, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function operations(
  e: Env,
  b: Row | null,
  owner: boolean,
  send: typeof fetch = fetch,
) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Checklist exclusivo do titular no QA." }, 403);
  if (b?.op === "guboFlow") return guboFlow(e, b, owner, send);
  if (b?.op === "guboRead") return guboRead(e, b, owner, send);
  if (b?.op === "readOrders") return orderRead(e, b, owner, send);
  const { stmt, limit } = repo(e);
  try {
    if (!b) {
      const all = (
        await stmt(
          `SELECT stage,version,decision,at FROM (
           SELECT stage,version,decision,at,row_number() OVER (PARTITION BY stage ORDER BY version DESC) AS position
           FROM procedure_reviews WHERE edition=?
          ) WHERE position<=5 ORDER BY version DESC`,
          edition,
        ).all<Row>()
      ).results;
      let titanC7: ReturnType<typeof titanC7Board> = [];
      try {
        titanC7 = titanC7Board(
          (await stmt(C7_MAP_SQL).all<Row>()).results.map(mapFromRow),
        );
      } catch {
        titanC7 = [];
      }
      let logistics: ReturnType<typeof logisticsBoard> | null = null;
      try {
        logistics = logisticsBoard(
          (await stmt(C7_MAP_SQL).all<Row>()).results.map(mapFromRow),
        );
      } catch {
        logistics = logisticsBoard(c7LaunchMaps);
      }
      return reply({
        edition,
        orders: null,
        integrated: false,
        transaction: false,
        training: exercise(),
        gubo: guboStatus(e),
        flow: await flowStatus(e),
        orderRead: {
          configured: ordersConfigured(e),
          current: null,
          automatic: false,
        },
        titanC7,
        logistics,
        agents: agentsBoard(),
        steps: Object.entries(procedures).map(([stage, s]) => {
          const history = all.filter((r) => r.stage === stage).slice(0, 5);
          return {
            ...s,
            stage,
            history,
            version: history[0]?.version ?? 0,
            reviewed: history[0]?.decision === "review",
          };
        }),
      });
    }
    if (!(await limit("procedures/" + Math.floor(Date.now() / 60000), 20)))
      return reply({ error: "Limite de revisões por minuto atingido." }, 429);
    exact(b, ["id", "edition", "stage", "version", "decision"]);
    check(
      typeof b.id === "string" &&
        uuid.test(b.id) &&
        b.edition === edition &&
        typeof b.stage === "string" &&
        Object.hasOwn(procedures, b.stage) &&
        Number.isSafeInteger(b.version) &&
        b.version >= 0 &&
        b.decision === (b.version % 2 === 0 ? "review" : "revoke"),
    );
    const prior = await stmt(
      "SELECT * FROM procedure_reviews WHERE id=?",
      b.id,
    ).first<Row>();
    if (prior) {
      check(
        prior.edition === edition &&
          prior.stage === b.stage &&
          prior.version === b.version + 1 &&
          prior.decision === b.decision,
      );
      return reply({ replayed: true });
    }
    const write = await stmt(
      `INSERT OR IGNORE INTO procedure_reviews(id,edition,stage,version,decision,reviewer,at)
 SELECT ?,?,?,?,?,'owner-access',? WHERE (?='revoke' OR ${live})
 AND coalesce((SELECT max(version) FROM procedure_reviews WHERE edition=? AND stage=?),0)=?`,
      b.id,
      edition,
      b.stage,
      b.version + 1,
      b.decision,
      Date.now(),
      b.decision,
      edition,
      b.stage,
      b.version,
    ).run();
    check(write.meta.changes === 1);
    return reply({ ok: true });
  } catch {
    return reply(
      {
        error:
          "Somente revisão do procedimento. Confira a edição, a versão e a pausa.",
      },
      409,
    );
  }
}

import { c7PaymentApi, c7PaymentList, type C7PaymentEnv as PaymentEnv } from "./c7-payment-request.ts";
import {
  fulfillmentPolicy,
  fulfillmentCredentialsPresent,
  liveFulfillmentConfigured,
  readDedicatedFulfillment,
  receiveC7Tracking,
  simulateQaFulfillment,
} from "./shopify-fulfillment.ts";
import {
  readCancellationState,
  recordCancellationObservation,
  cancellationProcedure,
} from "./cancellation.ts";
import { deliverOutbox } from "../agents/activation.ts";
import { guboRead, guboStatus } from "./gubo.ts";
import { flowStatus, guboFlow, type FlowBindings } from "./gubo-flow.ts";
import { exercise } from "./exercise.ts";
import { TITAN_C7_ACTOR, titanC7Board } from "./c7-order.ts";
import { logisticsBoard } from "./logistics.ts";
import { agentsBoard } from "../agents/governance.ts";
import {
  activationBoard,
  decideApproval,
  prodOnly,
  runDailyCycle,
  type ActivationEnv,
} from "../agents/activation.ts";
import { productionOrdersSummary } from "./shopify-fulfillment.ts";
import { C7_MAP_SQL, mapFromRow } from "./c7-catalog.ts";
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
  if (owner && prodOnly(e as unknown as ActivationEnv))
    return productionOperations(e, b, send);
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return reply({ error: "Checklist exclusivo do titular no QA." }, 403);
  if (b?.op === "agentApproval") {
    if (Object.keys(b).some((k) => !["op", "id", "decision"].includes(k)))
      return reply({ error: "Decisão inválida." }, 400);
    const result = await decideApproval(e as unknown as ActivationEnv, b);
    return reply(result, result.ok ? 200 : 409);
  }
  if (b?.op === "agentCycle") {
    if (Object.keys(b).some((k) => k !== "op"))
      return reply({ error: "Pedido inválido." }, 400);
    const result = await runDailyCycle(
      e as unknown as ActivationEnv,
      "manual-titular",
    );
    return reply(result);
  }
  if (b?.op === "guboFlow") return guboFlow(e, b, owner, send);
  if (b?.op === "guboRead") return guboRead(e, b, owner, send);
  if (b?.op === "readOrders") return orderRead(e, b, owner, send);
  if (b?.op === "logisticsSimulateFulfillment") {
    if (
      Object.keys(b).some((k) => !["op", "trackingCode", "carrier"].includes(k))
    )
      return reply({ error: "Simulação inválida." }, 400);
    if (
      !(await repo(e).limit(
        "logistics-sim/" + Math.floor(Date.now() / 60000),
        20,
      ))
    )
      return reply({ error: "Limite de simulações por minuto atingido." }, 429);
    const result = await simulateQaFulfillment(e, {
      ...("trackingCode" in b ? { trackingCode: b.trackingCode } : {}),
      ...("carrier" in b ? { carrier: b.carrier } : {}),
    });
    return reply(result, result.ok ? 200 : 422);
  }
  if (b?.op === "logisticsReadShopify") {
    if (Object.keys(b).some((k) => !["op", "orderId"].includes(k)))
      return reply({ error: "Leitura inválida." }, 400);
    if (!(await repo(e).limit("logistics-read/" + Math.floor(Date.now() / 60000), 20)))
      return reply({ error: "Limite de leituras por minuto atingido." }, 429);
    const result = await readDedicatedFulfillment(
      e,
      "orderId" in b ? { orderId: b.orderId } : {},
      send,
    );
    return reply(result, result.ok ? 200 : 422);
  }
  if (b?.op === "agentOutboxFlush") {
    if (Object.keys(b).some((k) => k !== "op"))
      return reply({ error: "Pedido inválido." }, 400);
    const env = e as unknown as ActivationEnv;
    const delivery = await deliverOutbox(env, Date.now());
    return reply({ ok: true, delivery });
  }
  if (b?.op === "cancellationRead") {
    if (Object.keys(b).some((k) => !["op", "orderId"].includes(k)))
      return reply({ error: "Leitura inválida." }, 400);
    const result = await readCancellationState(e, b.orderId, send);
    return reply(result, result.ok ? 200 : 422);
  }
  if (b?.op === "cancellationRecord") {
    if (
      Object.keys(b).some(
        (k) =>
          ![
            "op",
            "orderId",
            "cancelled",
            "refunded",
            "refundAmountCents",
            "note",
          ].includes(k),
      )
    )
      return reply({ error: "Registro inválido." }, 400);
    const result = await recordCancellationObservation(e, b);
    return reply(result, result.ok ? 200 : 422);
  }
  if (b?.op === "logisticsTracking") {
    if (
      Object.keys(b).some(
        (k) =>
          !["op", "actor", "orderId", "trackingCode", "carrier"].includes(k),
      ) ||
      b.actor !== TITAN_C7_ACTOR
    )
      return reply({ error: "Rastreio deve ser registrado pelo TITAN." }, 400);
    if (
      !(await repo(e).limit(
        "logistics-live/" + Math.floor(Date.now() / 60000),
        20,
      ))
    )
      return reply(
        { error: "Limite de registros de rastreio por minuto atingido." },
        429,
      );
    try {
      const control = await repo(e).get("control");
      if (!control || control.paused !== false)
        return reply(
          { error: "Registro real de rastreio bloqueado: sistema pausado." },
          409,
        );
    } catch {
      return reply({ error: "Controle do sistema indisponível." }, 409);
    }
    const result = await receiveC7Tracking(
      e,
      { orderId: b.orderId, trackingCode: b.trackingCode, carrier: b.carrier },
      send,
    );
    return reply(result, result.ok ? 200 : 422);
  }
  if (
    typeof b?.op === "string" &&
    ["c7PaymentEmail", "c7PaymentPaid", "c7PaymentPreview", "c7PaymentList"].includes(b.op)
  ) {
    if (b.op === "c7PaymentList") {
      const board = await c7PaymentList(e as unknown as PaymentEnv);
      return reply(board);
    }
    if (!(await repo(e).limit("c7-payment/" + Math.floor(Date.now() / 60000), 30)))
      return reply({ error: "Limite de operações por minuto atingido." }, 429);
    const r = await c7PaymentApi(e as unknown as PaymentEnv, b, send);
    return reply(r.body, r.status);
  }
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
      let baseLogistics: ReturnType<typeof logisticsBoard>;
      let supplierData: "d1" | "indisponivel" = "d1";
      try {
        const maps = (await stmt(C7_MAP_SQL).all<Row>()).results.map(
          mapFromRow,
        );
        titanC7 = titanC7Board(maps);
        baseLogistics = logisticsBoard(maps);
      } catch {
        supplierData = "indisponivel";
        titanC7 = [];
        baseLogistics = logisticsBoard([]);
      }
      const fulfillment = {
        ...fulfillmentPolicy(e),
        liveConfigured: liveFulfillmentConfigured(e),
        credentialsPresent: fulfillmentCredentialsPresent(e),
        writesFlag: (e as unknown as { SHOP_FULFILLMENT_WRITES_ENABLED?: string }).SHOP_FULFILLMENT_WRITES_ENABLED === "true",
        cancellationProcedure,
      };
      const logistics = {
        ...baseLogistics,
        supplierData,
        gates: {
          ...baseLogistics.gates,
          shopifyFulfillmentWrite: fulfillment.enabled,
          customerNotify: fulfillment.enabled,
        },
        fulfillment,
      };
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
        supplierData,
        logistics,
        agents: agentsBoard(),
        activation: await activationBoard(e as unknown as ActivationEnv).catch(
          () => null,
        ),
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

async function productionOperations(
  e: Env,
  b: Row | null,
  send: typeof fetch,
) {
  const env = e as unknown as ActivationEnv & PaymentEnv & {
    PROD_FULFILLMENT_READ_ENABLED?: string;
    PROD_FULFILLMENT_WRITES_ENABLED?: string;
    PROD_C7_CHECK_ENABLED?: string;
    PROD_C7_PAYMENT_POLL_ENABLED?: string;
    PROD_AGENT_EMAIL_ENABLED?: string;
    PROD_AGENT_ROUTINES_ENABLED?: string;
  };
  const flags = {
    read: env.PROD_FULFILLMENT_READ_ENABLED === "true",
    writes: env.PROD_FULFILLMENT_WRITES_ENABLED === "true",
    c7: env.PROD_C7_CHECK_ENABLED === "true",
    poll: env.PROD_C7_PAYMENT_POLL_ENABLED === "true",
    email: env.PROD_AGENT_EMAIL_ENABLED === "true",
    routines: env.PROD_AGENT_ROUTINES_ENABLED === "true",
  };
  if (!b) {
    return reply({
      official: true,
      flags,
      commercial: await productionOrdersSummary(env, send),
      payments: await c7PaymentList(env),
      activation: await activationBoard(env).catch(() => null),
      gubo: { enabled: false },
      cj: { enabled: false },
      paymentBySystem: false,
    });
  }
  const op = String(b.op ?? "");
  if (["guboFlow", "guboRead", "c7PaymentEmail", "c7PaymentPreview", "logisticsSimulateFulfillment", "readOrders"].includes(op))
    return reply({ error: "Caminho legado bloqueado em produção." }, 403);
  if (op === "c7PaymentList") return reply(await c7PaymentList(env));
  if (op === "c7PaymentPaid") {
    if (!(await repo(e).limit("c7-payment/" + Math.floor(Date.now() / 60000), 30)))
      return reply({ error: "Limite de operações por minuto atingido." }, 429);
    const r = await c7PaymentApi(env, b, send);
    return reply(r.body, r.status);
  }
  if (op === "logisticsReadShopify") {
    if (Object.keys(b).some((k) => !["op", "orderId"].includes(k)))
      return reply({ error: "Leitura inválida." }, 400);
    const result = await readDedicatedFulfillment(
      env,
      "orderId" in b ? { orderId: b.orderId } : {},
      send,
    );
    return reply(result, result.ok ? 200 : 422);
  }
  if (op === "logisticsTracking") {
    if (
      Object.keys(b).some(
        (k) => !["op", "actor", "orderId", "trackingCode", "carrier"].includes(k),
      ) ||
      b.actor !== TITAN_C7_ACTOR
    )
      return reply({ error: "Rastreio deve ser registrado pelo TITAN." }, 400);
    try {
      const control = await repo(e).get("control");
      if (!control || control.paused !== false)
        return reply(
          { error: "Registro real de rastreio bloqueado: sistema pausado." },
          409,
        );
    } catch {
      return reply({ error: "Controle do sistema indisponível." }, 409);
    }
    const result = await receiveC7Tracking(
      env,
      { orderId: b.orderId, trackingCode: b.trackingCode, carrier: b.carrier },
      send,
    );
    return reply(result, result.ok ? 200 : 422);
  }
  if (op === "agentApproval") {
    const result = await decideApproval(env, b);
    return reply(result, result.ok ? 200 : 409);
  }
  if (op === "agentCycle") {
    const result = await runDailyCycle(env, "manual-titular");
    return reply(result);
  }
  if (op === "agentOutboxFlush") {
    const delivery = await deliverOutbox(env, Date.now());
    return reply({ ok: true, delivery });
  }
  return reply({ error: "Ação indisponível em produção." }, 403);
}

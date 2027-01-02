import {
  PROD_C7_CRON,
  PROD_DAILY_CRON,
  PROD_POLL_CRON,
  QA_DAILY_CRON,
  deliverOutbox,
  routinesAllowed,
  runDailyCycle,
  type ActivationEnv,
} from "./agents/activation.ts";
import { pollPaidOrders, paymentPollAllowed } from "./operations/c7-poll.ts";
import { manualGubo, podStatus } from "./operations/official-pod.ts";
import {
  officialShopStatus,
  readOfficialShop,
  type OfficialShop,
} from "./operations/official-shop.ts";
import { store as officialStore } from "./operations/shop-snapshot.ts";
import { primaryStatus, verifyPrimary } from "./agents/primary.ts";
import { officialReview } from "./agents/official-review.ts";
import { batchStatus, runBatch } from "./agents/sourcing.ts";
import { productionHost, uniqueObject } from "./access.ts";
import { pilot, pilotStatus, type PilotEnv } from "./agents/tavily.ts";
import { service } from "./operations/service.ts";
import { board } from "./readiness/board.ts";
import { updateControl } from "./control.ts";
import { desk } from "./desk/registry.ts";
import { readiness } from "./readiness/api.ts";
import { operations } from "./operations/api.ts";
import type { FlowBindings } from "./operations/gubo-flow.ts";
import type { OrderBindings } from "./operations/orders-read.ts";
import { editorial } from "./editorial/api.ts";
import { atelier } from "./atelier/api.ts";
import { validationAPI } from "./validation/api.ts";
import { sourceAPI } from "./sources/api.ts";
import { laboratory, activityRow } from "./policy.ts";
import { syncState, runShop } from "./shop-sync.ts";
import { ownerCJ, type CJBindings } from "./cj-auth.ts";
import { identity, type IdentityBindings } from "./access.ts";
import { repo } from "./db.ts";
import { engine, tick } from "./engine.ts";
import { limits } from "./provider.ts";
import { agents, type Row } from "./core.ts";
import { shopRows, shopStatus } from "./shop-store.ts";
import { verifyWebhook, type Kind } from "./shopify.ts";
import { enabled, qa, type Runtime } from "./agents/runtime.ts";
import { commercialEmpty } from "./production-view.ts";
import { productionOrdersSummary } from "./operations/shopify-fulfillment.ts";
import { c7CheckAllowed, runC7Checks } from "./operations/c7-check.ts";
interface Env
  extends
    Runtime,
    PilotEnv,
    OfficialShop,
    IdentityBindings,
    CJBindings,
    OrderBindings,
    FlowBindings {
  DB: D1Database;
  ASSETS: Fetcher;
  PROD_PRIMARY_READ_ENABLED?: string;
  ADMIN_HASH: string;
  VIEWER_HASH?: string;
  MAX_LEVEL?: string | number;
  FEED_URL?: string;
  C7_CHECK_ENABLED?: string;
  PROD_C7_CHECK_ENABLED?: string;
  PROD_FULFILLMENT_READ_ENABLED?: string;
  PROD_FULFILLMENT_WRITES_ENABLED?: string;
  PROD_C7_PAYMENT_POLL_ENABLED?: string;
  PROD_AGENT_EMAIL_ENABLED?: string;
  PROD_AGENT_EMAIL_FROM?: string;
  PROD_AGENT_ROUTINES_ENABLED?: string;
  PROD_AGENT_AUTONOMY_LEVEL?: string;
  PROD_AGENT_AI_ENABLED?: string;
  SHOP_FULFILLMENT_CLIENT_ID?: string;
  SHOP_FULFILLMENT_CLIENT_SECRET?: string;
  SHOP_FULFILLMENT_WRITES_ENABLED?: string;
  OPENAI_API_KEY?: string;
  EMAIL?: { send(msg: Record<string, unknown>): Promise<unknown> };
}
const json = (v: unknown, status = 200, headers = {}) =>
  Response.json(v, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
async function hash(s: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (c) => c.toString(16).padStart(2, "0"),
  ).join("");
}
const fail = (message: string, status = 400) =>
  json({ error: message }, status);
const maxLevel = (e: Env) => Math.min(3, Math.max(1, Number(e.MAX_LEVEL) || 1));
const utc = () => new Date().toISOString().slice(0, 10);
async function route(r: Request, e: Env) {
  const u = new URL(r.url),
    path = u.pathname,
    { get, limit, stmt, log, load } = repo(e);
  const official = e.AGENT_ENV === "production";
  if (u.hostname === productionHost && !official)
    return fail("Versão oficial necessária", 403);
  const principal = await identity(r, e);
  if (!principal) return fail("Acesso recusado", 403);
  const access = principal === "access";
  if (official) {
    if (
      !access ||
      u.origin !== "https://" + productionHost ||
      !e.PROD_DATABASE_PIN ||
      !/^[0-9a-f]{64}$/.test(e.PROD_DATABASE_PIN) ||
      !(await stmt(
        "SELECT 1 FROM records WHERE name='release/official/v1' AND value=? AND NOT EXISTS(SELECT 1 FROM records WHERE name LIKE 'qa/%')",
        e.PROD_DATABASE_PIN,
      ).first())
    )
      return fail("Ambiente oficial indisponível", 403);
    if (
      path.startsWith("/api/") &&
      (!(
        r.method === "GET"
          ? ["/api/state", "/api/engine", "/api/procedures"]
          : r.method === "POST"
            ? ["/api/login", "/api/logout", "/api/control", "/api/engine", "/api/procedures"]
            : []
      ).includes(path) ||
        (u.search &&
          !(
            path === "/api/engine" &&
            r.method === "GET" &&
            /^\?actor=(?:[A-Z]+)?$/.test(u.search)
          )))
    )
      return fail("Somente pesquisa oficial", 403);
  }
  if (!path.startsWith("/api/")) {
    if (!access) return e.ASSETS.fetch(r);
    if (!["GET", "HEAD"].includes(r.method))
      return fail("Acesso recusado", 403);
    const asset = await e.ASSETS.fetch(
      new Request(r.url, { method: r.method }),
    );
    const response = new Response(asset.body, asset);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  if (
    access &&
    (path === "/api/webhook" || !["GET", "POST"].includes(r.method))
  )
    return fail("Acesso recusado", 403);
  const post = r.method === "POST";
  if (path === "/api/webhook" && post) {
    const h = (k: string) => r.headers.get("x-shopify-" + k) || "",
      id = h("event-id") || h("webhook-id"),
      topic = h("topic");
    if (
      !e.SHOP_SECRET ||
      !e.SHOP_DOMAIN ||
      h("shop-domain") !== e.SHOP_DOMAIN ||
      !id ||
      id.length > 100 ||
      ![
        "products/update",
        "inventory_levels/update",
        "products/create",
        "products/delete",
      ].includes(topic) ||
      !(await verifyWebhook(
        await r.arrayBuffer(),
        h("hmac-sha256"),
        e.SHOP_SECRET,
      ))
    )
      return fail("Evento recusado", 401);
    await stmt(
      "INSERT OR IGNORE INTO events(id,topic) VALUES(?,?)",
      e.SHOP_DOMAIN + "|" + id,
      topic,
    ).run();
    return json({ ok: true });
  }
  if (
    post &&
    (r.headers.get("Origin") !== u.origin ||
      r.headers.get("Content-Type") !== "application/json")
  )
    return fail("Origem inválida", 403);
  const cookie = "__Host-dropai",
    attrs = "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=";
  const cookies = r.headers.get("cookie") || "";
  // Changing QA app or owner invalidates its old session, including a legacy mTLS login.
  const context = official
    ? JSON.stringify([
        productionHost,
        e.PROD_DATABASE_PIN,
        e.PROD_ACCESS_TEAM_DOMAIN,
        e.PROD_ACCESS_AUD,
        e.PROD_ACCESS_OWNER_SUB,
        e.PROD_ACCESS_OWNER_EMAIL,
      ])
    : access
      ? JSON.stringify([
          e.QA_ACCESS_HOSTNAME,
          e.ACCESS_TEAM_DOMAIN,
          e.ACCESS_AUD,
          e.ACCESS_OWNER_SUB,
          e.ACCESS_OWNER_EMAIL,
        ])
      : "";
  const sessionId = (value: string) =>
    hash(value + ":" + e.ADMIN_HASH + ":" + e.VIEWER_HASH + context);
  const localCookies = cookies
    .split(";")
    .map((v) => v.trim())
    .filter((v) => v.startsWith(cookie + "="));
  if (access && localCookies.length > 1) return fail("Acesso recusado", 401);
  const sid = await sessionId(
    access
      ? localCookies[0]?.slice(cookie.length + 1) || ""
      : cookies.match(/(?:^|; )__Host-dropai=([a-f0-9-]+)/)?.[1] || "",
  );
  if (post && Number(r.headers.get("Content-Length")) > 5000)
    return fail("Requisição extensa");
  const b = !post
    ? {}
    : official && path === "/api/engine"
      ? await r
          .arrayBuffer()
          .then((raw) =>
            raw.byteLength <= 5000 ? uniqueObject(new Uint8Array(raw)) : null,
          )
          .catch(() => null)
      : await r.json<Row>().catch(() => null);
  if (!b || typeof b !== "object") return fail("Dados inválidos");
  if (path === "/api/login" && post) {
    const ip = r.headers.get("cf-connecting-ip") || "local";
    if (
      !(await limit(
        "login/" + Math.floor(Date.now() / 600000) + "/" + (await hash(ip)),
        12,
      ))
    )
      return fail("Tente novamente em 10 minutos", 429);
    if (
      typeof b.password !== "string" ||
      !b.password ||
      b.password.length > 512
    )
      return fail("Acesso recusado", 401);
    const pass = await hash(b.password);
    const role =
      pass === e.ADMIN_HASH
        ? "Admin"
        : pass === e.VIEWER_HASH
          ? "Leitura"
          : null;
    if (!role || !e.ADMIN_HASH || (access && role !== "Admin")) {
      await log("Acesso", "Login", "Recusado").run();
      return fail("Acesso recusado", 401);
    }
    const token = crypto.randomUUID() + crypto.randomUUID();
    await e.DB.batch([
      stmt("DELETE FROM sessions WHERE expiry<?", Date.now()),
      stmt(
        "INSERT INTO sessions VALUES(?,?,?)",
        await sessionId(token),
        Date.now() + 28800000,
        role,
      ),
      log(role, "Login", "Concluído"),
    ]);
    return json({ ok: true }, 200, {
      "Set-Cookie": cookie + "=" + token + attrs + "28800",
    });
  }
  const role = await stmt(
    "SELECT role FROM sessions WHERE hash=? AND expiry>?",
    sid,
    Date.now(),
  ).first<string>("role");
  if (!role || !e.ADMIN_HASH) return fail("Entre para continuar", 401);
  if (access && role !== "Admin") return fail("Acesso recusado", 403);
  // All routes receive a boolean computed after both checks, never a promise or a client field.
  const titular = role === "Admin" && principal !== "unverified";
  if (path === "/api/logout" && post) {
    await stmt("DELETE FROM sessions WHERE hash=?", sid).run();
    return json({}, 200, { "Set-Cookie": cookie + "=" + attrs + "0" });
  }
  if (official && path === "/api/engine") {
    if (!post) {
      const sourcing = await batchStatus(e);
      const shop = await officialShopStatus(e);
      const catalog = await podStatus(
        { ...e, PROD_SNAPSHOT_DOMAIN: officialStore },
        true,
      );
      return json({
        official: true,
        control: await get("control"),
        pilot: await pilotStatus(e),
        sourcing,
        primary: await primaryStatus(e, sourcing),
        shop,
        catalog,
        review: officialReview(sourcing, catalog, shop),
      });
    }
    if (!(await limit("edit/" + Math.floor(Date.now() / 60000), 90)))
      return fail("Limite atingido", 429);
    if (b.op === "shopSnapshot")
      return readOfficialShop(e, b, access && titular);
    if (b.op === "primaryRead") return verifyPrimary(e, b, access && titular);
    if (b.op === "tavilyBatch") return runBatch(e, b, access && titular);
    if (["renewCatalog", "quoteFreight", "pollFreight"].includes(b.op))
      return manualGubo(e, b, access && titular);
    return fail("Ação indisponível nesta publicação", 403);
  }
  if (
    official &&
    path === "/api/control" &&
    (!["level", "paused"].includes(b.key) || Object.keys(b).length !== 2)
  )
    return fail("Agenda e automação bloqueadas", 403);
  const lab = laboratory(e);
  if (path === "/api/service-plan")
    return u.search
      ? fail("Consulta indisponível", 400)
      : service(e, post ? b : null, access && titular);
  if (path === "/api/plan")
    return u.search
      ? fail("Consulta indisponível", 400)
      : board(e, post ? b : null, access && titular);
  if (path === "/api/desk")
    return u.search
      ? fail("Consulta indisponível", 400)
      : desk(e, post ? b : null, access && titular);
  if (path === "/api/readiness" || path === "/api/cj-details") {
    if (u.search) return fail("Consulta indisponível", 400);
    return readiness(
      e,
      post ? b : null,
      access && titular,
      path === "/api/cj-details",
    );
  }
  if (["/api/editorial", "/api/procedures"].includes(path) && u.search)
    return fail("Consulta indisponível", 400);
  if (path === "/api/procedures")
    return operations(e, post ? b : null, access && titular);
  if (path === "/api/editorial")
    return editorial(e, post ? b : null, access && titular);
  if (path === "/api/atelier")
    return atelier(e, post ? b : null, access && titular);
  if (path === "/api/eligibility")
    return validationAPI(e, post ? b : null, access && titular);
  if (path === "/api/sources")
    return sourceAPI(e, post ? b : null, access && titular);
  if (
    ["/api/sim", "/api/design", "/api/marketing", "/api/review"].includes(path)
  ) {
    if (!lab || !e.lab?.[path])
      return fail("Módulo de laboratório indisponível", 403);
    return e.lab[path](r, e, role, b, titular);
  }
  if (!lab && ["/api/result", "/api/data", "/api/decision"].includes(path))
    return fail(
      "Acervo sem proveniência validada • acesso operacional bloqueado",
      403,
    );
  if (path === "/api/shop" && r.method === "GET") {
    try {
      const status = await shopStatus(e);
      const kind = u.searchParams.get("kind");
      if (!status?.run || status.run !== u.searchParams.get("run"))
        return fail(
          "Retrato indisponível ou substituído. Atualize o painel.",
          409,
        );
      if (
        !status.policy.locations &&
        ["levels", "locations"].includes(kind || "")
      )
        return fail("Locais não integrados", 403);
      const rows = await shopRows(
        e,
        u.searchParams.get("kind") as Kind,
        u.searchParams.get("run") || "",
        Number(u.searchParams.get("offset")),
      );
      if ((await shopStatus(e))?.run !== status.run)
        return fail("Retrato substituído. Atualize o painel.", 409);
      return json({ source: "Shopify", observedAt: status.at, ...rows });
    } catch {
      return fail("Página indisponível");
    }
  }
  if (path === "/api/data" && !post) {
    const keys = u.searchParams.getAll("k");
    if (
      !keys.length ||
      keys.length > 10 ||
      keys.some((k) => !/^.{1,32}$/.test(k))
    )
      return fail("Seção inválida");
    return json(await load(keys));
  }
  if (path === "/api/state" && !post) {
    const [control, shop, logs, approvals, events, usage, lock] =
      await Promise.all([
        get("control"),
        shopStatus(e),
        stmt(
          "SELECT id,actor,task,status,at,calls,tokens,CASE WHEN json_valid(result) THEN json_extract(result,'$.summary') END as summary,sources FROM activity ORDER BY id DESC LIMIT 100",
        ).all(),
        lab
          ? stmt("SELECT * FROM approvals ORDER BY id DESC LIMIT 50").all()
          : { results: [] },
        stmt(
          "SELECT count(*) as n FROM events WHERE synced=0 AND id GLOB ?",
          (e.SHOP_DOMAIN || "") + "|*",
        ).first("n"),
        stmt(
          lab
            ? "SELECT coalesce(sum(tokens),0) tokens,coalesce(sum(calls),0) calls FROM activity WHERE at>=date('now')"
            : "SELECT sum(inputs+outputs) tokens,count(*) calls FROM ledger WHERE day=date('now')",
        ).first(),
        stmt("SELECT until_ms FROM locks WHERE until_ms>?", Date.now()).first(),
      ]);
    const sync = await syncState(e, titular, role, control, shop, !!lock);
    return json({
      sync,
      realOnly: !lab,
      official,
      allowSchedule: !official && e.AGENT_ENV !== "qa",
      role,
      control: lab
        ? control
        : {
            ...(control.invalidControl ? { invalidControl: true } : {}),
            paused: control.paused,
            scheduled: control.scheduled,
            level: control.level,
          },
      shop,
      logs: lab ? logs.results : logs.results.map(activityRow),
      approvals: approvals.results,
      events,
      usage,
      busy: !!lock,
      commercial: official ? await productionOrdersSummary(e) : undefined,
      level: maxLevel(e),
      connected: sync.allowed,
      feed: lab && !!e.FEED_URL,
      ai: !!(
        enabled(e) &&
        titular &&
        limits(e).key &&
        limits(e).daily &&
        limits(e).monthly &&
        control.level >= 2 &&
        maxLevel(e) >= 2
      ),
      budget: limits(e).calls,
    });
  }
  if (path === "/api/result" && !post)
    return json(
      JSON.parse(
        (await stmt(
          "SELECT result FROM activity WHERE id=?",
          Number(u.searchParams.get("id")),
        ).first<string>("result")) || "{}",
      ),
    );
  if (
    post &&
    ((path === "/api/run" && b.actor === "Shopify") ||
      (path === "/api/engine" && b.op === "probeShop"))
  ) {
    if (!(await limit("edit/" + Math.floor(Date.now() / 60000), 90)))
      return fail("Limite atingido", 429);
    return runShop(e, b, path === "/api/engine", titular, role);
  }
  if (path === "/api/engine" && (!post || role === "Admin")) {
    if (post && !(await limit("edit/" + Math.floor(Date.now() / 60000), 90)))
      return fail("Limite atingido", 429);
    if (post && b.op === "tavilyBasic") {
      if (u.search) return fail("Consulta indisponível", 400);
      return pilot(e, b, access && titular);
    }
    const legacyLocked = !(
      titular &&
      qa(e) &&
      e.LEGACY_AI_ENABLED === "true" &&
      e.AI_ROTATED === "true" &&
      e.AI_SPEND_CONFIRMED === "true"
    );
    const {
      TAVILY_API_KEY,
      CJ_API_KEY,
      CJ_VAULT_KEY,
      SHOP_ORDERS_CLIENT_ID,
      SHOP_ORDERS_SECRET,
      GUBO_TEST_API_KEY,
      ...rest
    } = e;
    const vault = access && titular ? ownerCJ(e) : undefined;
    const cjVault = vault
      ? { status: vault.status, change: vault.change, variant: vault.variant }
      : undefined;
    return engine(
      {
        ...rest,
        viewer: role !== "Admin",
        legacyLocked,
        cjVault,
        pilotView:
          !post && access && titular && e.AGENT_ENV === "qa"
            ? await pilotStatus(e)
            : undefined,
      },
      post ? b : null,
      u.searchParams,
      titular,
    );
  }
  if (!post || role !== "Admin") return fail("Sem permissão", 403);
  if (path === "/api/control") {
    if (
      (official || e.AGENT_ENV === "qa") &&
      b.key === "scheduled" &&
      b.value === true
    )
      return fail("Agenda desativada em QA", 403);
    if (!["level", "scheduled", "paused", "market"].includes(b.key))
      return fail("Configuração inválida");
    if (
      b.key === "level" &&
      (![1, 2, 3].includes(b.value) || b.value > maxLevel(e))
    )
      return fail("Nível não autorizado");
    if (
      b.key === "market" &&
      !(await load(["Mercados"])).Mercados.some((m) => m.Mercado === b.value)
    )
      return fail("Mercado inválido");
    if (["scheduled", "paused"].includes(b.key) && typeof b.value !== "boolean")
      return fail("Valor inválido");
    const [updated] = await e.DB.batch([
      stmt(updateControl, "$." + b.key, JSON.stringify(b.value)),
      stmt(
        "INSERT INTO activity(actor,task,status,result) SELECT ?,?,'Concluído',? WHERE changes()=1",
        role,
        "Controle • " + b.key,
        JSON.stringify({ summary: String(b.value) }),
      ),
      ...(b.key === "scheduled" && b.value === true
        ? [
            stmt(
              "INSERT OR REPLACE INTO records SELECT 'since',? WHERE changes()=1",
              JSON.stringify(Date.now()),
            ),
          ]
        : []),
      ...(b.key === "paused" && b.value
        ? [
            stmt(
              "UPDATE tasks SET state='Cancelada',owner=NULL,error='Interrupção de emergência',updated=? WHERE input_policy IS NOT NULL AND state='Em execução' AND mode IN ('Assistida','Proposta','Sonda','Pesquisa')",
              Date.now(),
            ),
          ]
        : []),
    ]);
    if (updated.meta.changes !== 1)
      return fail("Controle inválido. Operação bloqueada para revisão.", 409);
  } else if (path === "/api/decision") {
    if (!["Aprovada", "Recusada"].includes(b.value))
      return fail("Decisão inválida");
    if (!Number.isSafeInteger(b.id)) return fail("Revisão inválida");
    const res = await e.DB.batch([
      stmt(
        "UPDATE approvals SET state=? WHERE id=? AND state='Pendente'",
        b.value,
        b.id,
      ),
      stmt(
        "INSERT INTO activity(actor,task,status,result) SELECT 'Admin',?,?, '{}' WHERE changes()=1",
        "Revisão " + b.id,
        b.value,
      ),
    ]);
    if (!res[0].meta.changes) return fail("Já revisada", 409);
  } else if (path === "/api/run" && agents.includes(b.actor)) {
    try {
      if (!lab)
        return fail("Use a Central de agentes • base antiga isolada", 409);
      await e.lab!.processJob(e, b.actor);
    } catch {
      return fail("Não foi possível executar. Consulte a auditoria.", 409);
    }
  } else if (path === "/api/ai") return fail("Use a Central de agentes");
  else return fail("Ação indisponível", 404);
  return json({ ok: true });
}
export default {
  async fetch(r: Request, e: Env) {
    try {
      const response = await route(r, e);
      const x = new Response(response.body, response);
      x.headers.set(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'",
      );
      x.headers.set("X-Content-Type-Options", "nosniff");
      x.headers.set("Referrer-Policy", "no-referrer");
      return x;
    } catch {
      return fail("Falha interna", 500);
    }
  },
  async scheduled(_event: ScheduledController, e: Env) {
    if (c7CheckAllowed(e) && e.DB) {
      const c7Cron =
        e.AGENT_ENV === "production" ? _event.cron === PROD_C7_CRON || _event.cron === "*/5 * * * *" : true;
      if (c7Cron) {
        try {
          await runC7Checks(e);
        } catch {
          /* fail soft: parse/network errors stay local */
        }
      }
    }
    if (
      e.AGENT_ENV === "production" &&
      paymentPollAllowed(e as any) &&
      (_event.cron === PROD_POLL_CRON || _event.cron === "*/5 * * * *")
    ) {
      try {
        const polled = await pollPaidOrders(e as any);
        console.log(
          "c7-payment-poll",
          JSON.stringify({
            ran: polled.ran,
            queued: polled.ran ? polled.queued.length : 0,
          }),
        );
      } catch (err) {
        console.log("c7-payment-poll-error", String(err).slice(0, 200));
      }
    }
    if (
      ((e.AGENT_ENV === "qa" && _event.cron === QA_DAILY_CRON) ||
        (e.AGENT_ENV === "production" && _event.cron === PROD_DAILY_CRON)) &&
      routinesAllowed(e as unknown as ActivationEnv)
    ) {
      try {
        const result = await runDailyCycle(
          e as unknown as ActivationEnv,
          "cron",
        );
        console.log("agent-daily-cycle", JSON.stringify(result));
      } catch (err) {
        console.log("agent-daily-cycle-error", String(err).slice(0, 200));
      }
    }
    if (
      e.AGENT_ENV === "production" &&
      e.PROD_AGENT_EMAIL_ENABLED === "true" &&
      e.DB
    ) {
      try {
        await deliverOutbox(e as unknown as ActivationEnv, Date.now());
      } catch {
        /* envio incerto permanece na caixa */
      }
    }
    if (e.AGENT_ENV === "qa" || e.AGENT_ENV === "production") return;
    if (!laboratory(e) || _event.cron !== "15 10 * * *") {
      const { GUBO_TEST_API_KEY, ...runtime } = e;
      await tick({ ...runtime, legacyLocked: true }, true);
      return;
    }
    // Backward compatibility for the original once-a-day research trigger.
    const { get, stmt } = repo(e),
      c = await get("control");
    await e.DB.batch([
      stmt("DELETE FROM sessions WHERE expiry<?", Date.now()),
      stmt(
        "DELETE FROM quota WHERE k LIKE 'login/%' AND CAST(substr(k,7) as integer)<?",
        Math.floor(Date.now() / 600000) - 1,
      ),
      stmt(
        "DELETE FROM events WHERE synced=1 AND at<datetime('now','-30 days')",
      ),
    ]);
    if (c.paused || !c.scheduled) return;
    if (laboratory(e)) await e.lab!.processJob(e, "NEXUS", true);
  },
};

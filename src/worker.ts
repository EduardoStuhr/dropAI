import { simulate } from "./sim/api.ts";
import { marketing } from "./marketing/api.ts";
import { designReview } from "./studio/decide.ts";
import { identity, type IdentityBindings } from "./access.ts";
import { review } from "./reviews.ts";
import { repo } from "./db.ts";
import { engine, tick } from "./engine.ts";
import { limits } from "./provider.ts";
import { agents, analyze, validateFeed, type Data, type Row } from "./core.ts";
import { batchShop, shopRows, shopStatus } from "./shop-store.ts";
import { verifyWebhook, type Kind, ReadError } from "./shopify.ts";
import { enabled, shopGate, qa, type Runtime } from "./agents/runtime.ts";
interface Env extends Runtime, IdentityBindings {
  DB: D1Database;
  ASSETS: Fetcher;
  ADMIN_HASH: string;
  QA_LOGIN_DIAGNOSTICS_FROM?: string;
  VIEWER_HASH?: string;
  MAX_LEVEL?: string | number;
  FEED_URL?: string;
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
const jobs: Record<string, string> = {
  ATLAS: "Mapear procura e saturação",
  MERCURY: "Recalcular ranking e preços",
  TITAN: "Verificar cotações e saldos",
  NEXUS: "Coordenar revisão de risco",
};
async function processJob(e: Env, name: string, cron = false) {
  const { get, put, log, load, limit, stmt } = repo(e);
  const allowed = async () => {
    const c = await get("control");
    if (c.paused || (cron && !c.scheduled))
      throw Error("Execução interrompida");
    return c;
  };
  const c = await allowed(),
    owner = crypto.randomUUID(),
    now = Date.now();
  if (
    !(await stmt(
      "INSERT INTO locks VALUES ('work',?,?) ON CONFLICT(k) DO UPDATE SET owner=excluded.owner,until_ms=excluded.until_ms WHERE until_ms<? RETURNING k",
      owner,
      now + 180000,
      now,
    ).first())
  )
    throw Error("Execução em andamento");
  let actor = name,
    calls = 0;
  try {
    if (!(await limit("runs/" + utc(), 40)))
      throw Error("Limite diário atingido");
    const d = await load([
      "Produtos",
      "Ofertas",
      "Concorrentes",
      "Nichos",
      "Ranking",
      "Projeções",
      "Cotações",
    ]);
    const previous = (await get("feed")) || [];
    let feed: Row[] = [];
    if (e.FEED_URL) {
      const url = new URL(e.FEED_URL);
      if (url.protocol !== "https:") throw Error("Feed requer HTTPS");
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error("Falha no feed");
      const txt = await response.text();
      if (txt.length > 65000) throw Error("Feed acima do limite");
      feed = validateFeed(JSON.parse(txt));
      await put("feed", feed).run();
    }
    const done: string[] = [];
    for (actor of name === "NEXUS" ? agents : [name]) {
      const control = await allowed();
      if (
        !(await stmt("select enabled from operators where name=?", actor).first(
          "enabled",
        ))
      )
        throw Error("Agente desativado");
      const result = analyze(actor, d, feed, previous, c.market || "Brasil");
      if (feed.length) result.sources.push("Feed autorizado");
      if (actor === "NEXUS") Object.assign(result, { tarefas: done });
      const writes = [
        log(
          actor,
          (cron ? "Agenda • " : "Manual • ") + jobs[actor],
          "Concluído",
          result,
          result.sources,
        ),
      ];
      if (actor === "NEXUS" && Math.min(control.level, maxLevel(e)) >= 2)
        writes.push(
          stmt(
            "INSERT OR IGNORE INTO approvals(title) VALUES(?)",
            "Revisar riscos • " + result.summary,
          ),
        );
      await e.DB.batch(writes);
      done.push(actor);
    }
  } catch (err) {
    const message =
      err instanceof Error &&
      /^(Limite|Execução|GraphQL|Shopify|Revise|Falha|Importe|Feed|Agente|Sem autorização)/.test(
        err.message,
      )
        ? err.message
        : "Falha de leitura ou persistência";
    await log(
      actor,
      jobs[actor] || "Sincronizar",
      "Erro",
      { summary: message },
      [],
      calls,
    ).run();
    throw Error(message);
  } finally {
    await stmt("DELETE FROM locks WHERE owner=?", owner).run();
  }
}
async function route(r: Request, e: Env) {
  const u = new URL(r.url),
    path = u.pathname,
    { get, put, limit, stmt, log, load } = repo(e);
  const principal = await identity(r, e);
  if (!principal) return fail("Acesso recusado", 403);
  const access = principal === "access";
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
  const context = access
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
  const b = post ? await r.json<Row>().catch(() => null) : {};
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
      // Only enrich the existing rejection after Access, CSRF and quota checks.
      // Do not return the category to the caller or change the credential comparison.
      const from = access ? Date.parse(e.QA_LOGIN_DIAGNOSTICS_FROM ?? "") : NaN;
      const elapsed = Date.now() - from;
      const audit =
        elapsed >= 0 && elapsed < 15 * 60_000
          ? {
              adminBinding:
                e.ADMIN_HASH == null
                  ? "binding_ausente"
                  : typeof e.ADMIN_HASH !== "string" ||
                      !/^[0-9a-f]{64}$/.test(e.ADMIN_HASH)
                    ? "formato_invalido"
                    : "divergente",
            }
          : {};
      await log("Acesso", "Login", "Recusado", audit).run();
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
  if (path === "/api/sim") return simulate(r, e, role, b, titular);
  if (path === "/api/marketing") return marketing(r, e, role, b, titular);
  if (path === "/api/design") return designReview(r, e, role, b, titular);
  if (path === "/api/review") return review(r, e, role, b, titular);
  if (path === "/api/shop" && r.method === "GET") {
    try {
      return json(
        await shopRows(
          e,
          u.searchParams.get("kind") as Kind,
          u.searchParams.get("run") || "",
          Number(u.searchParams.get("offset")),
        ),
      );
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
          "SELECT id,actor,task,status,at,calls,tokens,json_extract(result,'$.summary') as summary,sources FROM activity ORDER BY id DESC LIMIT 100",
        ).all(),
        stmt("SELECT * FROM approvals ORDER BY id DESC LIMIT 50").all(),
        stmt(
          "SELECT count(*) as n FROM events WHERE synced=0 AND id GLOB ?",
          (e.SHOP_DOMAIN || "") + "|*",
        ).first("n"),
        stmt(
          "SELECT coalesce(sum(tokens),0) tokens,coalesce(sum(calls),0) calls FROM activity WHERE at>=date('now')",
        ).first(),
        stmt("SELECT until_ms FROM locks WHERE until_ms>?", Date.now()).first(),
      ]);
    return json({
      role,
      control,
      shop,
      logs: logs.results,
      approvals: approvals.results,
      events,
      usage,
      busy: !!lock,
      level: maxLevel(e),
      connected: shopGate(e) && titular,
      feed: !!e.FEED_URL,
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
  if (path === "/api/engine" && (!post || role === "Admin")) {
    if (post && !(await limit("edit/" + Math.floor(Date.now() / 60000), 90)))
      return fail("Limite atingido", 429);
    const legacyLocked = !(
      titular &&
      qa(e) &&
      e.LEGACY_AI_ENABLED === "true" &&
      e.AI_ROTATED === "true" &&
      e.AI_SPEND_CONFIRMED === "true"
    );
    return engine(
      { ...e, legacyLocked },
      post ? b : null,
      u.searchParams,
      titular,
    );
  }
  if (!post || role !== "Admin") return fail("Sem permissão", 403);
  if (path === "/api/control") {
    if (e.AGENT_ENV === "qa" && b.key === "scheduled" && b.value === true)
      return fail("Agenda desativada em QA", 403);
    const c = await get("control");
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
    if (b.key === "scheduled" && b.value === true)
      await put("since", Date.now()).run();
    const changed = { ...c, [b.key]: b.value };
    await e.DB.batch([
      stmt(
        "UPDATE records SET value=json_set(value,?,json_extract(?,'$')) WHERE name='control'",
        "$." + b.key,
        JSON.stringify(b.value),
      ),
      ...(b.key === "paused" && b.value
        ? [
            stmt(
              "UPDATE tasks SET state='Cancelada',owner=NULL,error='Interrupção de emergência',updated=? WHERE state='Em execução' AND mode IN ('Assistida','Proposta','Sonda','Pesquisa')",
              Date.now(),
            ),
          ]
        : []),
      log(role, "Controle • " + b.key, "Concluído", {
        summary: String(changed[b.key]),
      }),
    ]);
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
  } else if (path === "/api/run" && b.actor === "Shopify") {
    if (!titular || !shopGate(e))
      return fail(
        "Shopify exige titular, rotação e escopos confirmados em QA",
        409,
      );
    if (!(await limit("shop/" + utc(), 100)))
      return fail("Limite diário de lotes", 429);
    try {
      return json(
        await batchShop({ ...e, requireVersion: true }, b.run, b.page),
      );
    } catch (err) {
      return fail(
        err instanceof ReadError ? err.message : "Sincronização interrompida",
        409,
      );
    }
  } else if (path === "/api/run" && agents.includes(b.actor)) {
    try {
      await processJob(e, b.actor);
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
    if (e.AGENT_ENV === "qa") return;
    if (_event.cron !== "15 10 * * *") {
      await tick({ ...e, legacyLocked: true }, true);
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
    await processJob(e, "NEXUS", true);
  },
};

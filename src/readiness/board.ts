import { billingBlock, unresolved, searchBlock } from "../billing.ts";
import { repo } from "../db.ts";
import { live } from "../control.ts";
import { clock } from "../team.ts";
import { quote } from "../agents/responses.ts";
import { limits } from "../provider.ts";
import type { Runtime } from "../agents/runtime.ts";
import { batchSQL, dossiers } from "../agents/dossiers.ts";
import { edition, items } from "./plan.ts";
import { check, exact, uuid } from "../sources/readers.ts";
import { shopStatus } from "../shop-store.ts";
import type { Row } from "../core.ts";
import { stockWindow } from "../desk/stock-gate.ts";
import { procedures, edition as protocol } from "../operations/protocol.ts";

const prefix = "qa/plan/" + edition + "/";
const reply = (data: Row, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
function valid(x: Row) {
  check(
    x.edition === edition &&
      typeof x.id === "string" &&
      uuid.test(x.id) &&
      items.some((v) => v.id === x.item && v.owner !== "Eduardo e Dot") &&
      Number.isSafeInteger(x.version) &&
      x.version >= 0 &&
      x.version < 50 &&
      x.action === (x.version % 2 === 0 ? "review" : "reopen"),
  );
}
async function history(e: Runtime) {
  const rows = (
    await repo(e)
      .stmt(
        "SELECT name,value FROM records WHERE name GLOB ? ORDER BY rowid LIMIT 6001",
        prefix + "*",
      )
      .all<Row>()
  ).results;
  check(rows.length <= 6000);
  const state: Record<string, Row> = {},
    events = new Map<string, Row>();
  for (const row of rows) {
    const x = JSON.parse(row.value);
    exact(x, ["id", "edition", "item", "version", "action", "by", "at"]);
    valid(x);
    const prev = state[x.item];
    check(
      x.by === "owner-access" &&
        Number.isSafeInteger(x.at) &&
        x.at > 0 &&
        x.at <= Date.now() &&
        x.at >= (prev?.at ?? 0) &&
        (prev?.version ?? 0) === x.version &&
        row.name === prefix + x.id,
    );
    state[x.item] = {
      version: x.version + 1,
      at: x.at,
      reviewed: x.action === "review",
      by: x.by,
    };
    events.set(x.id, x);
  }
  return { state, events };
}

async function signals(e: Runtime) {
  const { stmt, get } = repo(e),
    now = Date.now(),
    day = clock(now).slice(0, 10),
    month = day.slice(0, 7);
  const [control, usage, monthUsage, cfg, research, shop, changes, procedure] =
    await Promise.all([
      get("control"),
      stmt(
        `SELECT count(*) calls,coalesce(sum(charge),0) settled,coalesce(sum(CASE WHEN charge IS NULL THEN reserved ELSE 0 END),0) held,
    count(*)-count(charge) pending,
    count(*) FILTER(WHERE web=1) webUnreconciled FROM ledger WHERE day=?`,
        day,
      ).first<Row>(),
      stmt(
        "SELECT coalesce(sum(coalesce(charge,reserved)),0) n FROM ledger WHERE month=?",
        month,
      ).first<number>("n"),
      stmt(
        "SELECT daily,monthly,calls FROM engine_config WHERE id=1",
      ).first<Row>(),
      stmt(
        batchSQL + " ORDER BY t.updated DESC,t.id DESC LIMIT 200",
        "live-v1",
      ).all<Row>(),
      shopStatus(e),
      e.SHOP_DOMAIN
        ? stmt(
            "SELECT count(*) n FROM events WHERE synced=0 AND id GLOB ? AND topic IN ('products/create','products/update','products/delete','inventory_levels/update')",
            e.SHOP_DOMAIN + "|*",
          ).first<number>("n")
        : null,
      stmt(
        "SELECT stage,decision,at FROM (SELECT stage,decision,at,row_number() OVER(PARTITION BY stage ORDER BY version DESC) n FROM procedure_reviews WHERE edition=?) WHERE n=1",
        protocol,
      ).all<Row>(),
    ]);
  const l = limits(e),
    reserve = quote("Pesquisa", "gpt-6-luna", l.output, true).reserve;
  check(
    cfg &&
      usage &&
      [
        cfg.daily,
        cfg.monthly,
        cfg.calls,
        ...Object.values(usage),
        monthUsage,
      ].every((x) => Number.isSafeInteger(x) && x >= 0),
  );
  // Display only the normal ceiling, never extend temporary sessions or grant calls.
  const daily = Math.min(150000, l.daily, cfg.daily),
    monthly = Math.min(4500000, l.monthly, cfg.monthly);
  const remaining = Math.max(
    0,
    Math.min(monthly - monthUsage!, daily - usage.settled - usage.held),
  );
  const callCap = Math.min(40, l.calls, cfg.calls);
  const asOf = Date.now(),
    files = dossiers(research.results, false, asOf);
  const reviewed = procedure.results.filter(
    (x) =>
      Object.hasOwn(procedures, x.stage) &&
      x.decision === "review" &&
      Number.isSafeInteger(x.at) &&
      x.at > 0 &&
      x.at <= asOf,
  ).length;
  const last: Row | null = shop?.last ?? null;
  const fresh = !!(
    shop?.run &&
    shop.origin === "sincronizado" &&
    last?.run === shop.run &&
    last?.state === "complete" &&
    shop.policy?.locations &&
    !shop.policy.extra.length &&
    last.started > asOf - stockWindow &&
    changes === 0
  );
  const blocked = !!(await stmt(
    "SELECT 1 FROM ledger WHERE " + unresolved + " LIMIT 1",
  ).first());
  const alerts = [searchBlock];
  if (blocked) alerts.push(billingBlock);
  if (usage.webUnreconciled)
    alerts.push(
      "APOLLO · " +
        usage.webUnreconciled +
        " registro(s) web sem conciliação com Costs. Diferença de tarifa e cache N/D.",
    );
  if (usage.pending)
    alerts.push(
      "APOLLO · conciliar reservas em aberto antes de repetir consultas.",
    );
  if (usage.calls >= callCap)
    alerts.push("NEXUS · limite diário de chamadas atingido ou desativado.");
  if (remaining < reserve)
    alerts.push(
      "ATLAS · a reserva web não cabe no saldo padrão. Usar triagem local.",
    );
  if (!fresh)
    alerts.push(
      "TITAN · retrato logístico ausente, pendente ou fora da janela de 15 minutos.",
    );
  if (files.held || files.monitor.flagged)
    alerts.push("SENTINEL · conferir fichas sinalizadas e lotes retidos.");
  if (!files.monitor.products)
    alerts.push("MERCURY · nenhuma ficha de produto vigente neste recorte.");
  if (control?.invalidControl || control?.scheduled !== false)
    alerts.push("SENTINEL · verificar pausa e agenda.");
  return {
    asOf,
    day,
    usage: {
      ...usage,
      billed: null,
      blocked,
      webAllowed: false,
      daily,
      monthly,
      monthUsage,
      remaining,
      callCap,
      reserve,
    },
    research: { count: files.total, ...files.monitor },
    logistics: {
      snapshotAt: fresh ? shop!.at : null,
      changes,
      reviewed,
      steps: Object.keys(procedures).length,
      orders: null,
      fulfillment: false,
    },
    alerts,
    paused: control?.paused !== false,
    scheduled: control?.scheduled !== false,
  };
}
export async function board(e: Runtime, b: Row | null, owner: boolean) {
  if (
    !owner ||
    e.AGENT_ENV !== "qa" ||
    e.QA_ACCESS_AUTH_ENABLED !== "true" ||
    e.viewer ||
    e.testTransport
  )
    return reply({ error: "Acesso exclusivo do titular em QA." }, 403);
  try {
    const { stmt, limit } = repo(e);
    if (
      !(await limit(
        "plan/" + (b ? "write/" : "read/") + Math.floor(Date.now() / 60000),
        b ? 20 : 60,
      ))
    )
      return reply({ error: "Limite por minuto atingido." }, 429);
    const { state, events } = await history(e);
    if (!b)
      return reply({
        edition,
        state,
        signals: await signals(e),
        verdict: "NO-GO",
        release: false,
        commercial: false,
      });
    exact(b, ["id", "edition", "item", "version", "action"]);
    valid(b);
    const prior = events.get(b.id);
    if (prior) {
      check(
        prior.item === b.item &&
          prior.version === b.version &&
          prior.action === b.action,
      );
      return reply({ replayed: true, release: false });
    }
    const latest = state[b.item];
    check((latest?.version ?? 0) === b.version);
    const at = Date.now();
    check(at >= (latest?.at ?? 0));
    const write = await stmt(
      `INSERT OR IGNORE INTO records(name,value) SELECT ?,?
      WHERE (?='reopen' OR (${live} AND (SELECT json_extract(value,'$.scheduled') FROM records WHERE name='control')=0))
      AND (SELECT count(*) FROM records WHERE name GLOB ? AND json_extract(value,'$.item')=?)=?`,
      prefix + b.id,
      JSON.stringify({ ...b, at, by: "owner-access" }),
      b.action,
      prefix + "*",
      b.item,
      b.version,
    ).run();
    check(write.meta.changes === 1);
    return reply({ recorded: true, release: false });
  } catch {
    return reply(
      { error: "Plano indisponível. Confira versão, sessão e pausa." },
      b ? 409 : 503,
    );
  }
}

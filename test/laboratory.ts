// Linked only by the disposable test worker.
import { simulate } from "../src/sim/api.ts";
import { marketing } from "../src/marketing/api.ts";
import { designReview } from "../src/studio/decide.ts";
import { review } from "../src/reviews.ts";
import { repo } from "../src/db.ts";
import { agents, analyze, validateFeed, type Row } from "../src/core.ts";
import { local } from "../src/team.ts";
import { agentContract } from "../src/evidence.ts";
type Env = any;
const utc = () => new Date().toISOString().slice(0, 10);
const maxLevel = (e: Env) => Number(e.MAX_LEVEL) || 1;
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

export const lab = {
  processJob,
  local,
  agentContract,
  "/api/sim": simulate,
  "/api/review": review,
  "/api/marketing": marketing,
  "/api/design": designReview,
};

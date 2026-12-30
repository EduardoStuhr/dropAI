import {
  intercepted,
  searchBlock,
  unresolved,
  billingBlock,
} from "../billing.ts";
import { relay } from "./relay.ts";
import { batchSQL, checkedBatch, dossiers } from "./dossiers.ts";
import { webHold } from "./web-meter.ts";
import {
  researchSubjects,
  researchTopic,
  isResearch,
  researchSession,
  capacity,
  analyzeResearch,
  summarizeResearch,
} from "./research.ts";
import { live } from "../control.ts";
import { edition } from "./skills.ts";
import { comparison, researchReference } from "../desk/registry.ts";
import { laboratory, policy, type Lab } from "../policy.ts";
import { runShop, syncState } from "../shop-sync.ts";
import { cachedCJ, publicCJ } from "../cj.ts";
import { C4Failure } from "../cj-variant.ts";
import type { ownerCJ } from "../cj-auth.ts";
import { repo } from "../db.ts";
import { limits, models, type Policy } from "../provider.ts";
import { clock, people, webActors } from "../team.ts";
import { shopStatus } from "../shop-store.ts";
import { VERSION, ReadError, type Shop } from "../shopify.ts";
import { readCJ, cjPolicy, CJError, points, type CJ } from "../cj.ts";
import type { Row } from "../core.ts";
import {
  ensure,
  Stop,
  exact,
  grants,
  choices,
  descriptions,
  plain,
  handle,
  validTool,
  validatePlan,
} from "./tools.ts";
import {
  continuation,
  modes,
  payload,
  quote,
  questions,
  roundTrip,
  verdicts,
} from "./responses.ts";

export type Runtime = Lab &
  Policy &
  Shop &
  CJ & {
    cjVault?: Pick<ReturnType<typeof ownerCJ>, "status" | "change" | "variant">;
    DB: D1Database;
    GUBO_FLOW_SHARE_ENABLED?: string;
    AI_ASSISTED_ENABLED?: string;
    QA_ACCESS_AUTH_ENABLED?: string;
    QA_RESEARCH_DAY?: string;
    QA_RESEARCH_USD?: string;
    AI_ROTATED?: string;
    AI_SPEND_CONFIRMED?: string;
    SHOP_ROTATED?: string;
    SHOP_SCOPE_CONFIRMED?: string;
    AGENT_ENV?: string;
    LEGACY_AI_ENABLED?: string;
    legacyLocked?: boolean;
    viewer?: boolean;
    testTransport?: () => boolean;
    fixtureSearch?: typeof fetch;
    pilotView?: Row;
  };
const restricted = "mode IN ('Assistida','Proposta','Sonda','Pesquisa')";
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const reply = (data: Row, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export const origin = (e: Runtime) =>
  e.AGENT_ENV === "fixture" ? "Fixture interceptada" : "Externo • QA";
export const qa = (e: Runtime) =>
  e.AGENT_ENV === "qa" ||
  (e.AGENT_ENV === "fixture" &&
    typeof e.testTransport === "function" &&
    e.testTransport() === true);
export const enabled = (e: Runtime) =>
  qa(e) &&
  e.AI_ROTATED === "true" &&
  e.AI_SPEND_CONFIRMED === "true" &&
  e.AI_ENABLED === "true" &&
  !!e.OPENAI_API_KEY;
const oneShot =
  "NOT EXISTS(SELECT 1 FROM ledger l JOIN tasks d ON d.id=l.task WHERE d.mode='Sonda')";
const day = () => clock(Date.now()).slice(0, 10);
async function record(
  e: Runtime,
  service: string,
  mode: string,
  status: string,
) {
  await repo(e)
    .stmt(
      "INSERT OR REPLACE INTO provider_checks(service,checked,mode,status,origin) VALUES(?,?,?,?,?)",
      service,
      Date.now(),
      mode,
      status,
      origin(e),
    )
    .run();
}
export async function readiness(e: Runtime, authorized: boolean) {
  const { stmt } = repo(e);
  const session = authorized && intercepted(e) ? researchSession(e) : null;
  const blocked = !!(await stmt(
    "SELECT 1 FROM ledger WHERE " + unresolved + " LIMIT 1",
  ).first());
  const tally = session
    ? await stmt(
        "SELECT count(*) calls, coalesce(sum(coalesce(charge,reserved)),0) spent, count(CASE WHEN web=1 AND status LIKE ? THEN 1 END) blocked FROM ledger WHERE day=?",
        webHold + "%",
        session.day,
      ).first<Row>()
    : null;
  const [checks, shop, cjUsed, probe, latest, rounds, researchTasks] =
    await Promise.all([
      stmt("SELECT * FROM provider_checks").all<Row>(),
      shopStatus(e),
      stmt(
        "SELECT coalesce(sum(points),0) n FROM supplier_reads WHERE day=? AND scope NOT LIKE 'L1:%'",
        new Date().toISOString().slice(0, 10),
      ).first<number>("n"),
      stmt("SELECT 1 WHERE " + oneShot).first(),
      cachedCJ(e, "variant"),
      stmt(
        "SELECT task,charge,reserved,inputs,outputs,status,model FROM ledger WHERE task LIKE '%:2' ORDER BY created DESC LIMIT 80",
      ).all<Row>(),
      stmt(
        batchSQL + " ORDER BY t.updated DESC,t.id DESC LIMIT 200",
        policy(e),
      ).all<Row>(),
    ]);
  const sync = await syncState(
    e,
    authorized,
    e.viewer ? "Leitura" : "Admin",
    await repo(e).get("control"),
    shop,
    !!(await stmt("SELECT 1 FROM locks WHERE until_ms>?", Date.now()).first()),
  );
  const l = limits(e);
  const cj = cjPolicy(e);
  const secure =
    authorized && e.cjVault ? await e.cjVault.status().catch(() => null) : null;
  const quota =
    session && tally
      ? await stmt(
          "SELECT min(calls,?) cap, max(0,min(monthly,?)-(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE month=?)) monthLeft FROM engine_config LIMIT 1",
          l.calls,
          l.monthly,
          session.day.slice(0, 7),
        ).first<Row>()
      : null;
  const reference =
    authorized &&
    e.AGENT_ENV === "qa" &&
    e.QA_ACCESS_AUTH_ENABLED === "true" &&
    !e.testTransport &&
    researchTasks.results.length
      ? await researchReference(e).catch(() => null)
      : null;
  const rates = Object.fromEntries(
    models.map((m) => [
      m,
      Object.fromEntries(modes.map((v) => [v, quote(v, m, l.output).total])),
    ]),
  );
  return {
    authorized,
    qa: qa(e),
    origin: origin(e),
    grants,
    choices,
    descriptions,
    rates,
    batchRates: Object.fromEntries(
      models.map((m) => [m, quote("Pesquisa", m, l.output, true).total]),
    ),
    pilot: authorized ? e.pilotView : undefined,
    webBlock: intercepted(e) ? null : searchBlock,
    billingBlock: blocked ? billingBlock : null,
    researchSubjects,
    researchProgress: summarizeResearch(researchTasks.results),
    dossiers:
      authorized && qa(e)
        ? dossiers(
            researchTasks.results,
            !!e.testTransport,
            Date.now(),
            reference,
          )
        : null,
    researchSession:
      session && tally && quota
        ? {
            ...session,
            ...tally,
            capacity: capacity(
              tally.calls,
              tally.spent,
              session.cap,
              quota.cap,
              quota.monthLeft,
              quote("Pesquisa", models[0], l.output, true).total,
            ),
          }
        : null,
    rounds: rounds.results,
    checks: checks.results.filter(
      (x) => laboratory(e) || x.origin === "Externo • QA",
    ),
    ai: {
      assisted: e.AI_ASSISTED_ENABLED === "true",
      present: l.key,
      rotated: e.AI_ROTATED === "true",
      confirmed: e.AI_SPEND_CONFIRMED === "true",
      ready:
        !blocked &&
        enabled(e) &&
        ["2", "3"].includes(String(e.MAX_LEVEL)) &&
        !!e.AI_TASK_USD &&
        !!e.AI_RUN_USD &&
        !!e.AI_MODEL_USD &&
        Math.min(l.task, l.run, l.model, l.daily, l.monthly, l.calls) > 0,
      probe: !!probe,
    },
    shop: {
      confirmed: e.SHOP_SCOPE_CONFIRMED === "true",
      present: !!(e.SHOP_TOKEN || (e.SHOP_CLIENT_ID && e.SHOP_SECRET)),
      domain: !!e.SHOP_DOMAIN,
      rotated: e.SHOP_ROTATED === "true",
      ready: sync.allowed,
      sync,
      version: VERSION,
      coverage: shop?.last?.policy?.granted ?? shop?.policy?.granted ?? null,
      at: shop?.at ?? null,
      stage: (shop?.last as Row)?.stage ?? null,
      next:
        (shop?.last as Row)?.state === "open"
          ? { run: (shop?.last as Row).run, page: (shop?.last as Row).pages }
          : null,
    },
    cj: {
      ...cj,
      ready: e.AGENT_ENV === "fixture" && cj.ready && qa(e),
      ...secure,
      points: { variant: points.variant },
      used: cjUsed,
      latest: publicCJ(latest),
    },
  };
}
export const commands = [
  "stage",
  "reviewResearch",
  "routeResearch",
  "execute",
  "distribute",
  "abort",
  "probeCJ",
  "prepareCJ",
  "confirmCJ",
  "probeShop",
];
type Reserve = (round: number, research?: boolean) => string;
// Manual, individually approved actions use the same tasks, ledger and transitions as the queue.
// No auto-dispatch from a provider response. Only D1 reads can run inside function calling.
export async function manual(
  e: Runtime,
  b: Row,
  authorized: boolean,
  reserveFor: Reserve,
  send: typeof fetch = fetch,
) {
  if (!authorized)
    return reply({ error: "Exige administrador e titular verificado" }, 403);
  const { stmt, get, limit } = repo(e);
  const { id, op } = b;
  const source = policy(e);
  const now = Date.now();
  let service = "",
    mode = "";
  try {
    ensure(
      typeof id === "string" &&
        uuid.test(id.split(":")[0]) &&
        /^[a-f0-9-]{36}(:[0-4])?$/.test(id),
    );
    const control = await get("control");
    if (op === "abort") {
      ensure(exact(b, ["op", "id"]));
      const result = await stmt(
        `UPDATE tasks SET state='Cancelada',owner=NULL,updated=? WHERE id=? AND input_policy='${source}' AND ${restricted} AND state IN ('Aguardando aprovação','Em execução')`,
        now,
        id,
      ).run();
      ensure(result.meta.changes, "Tarefa indisponível");
      return reply({ ok: true });
    }
    ensure(!control.paused, "Pausa ativa");
    if (op === "prepareCJ" || op === "confirmCJ") {
      ensure(
        e.AGENT_ENV === "qa" &&
          e.cjVault &&
          uuid.test(id) &&
          exact(b, ["id", "op", "mode"]) &&
          ["issue", "refresh"].includes(b.mode),
        "Autenticação CJ indisponível",
      );
      const value = await e.cjVault!.change(op, id, b.mode);
      return reply({ value });
    }
    if (op === "probeCJ") {
      ensure(
        qa(e) &&
          exact(b, ["id", "op", "kind"]) &&
          uuid.test(id) &&
          b.kind === "variant" &&
          (e.cjVault || e.AGENT_ENV === "fixture"),
        "CJ indisponível",
      );
      service = "CJ";
      mode = b.kind;
      const value = e.cjVault
        ? await e.cjVault.variant(id)
        : await readCJ(e, "variant", id, send, true);
      if (!value.cached)
        await record(
          e,
          service,
          mode,
          value.multiple
            ? "C4 · Várias variantes · um SKU exato"
            : "C4 · Uma variante · SKU exato",
        );
      return reply({ value });
    }
    if (op === "probeShop")
      return runShop(e, b, true, authorized, "Admin", send);
    if (op === "stage") {
      ensure(
        exact(b, ["op", "actor", "mode", "tool", "subject", "goal", "id"]) &&
          uuid.test(id) &&
          people.includes(b.actor) &&
          modes.includes(b.mode) &&
          typeof b.goal === "string",
      );
      const web = b.mode === "Pesquisa",
        tool = b.mode === "Assistida",
        probe = b.mode === "Sonda";
      ensure(!web || intercepted(e), searchBlock);
      ensure(probe || b.mode === "Proposta" ? b.actor === "NEXUS" : true);
      ensure(
        tool
          ? validTool(b.actor, b.tool, b.subject)
          : b.tool === "" &&
              (web
                ? webActors.includes(b.actor) &&
                  typeof b.subject === "string" &&
                  (Object.hasOwn(questions, b.subject) ||
                    researchTopic(b.subject)?.actor === b.actor)
                : b.subject === ""),
      );
      ensure(
        web || probe ? b.goal === "" : plain(b.goal),
        "Use objetivo breve sem links, comandos, códigos ou dados pessoais",
      );
      const kind = tool
        ? b.tool + ":" + b.subject
        : web
          ? "web:" + b.subject
          : b.mode;
      const goal = web
        ? "Fontes públicas sobre " +
          (researchTopic(b.subject)?.label || questions[b.subject])
        : probe
          ? "Verificação textual única"
          : b.goal;
      ensure(await limit("chat/" + day(), 100), "Limite de solicitações");
      const result = await stmt(
        `INSERT OR IGNORE INTO tasks(id,run,actor,sender,goal,kind,mode,priority,parents,created,due,deadline,state,updated,market,input_policy)
 SELECT ?,?,?, 'Titular',?,?,?,2,'[]',?,?,?,'Aguardando aprovação',?,'Brasil','${source}'
 WHERE ${live} AND NOT EXISTS(SELECT 1 FROM tasks WHERE run=?) AND EXISTS(SELECT 1 FROM operators WHERE name=? AND enabled)`,
        id + ":0",
        id,
        b.actor,
        goal,
        kind,
        b.mode,
        now,
        now,
        now + 3600000,
        now,
        id,
        b.actor,
      ).run();
      if (!result.meta.changes)
        ensure(
          await stmt(
            "SELECT 1 FROM tasks WHERE input_policy=? AND id=? AND actor=? AND goal=? AND kind=? AND mode=?",
            source,
            id + ":0",
            b.actor,
            goal,
            kind,
            b.mode,
          ).first(),
          "ID divergente ou agente inativo",
        );
      return reply({ run: id });
    }
    if (op === "reviewResearch" || op === "routeResearch") {
      ensure(
        qa(e) &&
          uuid.test(id) &&
          exact(b, ["op", "id", "sourceId"]) &&
          typeof b.sourceId === "string" &&
          /^[a-f0-9-]{36}:0$/.test(b.sourceId),
        "Revisão de pesquisa indisponível",
      );
      if (op === "routeResearch") {
        ensure(
          control.scheduled === false &&
            (laboratory(e) ||
              (e.AGENT_ENV === "qa" && e.QA_ACCESS_AUTH_ENABLED === "true")),
          "Exige QA e agenda desligada",
        );
        return reply(await relay(e, id, b.sourceId));
      }
      const input = await stmt(
        batchSQL + " AND t.id=?",
        source,
        b.sourceId,
      ).first<Row>();
      ensure(input && isResearch(input), "Origem da pesquisa ausente");
      let observations: Row[];
      try {
        observations = checkedBatch(input, !!e.testTransport, now);
      } catch {
        throw new Stop("Lote expirado ou sem procedência íntegra");
      }
      ensure(observations.length > 0, "Nenhuma observação para revisão");
      const result = {
        answer:
          "APOLLO · análise local das lacunas. Sem cálculo de margem confirmada.",
        verdict: "sem_prova",
        sources: [],
        items: [],
        origin: origin(e),
        observedAt: now,
        reviewOf: b.sourceId,
        apolloResearch: analyzeResearch(observations),
      };
      const write = await stmt(
        `INSERT OR IGNORE INTO tasks(id,run,actor,sender,goal,kind,mode,priority,parents,created,due,deadline,state,updated,market,input_policy,result)
        SELECT ?,?,'APOLLO','Titular','Revisão de pesquisa pública','research:review','Local',2,'[]',?,?,?,'Concluída',?,'Brasil','${source}',?
        WHERE ${live} AND EXISTS(SELECT 1 FROM operators WHERE name='APOLLO' AND enabled)
        AND EXISTS(SELECT 1 FROM tasks t JOIN ledger l ON t.id=l.task WHERE t.id=? AND t.result=? AND t.state='Concluída' AND t.input_policy=? AND l.status=?)
        AND NOT EXISTS(SELECT 1 FROM tasks WHERE input_policy=? AND kind IN ('research:review','research:route') AND json_extract(result,'$.reviewOf')=?)`,
        id + ":0",
        id,
        now,
        now,
        now + 3600000,
        now,
        JSON.stringify(result),
        b.sourceId,
        input.result,
        source,
        input.receipt,
        source,
        b.sourceId,
      ).run();
      ensure(write.meta.changes, "Já revisada ou perfil indisponível");
      return reply({ run: id });
    }
    const t = await stmt(
      `SELECT * FROM tasks WHERE id=? AND ${restricted}`,
      id,
    ).first<Row>();
    ensure(
      t && t.input_policy === source && now < t.deadline,
      "Etapa ausente ou expirada",
    );
    const baseline = limits(e);
    const session = isResearch(t) ? researchSession(e, now) : null;
    const l = session
      ? {
          ...baseline,
          calls: Math.min(40, baseline.calls),
          daily: session.cap,
          model: session.cap,
          run: session.cap,
          task: session.cap,
          web: session.cap,
        }
      : baseline;
    if (op === "distribute") {
      ensure(
        exact(b, ["op", "id"]) &&
          t.mode === "Proposta" &&
          t.actor === "NEXUS" &&
          t.state === "Concluída",
      );
      const steps = validatePlan({ steps: JSON.parse(t.result).plan });
      const children = steps.map((x, i) => ({
        actor: x.actor,
        id: t.run + ":" + (i + 1),
        kind: x.tool + ":" + x.subject,
        parents: x.after.map((p: number) => t.run + ":" + (p + 1)),
      }));
      const result = await stmt(
        `INSERT INTO tasks(id,run,actor,sender,goal,kind,mode,priority,parents,created,due,deadline,state,updated,market,input_policy)
 SELECT json_extract(j.value,'$.id'),?,json_extract(j.value,'$.actor'),'NEXUS',?,json_extract(j.value,'$.kind'),'Assistida',2,json_extract(j.value,'$.parents'),?,?,?,'Aguardando aprovação',?,'Brasil','${source}'
 FROM json_each(?) j WHERE ${live} AND (SELECT count(*) FROM tasks WHERE run=?)=1
 AND NOT EXISTS (SELECT 1 FROM json_each(?) p LEFT JOIN operators o ON o.name=json_extract(p.value,'$.actor') WHERE coalesce(o.enabled,0)=0) RETURNING id`,
        t.run,
        t.goal,
        now,
        now,
        t.deadline,
        now,
        JSON.stringify(children),
        t.run,
        JSON.stringify(children),
      ).all();
      ensure(
        result.results.length === children.length,
        "Já distribuído ou operador inativo",
      );
      return reply({ run: t.run });
    }
    ensure(
      op === "execute" &&
        exact(b, ["op", "id", "model", "cap"]) &&
        models.includes(b.model) &&
        t.state === "Aguardando aprovação",
      "Ação indisponível ou já processada",
    );
    ensure(
      t.mode === "Sonda" || e.AI_ASSISTED_ENABLED === "true",
      "Somente sonda autorizável",
    );
    const operator = await stmt(
      "SELECT * FROM operators WHERE name=? AND enabled",
      t.actor,
    ).first<Row>();
    ensure(operator, "Agente desativado");
    const model =
      t.mode === "Sonda" ? models[0] : operator.model || l.defaultModel;
    const budget = quote(t.mode, model, l.output, isResearch(t));
    const web = t.mode === "Pesquisa";
    ensure(!web || intercepted(e), searchBlock);
    ensure(
      !(await stmt(
        "SELECT 1 FROM ledger WHERE " + unresolved + " LIMIT 1",
      ).first()),
      billingBlock,
    );
    ensure(b.model === model && b.cap === budget.total, "Teto ou modelo mudou");
    ensure(
      enabled(e) &&
        [2, 3].includes(control.level) &&
        ["2", "3"].includes(String(e.MAX_LEVEL)) &&
        control.level <= Number(e.MAX_LEVEL),
      "Exige QA autorizado, rotação, nível e crédito ou verba confirmados",
    );
    ensure(
      e.AI_TASK_USD &&
        e.AI_RUN_USD &&
        e.AI_MODEL_USD &&
        (!web || (l.search && l.web >= b.cap)) &&
        Math.min(
          session ? session.cap : operator.cap,
          l.task,
          l.run,
          l.model,
          l.daily,
          l.monthly,
        ) >= b.cap,
      "Teto ou ferramenta bloqueada",
    );
    if (isResearch(t))
      ensure(
        session &&
          model === models[0] &&
          control.scheduled === false &&
          researchSession(e, now + 20000)?.day === session.day,
        "Lote exige sessão QA Luna vigente e agenda desligada",
      );
    const focused = t.kind === "bench:mesa" && source === "live-v1";
    const benchmark = focused ? await comparison(e) : null;
    if (focused)
      ensure(
        benchmark && benchmark.reviewedAt <= t.created,
        "Sem foco vigente. Sem fonte revisada e compartilhada para esta tarefa. Confira a revisão antes de preparar outra tarefa.",
      );
    const deps: Row[] = [];
    for (const parent of JSON.parse(t.parents)) {
      const p = await stmt(
        "SELECT actor,kind,result FROM tasks WHERE run=? AND id=? AND state='Concluída' AND input_policy=?",
        t.run,
        parent,
        source,
      ).first<Row>();
      ensure(p, "Dependência pendente");
      const { verdict, items } = JSON.parse(p.result);
      if (focused)
        ensure(
          JSON.stringify(items[0]?.market) === JSON.stringify(benchmark),
          "A referência da tarefa anterior mudou.",
        );
      ensure(verdicts.includes(verdict));
      deps.push({
        actor: p.actor,
        kind: p.kind,
        verdict:
          !laboratory(e) &&
          (items[0]?.origin === "Referências revisadas" ||
            items[0]?.origin === "Sem fonte verificada" ||
            items[0]?.origin === "desatualizado")
            ? "sem_prova"
            : verdict,
        origin: items[0]?.references
          ? "Consultar fonte atual"
          : items[0]?.origin,
      });
    }
    const first = payload(t, model, l.output, deps);
    const token = crypto.randomUUID(),
      until = Math.min(t.deadline, now + 45000);
    const claim = await stmt(
      `UPDATE tasks SET state='Em execução',approval=1,owner=?,lease=?,attempts=attempts+1,updated=?
 WHERE id=? AND state='Aguardando aprovação' AND ${live} AND NOT EXISTS(SELECT 1 FROM tasks WHERE state='Em execução' AND (input_policy='${source}' OR lease>?)) AND NOT EXISTS(SELECT 1 FROM ledger WHERE task=?)`,
      token,
      until,
      now,
      id,
      now,
      id,
    ).run();
    ensure(claim.meta.changes, "Ocupado, já processado ou pausado");
    let sent = false;
    const guard = async () => {
      if (session)
        ensure(
          (await repo(e).get("control"))?.scheduled === false,
          "Agenda deve permanecer desligada",
        );
      if (session)
        ensure(
          researchSession(e)?.day === session.day &&
            researchSession(e, Date.now() + 20000)?.day === session.day,
          "Sessão de pesquisa expirada",
        );
      if (focused)
        ensure(
          JSON.stringify(benchmark) === JSON.stringify(await comparison(e)),
          "Foco alterado ou expirado.",
        );
      ensure(
        Date.now() < until &&
          (await stmt(
            `SELECT 1 FROM tasks t JOIN operators o ON o.name=t.actor WHERE t.id=? AND t.owner=? AND t.state='Em execução' AND t.lease>? AND o.enabled AND ${live} AND (SELECT json_extract(value,'$.level') FROM records WHERE name='control')=?`,
            id,
            token,
            Date.now(),
            control.level,
          ).first()),
        "Interrompida ou prazo esgotado",
      );
    };
    const invoke = async (
      body: Row,
      n: number,
      evidence?: Row,
      recheck?: () => Promise<void>,
    ) => {
      const key = n === 1 ? id : id + ":2";
      return roundTrip(
        body,
        { ...t, key: e.OPENAI_API_KEY, evidence },
        n,
        until,
        web ? e.fixtureSearch! : send,
        async () => {
          const today = day();
          const result = await stmt(
            reserveFor(n, !!session) +
              (t.mode === "Sonda" ? " AND " + oneShot : ""),
            id,
            t.run,
            t.actor,
            model,
            +web,
            today,
            today.slice(0, 7),
            l.fx,
            budget.reserve,
            Date.now(),
            token,
            l.calls,
            l.daily,
            l.monthly,
            l.run,
            l.model,
            l.web,
            l.task,
            ...(session ? [session.cap, session.day] : []),
          ).run();
          ensure(
            result.meta.changes,
            "Pausa, limite cumulativo ou reserva anterior",
          );
          sent = true;
        },
        async (u) => {
          await stmt(
            "UPDATE ledger SET status=?,charge=?,inputs=?,outputs=? WHERE task=? AND charge IS NULL",
            u.status,
            u.charge,
            u.inputs,
            u.outputs,
            key,
          ).run();
        },
        async () => {
          await guard();
          if (recheck) await recheck();
        },
      );
    };
    try {
      const items: Row[] = [];
      let result = await invoke(first, 1);
      if (result.call) {
        await guard();
        const call = result.call;
        const reread = () =>
          handle(
            {
              DB: e.DB,
              SHOP_DOMAIN: e.SHOP_DOMAIN,
              GUBO_FLOW_SHARE_ENABLED: e.GUBO_FLOW_SHARE_ENABLED,
              AGENT_ENV: e.AGENT_ENV,
              testTransport: e.testTransport,
            },
            t,
            call,
          );
        const output = await reread();
        const current = async () => {
          if ("sandboxCheck" in output)
            ensure(
              JSON.stringify(output.sandboxCheck) ===
                JSON.stringify((await reread()).sandboxCheck),
              "Ensaio técnico alterado ou vencido",
            );
          if (
            "validUntil" in output ||
            "exactSkuMatches" in output ||
            "validation" in output ||
            "styleDraft" in output
          )
            ensure(
              JSON.stringify(output) === JSON.stringify(await reread()),
              "Referência alterada ou vencida",
            );
        };
        await guard();
        items.push(output);
        result = await invoke(
          continuation(first, result.call, output, t),
          2,
          output,
          current,
        );
        await current();
      }
      await guard();
      const saved = {
        ...result,
        ...(t.mode === "Sonda"
          ? {}
          : {
              skill: {
                edition,
                actor: t.actor,
                channel:
                  e.AGENT_ENV === "qa" && !e.testTransport && send === fetch
                    ? "qa"
                    : "offline",
              },
            }),
        items,
        origin: origin(e),
        observedAt: Date.now(),
        model,
        run: t.run,
      };
      const success = await e.DB.batch([
        stmt(
          `UPDATE tasks SET state='Concluída',result=?,owner=NULL,updated=? WHERE id=? AND owner=? AND ${live} AND lease>?`,
          JSON.stringify(saved),
          Date.now(),
          id,
          token,
          Date.now(),
        ),
        stmt(
          "INSERT INTO memory(actor,body,source,confidence,created,expires) SELECT ?,?,?,?, ?,? WHERE changes()=1",
          t.actor,
          t.kind + " • " + (result.verdict || "proposta"),
          id,
          origin(e) + " • revisar",
          now,
          now + 86400000,
        ),
      ]);
      ensure(success[0].meta.changes, "Interrompida");
      await record(e, "OpenAI", t.mode, "Resposta validada");
      return reply({ run: t.run });
    } catch (err) {
      const reason = err instanceof Stop ? err.message : "Falha controlada";
      await stmt(
        "UPDATE tasks SET state=?,owner=NULL,error=?,updated=? WHERE id=? AND owner=?",
        sent ? "Falhou" : "Aguardando aprovação",
        reason,
        Date.now(),
        id,
        token,
      ).run();
      if (sent) await record(e, "OpenAI", t.mode, reason);
      return reply({ error: reason }, 409);
    }
  } catch (err) {
    const reason =
      err instanceof Stop ||
      err instanceof CJError ||
      err instanceof C4Failure ||
      err instanceof ReadError
        ? err.message
        : "Falha controlada";
    // A denied replay or local gate must not erase the last provider diagnosis.
    if (service && (service !== "CJ" || err instanceof C4Failure))
      await record(e, service, mode, reason);
    return reply({ error: reason }, 409);
  }
}

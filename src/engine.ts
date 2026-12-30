import { unresolved, billingBlock, searchBlock } from "./billing.ts";
import { webHold } from "./agents/web-meter.ts";
import { live } from "./control.ts";
import { operationalBoundary } from "./operations/protocol.ts";
import { archive, archiveTask, laboratory, policy } from "./policy.ts";
import { plain } from "./agents/tools.ts";
import { shopStatus } from "./shop-store.ts";
import { manual, commands, readiness, type Runtime } from "./agents/runtime.ts";
import { repo } from "./db.ts";
import type { Row } from "./core.ts";
import { clock, people, profiles, steps, schedule, webActors } from "./team.ts";
import {
  limits,
  models,
  micro,
  requestFor,
  respond,
  risky,
} from "./provider.ts";

const day = 86400000;
const ok = (body: unknown = { ok: true }, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const reject = (error = "Dados inválidos", status = 400) =>
  ok({ error }, status);
const active =
  "('Na fila','Pendente','Aguardando integração','Aguardando aprovação','Pausada')";
const valid = (s: unknown) =>
  typeof s === "string" && s.trim().length > 0 && s.length <= 1000 && !risky(s);
// Insert one batch atomically. Never append to an existing manual run, even
// if two requests with different payloads arrive under the same identifier.
const columns = [
  "id",
  "run",
  "actor",
  "sender",
  "goal",
  "kind",
  "mode",
  "priority",
  "parents",
  "created",
  "due",
  "deadline",
  "state",
  "updated",
  "market",
  "input_policy",
];
function taskValues(t: Row, c: Row, e: Runtime) {
  const now = Date.now();
  return {
    id: t.id,
    run: t.run,
    actor: t.actor,
    sender: t.sender || "Admin",
    goal: t.goal,
    kind: t.kind,
    mode: t.mode,
    priority: t.priority ?? 1,
    parents: JSON.stringify(t.parents || []),
    created: now,
    due: t.due ?? now,
    deadline: (t.due ?? now) + day,
    state:
      t.mode !== "Local" && c.level === 3 ? "Aguardando aprovação" : "Pendente",
    updated: now,
    market: laboratory(e) ? c.market || "Brasil" : "Brasil",
    input_policy: policy(e),
  };
}
function enqueue(e: Runtime, t: Row, c: Row) {
  const task: Row = taskValues(t, c, e);
  return repo(e).stmt(
    "INSERT OR IGNORE INTO tasks(" +
      columns.join(",") +
      ") VALUES(" +
      columns.map(() => "?").join(",") +
      ")",
    ...columns.map((k) => task[k]),
  );
}
export async function engine(
  e: Runtime,
  b: Row | null,
  params: URLSearchParams,
  authorized?: boolean,
) {
  const { stmt, get, log, put, limit } = repo(e),
    c = await get("control"),
    l = limits(e);
  const lab = laboratory(e),
    source = policy(e);
  const now = Date.now(),
    today = clock(now).slice(0, 10),
    month = today.slice(0, 7);
  const all = async (sql: string, ...args: any[]) =>
    (await stmt(sql, ...args).all<Row>()).results;
  if (!b) {
    const agent = params.get("actor") || "",
      before = Number(params.get("before")) || Number.MAX_SAFE_INTEGER;
    const history = lab
      ? "1"
      : `(t.input_policy IS NULL OR t.input_policy='live-v1') AND t.run NOT GLOB 'marketing-*' AND t.run NOT GLOB 'review-*' AND upper(t.run) NOT GLOB 'DEMO-*' AND upper(t.id) NOT GLOB 'DEMO-*' AND t.mode IN ('Local','IA','Web','Sonda','Assistida','Proposta','Pesquisa')`;
    const [ops, config, tasks, timeline, mem, ledger, usage, report, latest] =
      await Promise.all([
        all(
          `SELECT o.*,(select goal from tasks t where actor=o.name AND ${history} AND state='Em execução' LIMIT 1) objective,(select max(updated) from tasks t where actor=o.name AND ${history}) last,(select state from tasks t where actor=o.name AND ${history} order by state='Em execução' desc,updated desc limit 1) current FROM operators o ORDER BY rowid`,
        ),
        stmt("SELECT * FROM engine_config").first(),
        all(
          `SELECT t.rowid seq,t.*,EXISTS(SELECT 1 FROM tasks c WHERE c.run=t.run AND c.sender='NEXUS' AND c.mode='Assistida') distributed,l.inputs,l.outputs,l.model,l.charge,l.reserved,l.status FROM tasks t LEFT JOIN ledger l ON t.id=l.task WHERE ${history} AND (?='' OR t.actor=?) AND t.rowid<? ORDER BY t.rowid DESC LIMIT 40`,
          agent,
          agent,
          before,
        ),
        all(
          `SELECT x.*,t.actor,t.sender,t.kind,t.input_policy FROM transitions x JOIN tasks t ON t.id=x.task WHERE ${history} ORDER BY x.id DESC LIMIT 70`,
        ),
        all(
          lab
            ? "SELECT * FROM memory WHERE expires>? ORDER BY id DESC LIMIT 80"
            : "SELECT m.id,m.actor,m.source,m.created,m.expires, t.kind AS body, 'Registro técnico • fora do contexto' confidence FROM memory m JOIN tasks t ON m.source=t.id WHERE t.input_policy='live-v1' AND m.expires>? ORDER BY m.id DESC LIMIT 80",
          now,
        ),
        all("SELECT * FROM ledger ORDER BY created DESC LIMIT 60"),
        all(
          "SELECT actor,day,count(*) calls,sum(inputs) inputs,sum(outputs) outputs,sum(coalesce(charge,reserved)) amount,sum(coalesce(charge,reserved)*fx) brl FROM ledger WHERE month=? GROUP BY day,actor",
          month,
        ),
        all(
          "SELECT id,result,updated,mode,goal FROM tasks WHERE kind='Relatório' AND state='Concluída' AND input_policy=? ORDER BY updated DESC LIMIT 10",
          source,
        ),
        stmt(
          "SELECT status,created FROM ledger ORDER BY created DESC LIMIT 1",
        ).first<Row>(),
      ]);
    const upcoming = c.scheduled
      ? schedule(ops, now)
          .concat(schedule(ops, now + day))
          .filter((x) => x.due > now)
      : [];
    return ok({
      realOnly: !lab,
      ops: lab ? ops : ops.map((x) => ({ ...x, objective: null })),
      connectivity:
        authorized === undefined ? undefined : await readiness(e, authorized),
      config,
      tasks: lab
        ? tasks
        : tasks.map((t) => (t.input_policy === source ? t : archiveTask(t))),
      timeline: lab
        ? timeline
        : timeline.map((t) =>
            t.input_policy === source
              ? t
              : {
                  id: t.id,
                  at: t.at,
                  actor: t.actor,
                  state: t.state,
                  kind: "Histórico",
                  sender: "Arquivo",
                  reason: archive,
                },
          ),
      mem,
      usage,
      ledger,
      report,
      today,
      limits: l,
      upcoming,
      latest,
      diagnosis: !l.key
        ? "Desconectado"
        : !l.enabled
          ? "Desativado"
          : latest?.status || "Sem teste",
      control: lab
        ? c
        : { level: c.level, scheduled: c.scheduled, paused: c.paused },
    });
  }
  const { op, actor, id } = b;
  if (commands.includes(op))
    return manual(e, b, !!authorized, guidedReservation);
  if (!lab) {
    if (op === "create" && (b.mode !== "Local" || !plain(b.goal)))
      return reject("Use análise local ou Assistida com confirmação", 409);
    if (op === "remember")
      return reject("Memória livre fora do contexto operacional", 409);
    if (
      ["pause", "resume", "cancel", "approve", "deny", "retry"].includes(op) &&
      !(
        typeof id === "string" &&
        (await stmt(
          "SELECT 1 FROM tasks WHERE id=? AND input_policy='live-v1'",
          id,
        ).first())
      )
    )
      return reject(archive, 409);
  }
  const opRow = people.includes(actor)
    ? await stmt("SELECT * FROM operators WHERE name=?", actor).first<Row>()
    : null;
  let write: D1PreparedStatement;
  if (op === "create") {
    if (
      typeof id !== "string" ||
      (b.flow !== undefined && typeof b.flow !== "boolean") ||
      !opRow?.enabled ||
      !valid(b.goal) ||
      !["Local", "IA", "Web"].includes(b.mode) ||
      !Number.isInteger(b.priority) ||
      b.priority < 1 ||
      b.priority > 3 ||
      !/^[-0-9a-f]{36}$/.test(id) ||
      c.paused
    )
      return reject("Revise agente, mensagem e estado da pausa");
    if (
      (b.flow && actor !== "NEXUS") ||
      (!b.flow && b.mode === "Web" && !webActors.includes(actor))
    )
      return reject();
    if (
      b.flow &&
      (await stmt(
        "SELECT 1 FROM operators WHERE enabled=0 AND name IN ('NEXUS','ATLAS','MERCURY','TITAN','APOLLO','SENTINEL')",
      ).first())
    )
      return reject("Há agentes do fluxo desativados");
    const list = b.flow ? steps : [actor];
    const tasks = list.map((a, i) =>
      taskValues(
        {
          actor: a,
          mode: b.mode === "Web" && !webActors.includes(a) ? "IA" : b.mode,
          goal: b.goal,
          priority: b.priority,
          run: id,
          id: id + "-" + i,
          sender: i ? "NEXUS" : "Admin",
          parents: list.slice(0, i).map((_, j) => id + "-" + j),
          kind: b.flow
            ? i === 0
              ? "Plano"
              : i === 6
                ? "Relatório"
                : "Delegação"
            : "Chat",
        },
        c,
        e,
      ),
    );
    const existing = async () => {
      const rows = (
        await stmt(
          "SELECT id,actor,goal,kind,mode,priority,input_policy FROM tasks WHERE run=? ORDER BY id",
          id,
        ).all<Row>()
      ).results;
      if (!rows.length) return null;
      const matches =
        rows.length === tasks.length &&
        rows.every((row, i) =>
          Object.entries(row).every(
            ([key, value]) => (tasks[i] as Row)[key] === value,
          ),
        );
      return matches
        ? ok({ run: id, replayed: true })
        : reject("Identificador já usado em outra solicitação", 409);
    };
    const replay = await existing();
    if (replay) return replay;
    if (!(await limit("chat/" + today, 100)))
      return reject("Limite diário de solicitações", 429);
    const fields = columns
      .map((k) => "json_extract(j.value,'$." + k + "')")
      .join(",");
    const insert = await stmt(
      "INSERT INTO tasks(" +
        columns.join(",") +
        ") SELECT " +
        fields +
        " FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM tasks WHERE run=?) AND " +
        live,
      JSON.stringify(tasks),
      id,
    ).run();
    if (!insert.meta.changes)
      return (await existing()) ?? reject("Interrupção ativa", 409);
    return ok({ run: id });
  } else if (op === "tick") {
    if (c.paused) return reject("Interrupção ativa", 409);
    if (!(await limit("ticks/" + today, 250)))
      return reject("Limite diário", 429);
    return ok({ processed: await tick(e, false) });
  } else if (op === "operator" && opRow) {
    if (
      typeof b.enabled !== "boolean" ||
      !["", ...models].includes(b.model) ||
      !Number.isInteger(b.frequency) ||
      b.frequency < 1 ||
      b.frequency > 30 ||
      typeof b.times !== "string" ||
      (b.times &&
        (!b.times
          .split(",")
          .every((s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)) ||
          b.times.split(",").length > (actor === "NEXUS" ? 2 : 1) ||
          (b.times.includes(",") &&
            b.times.split(",")[0] >= b.times.split(",")[1]))) ||
      micro(b.cap) > l.daily
    )
      return reject("Confira horário e teto diário autorizado");
    write = stmt(
      "UPDATE operators SET enabled=?,model=?,frequency=?,times=?,cap=? WHERE name=?",
      +b.enabled,
      b.model,
      b.frequency,
      b.times,
      micro(b.cap),
      actor,
    );
  } else if (op === "budget") {
    const d = micro(b.daily),
      m = micro(b.monthly);
    if (
      d > l.daily ||
      m > l.monthly ||
      d > m ||
      !Number.isInteger(b.calls) ||
      b.calls < 0 ||
      b.calls > l.calls
    )
      return reject("Acima do teto do servidor");
    write = stmt(
      "UPDATE engine_config SET daily=?,monthly=?,calls=? WHERE id=1",
      d,
      m,
      b.calls,
    );
  } else if (op === "remember" && (opRow || actor === "*") && valid(b.body)) {
    write = stmt(
      "INSERT INTO memory(actor,body,source,confidence,created,expires) VALUES(?,?,'Proprietário','Informado',?,?)",
      actor,
      b.body,
      now,
      now + day * 90,
    );
  } else if (op === "revoke") write = stmt("DELETE FROM sessions");
  else if (
    ["pause", "resume", "cancel", "approve", "deny", "retry"].includes(op) &&
    typeof id === "string" &&
    /^[A-Za-z0-9:-]{1,90}$/.test(id) &&
    !risky(id)
  ) {
    const states: Row = {
      pause: "Pausada",
      resume: "Pendente",
      cancel: "Cancelada",
      approve: "Pendente",
      deny: "Cancelada",
      retry: "Pendente",
    };
    const from: Row = {
      pause: "('Pendente','Na fila')",
      resume: "('Pausada')",
      cancel: active,
      approve: "('Aguardando aprovação')",
      deny: "('Aguardando aprovação')",
      retry: "('Aguardando integração')",
    };
    write = stmt(
      "UPDATE tasks SET state=?,updated=?,error=NULL,approval=CASE WHEN ?='approve' THEN 1 ELSE approval END WHERE id=? AND mode IN ('Local','IA','Web') AND state IN " +
        from[op],
      states[op],
      now,
      op,
      id,
    );
  } else return reject();
  const summary =
    op === "budget"
      ? JSON.stringify([micro(b.daily), micro(b.monthly), b.calls])
      : op === "operator"
        ? JSON.stringify([
            actor,
            b.enabled,
            b.model,
            b.times,
            b.frequency,
            micro(b.cap),
          ])
        : op === "remember"
          ? actor
          : id || "";
  const [r] = await e.DB.batch([
    write,
    log("Admin", "Motor • " + op, "Solicitado", { summary }),
  ]);
  return r.meta.changes ? ok() : reject("Estado alterado ou indisponível", 409);
}

// An atomic conditional insert serializes concurrent reservations on the D1 primary.
// Uncertain calls stay reserved. A task can never be billed twice by this queue.
function reservation(guided: boolean, second = false, research = false) {
  return `INSERT OR IGNORE INTO ledger(task,run,actor,model,web,day,month,fx,reserved,status,created)
 SELECT ${second ? "?1||':2'" : "?1"},?2,?3,?4,?5,?6,?7,?8,?9,'Reserva v47',?10 FROM engine_config cfg
 JOIN operators o ON o.name=?3 JOIN tasks t ON t.id=?1 JOIN records c ON c.name='control'
 WHERE o.enabled AND t.owner=?11 AND t.state='Em execução' AND ${live}
 AND json_extract(c.value,'$.level')>=2 AND (json_extract(c.value,'$.level')<3 OR t.approval=1)
 AND (t.run NOT LIKE 'day-%' OR json_extract(c.value,'$.scheduled')=1)
 AND NOT EXISTS(SELECT 1 FROM ledger WHERE ${unresolved})
 AND (SELECT count(*) FROM ledger WHERE day=?6)<min(cfg.calls,?12)
 AND ?9+(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE day=?6)<=min(${research ? "?19" : "cfg.daily"},?13)
 AND ?9+(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE month=?7)<=min(cfg.monthly,?14)
 AND ?9+(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE day=?6 AND actor=?3)<=${research ? "?19" : "o.cap"}
 AND ?9+(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE run=?2)<=?15
 AND ?9+(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE day=?6 AND model=?4)<=?16
 AND (?5=0 OR ?9+(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE day=?6 AND web=1)<=?17)
 ${research ? `AND ?5=1 AND ?6=?20 AND ?19=1000000 AND json_extract(c.value,'$.scheduled')=0 AND NOT EXISTS (SELECT 1 FROM ledger WHERE day=?6 AND web=1 AND status LIKE '${webHold}%') AND t.mode='Pesquisa' AND t.kind LIKE 'web:%' AND t.actor IN ('ATLAS','MERCURY','TITAN')` : ""}
 ${guided ? `AND t.lease>?10 AND t.approval=1 AND ?9+(SELECT coalesce(sum(coalesce(charge,reserved)),0) FROM ledger WHERE task IN (?1,?1||':2'))<=?18` : ""}`;
}
export const reserveSQL = reservation(false);
const guidedReservation = (round: number, research = false) =>
  reservation(true, round === 2, research);

export async function tick(e: Runtime, cron: boolean) {
  const lab = laboratory(e),
    source = policy(e);
  const { stmt, get, load, put } = repo(e),
    now = Date.now(),
    c = await get("control"),
    today = clock(now).slice(0, 10),
    l = limits(e);
  if (cron && clock(now).endsWith("00:00"))
    await e.DB.batch([
      stmt("DELETE FROM sessions WHERE expiry<?", now),
      stmt(
        "DELETE FROM quota WHERE (k LIKE 'login/%' AND CAST(substr(k,7) as integer)<?) OR (k LIKE 'edit/%' AND CAST(substr(k,6) as integer)<?)",
        Math.floor(now / 600000) - 1,
        Math.floor(now / 60000) - 1,
      ),
    ]);
  if (c.paused) return null;
  if (cron && c.scheduled && (await get("scheduledDay")) !== today) {
    const ops = (await stmt("SELECT * FROM operators").all<Row>()).results,
      since = (await get("since")) || now;
    const list = schedule(ops, now).filter((s) => s.due >= since);
    const writes = list.map((s) =>
      enqueue(
        e,
        {
          ...s,
          sender: "Agenda",
          goal: profiles[s.actor][1],
          mode:
            lab && c.level >= 2
              ? l.search && webActors.includes(s.actor)
                ? "Web"
                : "IA"
              : "Local",
          parents: s.parents.filter((p: string) =>
            list.some((x) => x.id === p),
          ),
        },
        c,
      ),
    );
    await e.DB.batch([...writes, put("scheduledDay", today)]);
  }
  if (
    !(await stmt(
      "SELECT 1 FROM tasks WHERE state IN ('Pendente','Em execução','Na fila','Pausada','Aguardando integração','Aguardando aprovação') LIMIT 1",
    ).first())
  )
    return null;
  const token = crypto.randomUUID();
  await e.DB.batch([
    stmt(
      `UPDATE tasks SET state=CASE WHEN mode NOT IN ('Local','IA','Web') OR attempts>=3 OR EXISTS(SELECT 1 FROM ledger WHERE task=tasks.id) THEN 'Falhou' ELSE 'Pendente' END,error='Prazo de execução expirado',updated=?,owner=NULL WHERE input_policy='${source}' AND state='Em execução' AND lease<?`,
      now,
      now,
    ),
    stmt(
      `UPDATE tasks SET state='Cancelada',updated=?,error='Prazo ou dependência inválida' WHERE input_policy='${source}' AND state IN ${active} AND (deadline<? OR EXISTS(SELECT 1 FROM json_each(tasks.parents) p JOIN tasks d ON d.id=p.value WHERE d.state IN ('Cancelada','Falhou')))`,
      now,
      now,
    ),
    stmt(
      `UPDATE tasks SET state='Na fila',updated=? WHERE input_policy='${source}' AND state='Pendente' AND due<=? AND NOT EXISTS(SELECT 1 FROM json_each(tasks.parents) p LEFT JOIN tasks d ON d.id=p.value WHERE d.input_policy IS NOT '${source}' OR d.run!=tasks.run OR d.state IS NULL OR d.state!='Concluída')`,
      now,
      now,
    ),
  ]);
  const t = await stmt(
    `UPDATE tasks SET owner=?,lease=?,attempts=attempts+1,state='Em execução',updated=? WHERE id=(
 SELECT t.id FROM tasks t JOIN operators o ON t.actor=o.name WHERE o.enabled AND t.input_policy='${source}' AND t.mode IN ('Local','IA','Web') AND t.state='Na fila' AND ${live}
 AND (t.run NOT LIKE 'day-%' OR (SELECT json_extract(value,'$.scheduled')=1 FROM records WHERE name='control'))
 AND NOT EXISTS(SELECT 1 FROM tasks WHERE state='Em execução' AND (input_policy='${source}' OR lease>?)) ORDER BY priority DESC,due,t.rowid LIMIT 1) AND state='Na fila' RETURNING *`,
    token,
    now + 90000,
    now,
    now,
  ).first<Row>();
  if (!t) return null;
  const finish = (state: string, error: string) =>
    stmt(
      "UPDATE tasks SET state=?,error=?,updated=?,owner=NULL WHERE id=? AND owner=?",
      state,
      error,
      Date.now(),
      t.id,
      token,
    );
  const block = async (msg: string, state = "Aguardando integração") => {
    await finish(state, msg).run();
    return t.id;
  };
  let billed = false;
  try {
    const op = (await stmt(
      "SELECT * FROM operators WHERE name=?",
      t.actor,
    ).first<Row>())!;
    const context = (
      await stmt(
        "SELECT actor,result FROM tasks WHERE run=? AND input_policy=? AND state='Concluída' AND id IN (SELECT value FROM json_each(?)) ORDER BY due,rowid",
        t.run,
        source,
        t.parents,
      ).all<Row>()
    ).results.map((r) => ({ actor: r.actor, ...JSON.parse(r.result) }));
    if (context.length !== JSON.parse(t.parents).length)
      return block("Dependência não verificada");
    let result: Row,
      computed: Row = {},
      provenance: Row | undefined;
    if (lab) {
      const total = await stmt(
        "SELECT sum(coalesce(charge,reserved)) n FROM ledger WHERE month=?",
        today.slice(0, 7),
      ).first<number>("n");
      const tables = profiles[t.actor][2],
        data = await load([...tables, "Origem"]);
      provenance = e.lab!.agentContract(
        t.actor,
        data.Origem?.[0],
        (await shopStatus(e))?.at,
        context,
      );
      computed = e.lab!.local(t, data, context, {
        usd: (total || 0) / 1e6,
        level: c.level,
        cap: op.cap / 1e6,
        paused: c.paused,
      });
      result = {
        ...computed,
        provenance,
        sources: tables.map((table) => ({
          table,
          confidence: "Base histórica • revisar validade",
        })),
        origin: data.Origem?.[0]?.synthetic
          ? "Local • teste sintético"
          : "Local • base importada",
      };
    } else {
      if (t.mode !== "Local") return block("Modo legado isolado");
      const snapshot = await shopStatus(e);
      const catalog =
        ["NEXUS", "TITAN", "MERCURY", "APOLLO", "SENTINEL"].includes(t.actor) &&
        snapshot?.run;
      const items = catalog
        ? [
            {
              source: "Shopify",
              at: snapshot.at,
              status: snapshot.origin,
              ...snapshot.totals,
            },
          ]
        : [];
      result = {
        origin: "Verificação local • D1",
        operations: operationalBoundary(t.actor),
        observedAt: Date.now(),
        items,
        sources: [],
        answer:
          t.actor === "APOLLO"
            ? "Margem N/D. Custos entregues e receita efetiva sem comprovação."
            : t.actor === "TITAN"
              ? "Fornecedor não homologado. Frete e prazo N/D."
              : t.actor === "IRIS"
                ? "Pedidos não integrados. Atendimento externo indisponível."
                : catalog
                  ? "Retrato Shopify disponível para revisão. Quantidade de registros não comprova saldo ou vendas."
                  : "Sem evidências comerciais verificadas para este perfil. Análise indisponível.",
      };
    }
    const writes: D1PreparedStatement[] = [];
    if (t.mode !== "Local") {
      if (
        e.legacyLocked ||
        !l.key ||
        !l.enabled ||
        c.level < 2 ||
        !["2", "3"].includes(String(e.MAX_LEVEL)) ||
        c.level > Number(e.MAX_LEVEL)
      )
        return block("OpenAI desativada ou nível insuficiente");
      if (c.level === 3 && !t.approval)
        return block("Revisão obrigatória", "Aguardando aprovação");
      const model =
        (t.kind === "Relatório" && l.reportModel) || op.model || l.defaultModel;
      if (!models.includes(model)) return block("Modelo indisponível");
      const mem = (
        await stmt(
          "SELECT actor,body,confidence FROM (SELECT * FROM memory WHERE actor=? AND expires>? ORDER BY id DESC LIMIT 4) UNION ALL SELECT actor,body,confidence FROM (SELECT * FROM memory WHERE actor='*' AND expires>? ORDER BY id DESC LIMIT 2)",
          t.actor,
          now,
          now,
        ).all<Row>()
      ).results;
      const req = requestFor(
        t,
        model,
        l.output,
        {
          origem: provenance?.analysis.origin,
          limite: provenance?.restriction,
          ...computed,
        },
        context,
        mem,
      );
      if (req.web) return block(searchBlock);
      if (req.reserved > l.task)
        return block("Ferramenta ou teto por tarefa indisponível");
      const res = await stmt(
        reserveSQL,
        t.id,
        t.run,
        t.actor,
        model,
        +req.web,
        today,
        today.slice(0, 7),
        l.fx,
        req.reserved,
        now,
        token,
        l.calls,
        l.daily,
        l.monthly,
        l.run,
        l.model,
        l.web,
      ).run();
      if (!res.meta.changes)
        return block("Limite atingido, pausa ou permissão insuficiente");
      billed = true;
      const response = await respond(e.OPENAI_API_KEY!, req);
      const status =
        response.charge == null || response.charge > req.reserved
          ? billingBlock
          : response.error || "Conectado";
      writes.push(
        stmt(
          "UPDATE ledger SET charge=?,inputs=?,outputs=?,status=? WHERE task=?",
          response.charge ?? null,
          response.inputs || 0,
          response.outputs || 0,
          status,
          t.id,
        ),
      );
      if (response.error) {
        await e.DB.batch([
          ...writes,
          finish("Falhou", status),
          stmt(
            "INSERT INTO memory(actor,body,source,confidence,created,expires) VALUES(?,?,?,'Erro técnico',?,?)",
            t.actor,
            status,
            t.id,
            now,
            now + day,
          ),
        ]);
        return t.id;
      }
      result = {
        ...computed,
        provenance,
        answer: response.answer,
        sources: response.sources,
        origin: "OpenAI • " + model,
        referência: computed.answer,
      };
    }
    const end = Date.now();
    writes.push(
      stmt(
        "UPDATE tasks SET state='Concluída',result=?,updated=?,error=NULL,owner=NULL WHERE id=? AND owner=?",
        JSON.stringify(result),
        end,
        t.id,
        token,
      ),
    );
    const remember = (actor: string) =>
      stmt(
        "INSERT INTO memory(actor,body,source,confidence,created,expires) SELECT ?,?,?,?, ?,? WHERE EXISTS(SELECT 1 FROM tasks WHERE id=? AND state='Concluída')",
        actor,
        lab
          ? (t.goal + " • " + result.answer).slice(0, 1800)
          : "Verificação local • sem contexto automático",
        t.id,
        t.mode === "Local" ? "Análise local" : "IA • validar",
        end,
        end + 30 * day,
        t.id,
      );
    writes.push(remember(t.actor));
    if (lab && t.kind === "Relatório")
      writes.push(
        remember("*"),
        stmt(
          "INSERT OR IGNORE INTO approvals(title) VALUES(?)",
          "Revisar relatório • " + t.id,
        ),
      );
    await e.DB.batch(writes);
  } catch {
    if (!billed && t.attempts < 3) {
      await stmt(
        "UPDATE tasks SET state='Pendente',due=?,updated=?,error='Falha transitória',owner=NULL WHERE id=? AND owner=?",
        now + 30000 * t.attempts,
        Date.now(),
        t.id,
        token,
      ).run();
    } else
      await finish(
        "Falhou",
        billed ? "Consumo a conferir" : "Revise a base e a configuração",
      ).run();
  }
  return t.id;
}

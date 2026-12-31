// Pure daily report and alerts over a D1 snapshot. No cron, no outbound notice,
// no commercial inference. Production schedule stays off.
import { clock } from "../team.ts";

export type ControlSnap = {
  paused: boolean;
  scheduled: boolean;
  level: number;
  invalidControl?: boolean;
};
export type TaskSnap = {
  actor: string;
  state: string;
  deadline: number;
  lease: number;
};
export type LedgerSnap = {
  actor: string;
  day: string;
  charge: number | null;
  reserved: number;
};
export type OperatorSnap = { name: string; cap: number; enabled: boolean };
export type Snapshot = {
  now: number;
  control: ControlSnap;
  tasks: readonly TaskSnap[];
  ledger: readonly LedgerSnap[];
  operators: readonly OperatorSnap[];
  shopProducts: number | null;
  ordersIntegrated: boolean;
  c7Alerts?: readonly Alert[];
};

export type Alert = {
  code: string;
  actor: "NEXUS" | "SENTINEL" | "APOLLO";
  text: string;
};

const open = new Set([
  "Pendente",
  "Aguardando integração",
  "Aguardando aprovação",
  "Na fila",
  "Pausada",
  "Em execução",
]);

export function dailyReport(snap: Snapshot) {
  const day = clock(snap.now).slice(0, 10);
  const alerts: Alert[] = [];
  const push = (code: string, actor: Alert["actor"], text: string) =>
    alerts.push({ code, actor, text });

  if (snap.control.invalidControl)
    push("CONTROLE_INVALIDO", "SENTINEL", "Controle ilegível. Operação permanece pausada.");
  if (snap.control.scheduled)
    push("AGENDA_LIGADA", "NEXUS", "Agenda ligada. Produção deve permanecer com cron vazio.");
  if (snap.control.paused)
    push("PAUSA_ATIVA", "NEXUS", "Pausa global ativa.");
  if (!snap.ordersIntegrated)
    push("PEDIDOS_NAO_INTEGRADOS", "APOLLO", "Pedidos, receita e margem N/D.");
  if (snap.shopProducts === 0)
    push("CATALOGO_VAZIO", "SENTINEL", "Retrato sem produtos. Nenhum total comercial inferido.");
  if (snap.shopProducts === null)
    push("CATALOGO_ND", "SENTINEL", "Catálogo N/D. Sem retrato completo validado.");
  for (const alert of snap.c7Alerts ?? []) alerts.push(alert);

  let overdue = 0,
    failed = 0,
    waiting = 0;
  for (const t of snap.tasks) {
    if (t.state === "Falhou") failed++;
    if (t.state === "Aguardando aprovação") waiting++;
    if (
      open.has(t.state) &&
      (t.deadline <= snap.now || (t.state === "Em execução" && t.lease <= snap.now))
    )
      overdue++;
  }
  if (overdue)
    push("TAREFA_VENCIDA", "SENTINEL", "Há prazo ou trava vencida. Conferir recuperação.");
  if (failed)
    push("TAREFA_FALHOU", "SENTINEL", "Há falhas no histórico. Conferir a última decisão.");
  if (waiting)
    push("DECISAO_PENDENTE", "NEXUS", "Há decisão pendente do titular.");

  const spent = new Map<string, { estimate: number; held: number; pending: number }>();
  for (const row of snap.ledger) {
    if (row.day !== day) continue;
    const cur = spent.get(row.actor) ?? { estimate: 0, held: 0, pending: 0 };
    if (row.charge === null) {
      cur.held += row.reserved;
      cur.pending++;
    } else cur.estimate += row.charge;
    spent.set(row.actor, cur);
  }
  if ([...spent.values()].some((x) => x.pending))
    push("RESERVA_ABERTA", "APOLLO", "Reserva sem desfecho. Conciliar antes de repetir.");
  for (const op of snap.operators) {
    const cur = spent.get(op.name);
    if (cur && cur.estimate + cur.held >= op.cap)
      push("LIMITE_PERFIL", "APOLLO", "Limite do perfil " + op.name + " atingido ou zerado.");
  }

  return {
    day,
    timezone: "America/Sao_Paulo",
    cron: false,
    sent: false,
    commercial: {
      orders: null,
      revenueCents: null,
      marginCents: null,
      reason: "Pedidos não integrados · receita e margem N/D.",
    },
    control: snap.control,
    counts: {
      tasks: snap.tasks.length,
      overdue,
      failed,
      waiting,
      ledgerToday: snap.ledger.filter((r) => r.day === day).length,
    },
    alerts,
  };
}

type SqlDb = {
  prepare: (sql: string) => {
    get: (...args: unknown[]) => Record<string, unknown> | undefined;
    all: (...args: unknown[]) => Record<string, unknown>[];
  };
};

export function readSnapshot(db: SqlDb, now: number): Snapshot {
  const controlRaw = db
    .prepare("SELECT value FROM records WHERE name='control'")
    .get()?.value as string | undefined;
  let control: ControlSnap = {
    paused: true,
    scheduled: false,
    level: 1,
    invalidControl: true,
  };
  try {
    const c = controlRaw ? JSON.parse(controlRaw) : null;
    if (c && typeof c.paused === "boolean" && typeof c.scheduled === "boolean")
      control = {
        paused: c.paused,
        scheduled: c.scheduled,
        level: Number(c.level) || 1,
      };
  } catch {
    /* keep invalid */
  }
  const tasks = db
    .prepare("SELECT actor,state,deadline,lease FROM tasks")
    .all() as TaskSnap[];
  const ledger = db
    .prepare("SELECT actor,day,charge,reserved FROM ledger")
    .all() as LedgerSnap[];
  const operators = (
    db.prepare("SELECT name,cap,enabled FROM operators").all() as {
      name: string;
      cap: number;
      enabled: number;
    }[]
  ).map((o) => ({ name: o.name, cap: o.cap, enabled: o.enabled === 1 }));
  const active = Number(
    db.prepare("SELECT count(*) n FROM shop_active").get()?.n ?? 0,
  );
  const shop = Number(
    db.prepare("SELECT count(*) n FROM shop_rows WHERE kind='products'").get()
      ?.n ?? 0,
  );
  return {
    now,
    control,
    tasks,
    ledger,
    operators,
    shopProducts: active ? shop : null,
    ordersIntegrated: false,
    c7Alerts: readC7AlertsFromSql(db),
  };
}

function readC7AlertsFromSql(db: SqlDb): Alert[] {
  try {
    const rows = db
      .prepare(
        `SELECT s.sku, c.parse_ok, c.in_stock, c.alert
         FROM supplier_checks c
         JOIN supplier_skus s ON s.id=c.map_id
         WHERE c.checked_at=(SELECT max(checked_at) FROM supplier_checks x WHERE x.map_id=c.map_id)`,
      )
      .all();
    const alerts: Alert[] = [];
    for (const r of rows) {
      if (Number(r.parse_ok) !== 1)
        alerts.push({
          code: "C7_PARSE",
          actor: "SENTINEL",
          text: "Falha ao ler a página C7 de " + r.sku + ".",
        });
      else if (r.in_stock === 0 || r.in_stock === false)
        alerts.push({
          code: "C7_SEM_ESTOQUE",
          actor: "SENTINEL",
          text: "C7 sem estoque para " + r.sku + ".",
        });
      if (String(r.alert ?? "").split(",").includes("C7_CUSTO_SUBIU"))
        alerts.push({
          code: "C7_CUSTO_SUBIU",
          actor: "APOLLO",
          text: "Custo C7 de " + r.sku + " subiu mais de 5%. Recalcular margem.",
        });
    }
    return alerts;
  } catch {
    return [];
  }
}

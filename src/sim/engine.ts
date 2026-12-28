import {
  actions,
  fixture as f,
  findScenario,
  limits,
  projects,
  validRun,
  version,
  ownerOnly,
  type Action,
  type Actor,
  type Move,
} from "./fixtures.ts";
import { writer, rate, tax, summarize, type Line } from "./ledger.ts";
export type Order = {
  id: string;
  sku: string;
  qty: number;
  unit: number;
  discount: number;
  shipping: number;
  total: number;
  state: string;
  pay: string;
  captured: number;
  refunded: number;
  chargedBack: number;
  disputed: boolean;
  stock: string;
  supplier: string;
  delivery: string;
  tracking: string;
  expires: number;
  attempts: number;
  returned: string;
  sent: number;
  loss: number;
  recovered: number;
};
type Stock = {
  initial: number;
  available: number;
  reserved: number;
  committed: number;
  out: number;
  inspection: number;
  lost: number;
  returned: number;
};
export type Task = {
  id: string;
  event: string;
  actor: Actor;
  parent: string | null;
  version: string;
  answer: string;
  state: string;
};
export type Ticket = {
  id: string;
  event: string;
  order: string;
  kind: string;
  priority: string;
  answer: string;
  status: string;
};
export type Packet = {
  key: string;
  source: string;
  kind: Action;
  order: string;
  amount: number;
  attempt: number;
};
export type Command = {
  project: string;
  run: string;
  version: string;
  expected: number;
  packet: Packet;
};
export type RecordEvent = Command & {
  id: string;
  seq: number;
  hour: number;
  day: number;
  status: string;
  note: string;
  reviewer: string;
  nextHour: number;
};
export type Run = {
  project: string;
  run: string;
  scenario: string;
  version: string;
  seq: number;
  hour: number;
  cursor: number;
  paused: boolean;
  interrupted: boolean;
  nextHour: number;
  controls: number;
  dead: string[];
  stock: Stock;
  orders: Order[];
  events: RecordEvent[];
  lines: Line[];
  tasks: Task[];
  tickets: Ticket[];
  winner: string;
};
export function init(project: string, run: string, scenario: string): Run {
  const def = findScenario(scenario);
  if (!projects.includes(project) || !validRun(run) || !def)
    throw Error("Execução inválida");
  return {
    project,
    run,
    scenario,
    version,
    seq: 0,
    hour: 0,
    cursor: 0,
    paused: false,
    interrupted: false,
    nextHour: 0,
    controls: 0,
    dead: [],
    orders: [],
    events: [],
    lines: [],
    tasks: [],
    tickets: [],
    winner: "",
    stock: {
      initial: def.stock,
      available: def.stock,
      reserved: 0,
      committed: 0,
      out: 0,
      inspection: 0,
      lost: 0,
      returned: 0,
    },
  };
}
const tickets: Partial<Record<Action, [string, string]>> = {
  status: ["Situação", "Consulte a etapa registrada na simulação."],
  decline: ["Recusa", "A tentativa foi recusada. Nenhuma captura."],
  delay: ["Atraso", "A entrega de teste está atrasada. Sem nova previsão."],
  attempt: [
    "Entrega frustrada",
    "Uma tentativa foi registrada. Aguardando outra etapa.",
  ],
  wrong: ["Item incorreto", "Divergência registrada para revisão do retorno."],
  cancel: [
    "Cancelamento",
    "Verificar a etapa logística antes de encerrar o pedido.",
  ],
  return: ["Devolução", "Aguardar recebimento e inspeção."],
  damage: ["Reclamação", "Avaria registrada para análise."],
  incomplete: [
    "Remessa incompleta",
    "A diferença de quantidade precisa de revisão.",
  ],
  refund: ["Reembolso", "O saldo simulado foi devolvido."],
  part: ["Reembolso parcial", "O registro parcial preserva o saldo restante."],
  dispute: ["Contestação", "Movimentos de reembolso bloqueados até decisão."],
  lost: ["Extravio", "Perda registrada. Verificar reposição ou estorno."],
  reject: ["Fornecedor", "Confirmação recusada. Avaliar saldo pendente."],
};
const source = (k: Action) =>
  [
    "capture",
    "decline",
    "gateway",
    "pending",
    "mismatch",
    "invalid",
    "dispute",
  ].includes(k)
    ? "DEMO-GATEWAY"
    : ["confirm", "reject", "short", "quote", "contact"].includes(k)
      ? "DEMO-FAB-01"
      : [
            "transit",
            "deliver",
            "delay",
            "attempt",
            "lost",
            "early",
            "receive",
          ].includes(k)
        ? "DEMO-ROTA"
        : ownerOnly(k)
          ? "DEMO-TITULAR"
          : "DEMO-CENTRAL";
export const balance = (o: Order) => o.captured - o.refunded - o.chargedBack;
const baseTotal = (qty: number) => f.unit * qty - f.discount + f.shipping;
const make = (s: Run, m: Move): Command => {
  const def = findScenario(s.scenario)!,
    o = s.orders.find((o) => o.id === m.order),
    k = m.kind;
  const remaining = o ? balance(o) : 0;
  const amount =
    k === "capture"
      ? baseTotal(def.qty)
      : k === "mismatch"
        ? baseTotal(def.qty) + 1
        : k === "part"
          ? 1500
          : k === "over"
            ? remaining + 1
            : k === "refund" || k === "chargeback"
              ? remaining
              : k === "quote"
                ? f.cost + 300
                : k === "confirm"
                  ? f.cost
                  : 0;
  const prior = [...s.events]
    .reverse()
    .find(
      (e) =>
        e.packet.order === m.order &&
        (e.packet.kind === k ||
          (k === "capture" && e.packet.kind === "gateway") ||
          (k === "confirm" && e.packet.kind === "contact")),
    );
  const attempt = prior?.status === "Retentar" ? prior.packet.attempt + 1 : 1;
  const packet =
    m.repeat && prior
      ? { ...prior.packet }
      : {
          key: "DEMO-K" + (s.seq + 1) + "-" + m.order.slice(-1),
          source: source(k),
          order: m.order,
          kind: k,
          amount,
          attempt,
        };
  return { project: s.project, run: s.run, version, expected: s.seq, packet };
};
export const finished = (s: Run) =>
  s.cursor >= findScenario(s.scenario)!.moves.length || s.seq >= limits.events;
export function options(s: Run): Command[] {
  if (finished(s) || s.paused) return [];
  const def = findScenario(s.scenario)!,
    m = def.moves[s.cursor];
  if (s.scenario === "DEMO-RACE" && m.kind === "reserve") {
    return def.moves
      .filter(
        (x) =>
          x.kind === "reserve" &&
          !s.events.some(
            (e) => e.packet.kind === "reserve" && e.packet.order === x.order,
          ),
      )
      .map((m) => make(s, m));
  }
  return [make(s, m)];
}
export const control = (s: Run) =>
  make(s, { kind: s.paused ? "resume" : "pause", order: "DEMO-RUN" });
// Compare only plain JSON objects with the exact closed field set.
export function matches(value: unknown, spec: object) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== Object.keys(spec).length
  )
    return false;
  return Object.entries(spec).every(
    ([k, x]): boolean =>
      Object.hasOwn(value, k) &&
      (typeof x === "object"
        ? matches((value as Record<string, unknown>)[k], x)
        : (value as Record<string, unknown>)[k] === x),
  );
}
export function commandFor(e: RecordEvent): Command {
  const { project, run, version, expected, packet } = e;
  return { project, run, version, expected, packet };
}
export const replay = (s: Run, c: unknown) =>
  s.events.some((e) => matches(c, commandFor(e)));
class Refused extends Error {}
function requireState(ok: unknown, note = "Transição inválida") {
  if (!ok) throw new Refused(note);
}
function process(s: Run, e: RecordEvent) {
  const { order: id, kind: k, amount, attempt } = e.packet,
    stock = s.stock;
  const qty = findScenario(s.scenario)!.qty,
    post = writer(s.lines, e.id, id, e.day);
  if (k === "pause" || k === "resume") {
    s.controls++;
    s.paused = k === "pause";
    return;
  }
  if (k === "create") {
    requireState(!s.orders.some((o) => o.id === id));
    s.orders.push({
      id,
      sku: f.sku,
      qty,
      unit: f.unit,
      discount: f.discount,
      shipping: f.shipping,
      total: baseTotal(qty),
      state: "Criado",
      pay: "Sem captura",
      captured: 0,
      refunded: 0,
      chargedBack: 0,
      disputed: false,
      stock: "Livre",
      supplier: "Sem confirmação",
      delivery: "Não enviada",
      tracking: "",
      expires: 0,
      attempts: 0,
      returned: "Sem retorno",
      sent: 0,
      loss: 0,
      recovered: 0,
    });
    return;
  }
  const o = s.orders.find((v) => v.id === id)!;
  requireState(o);
  const release = () => {
    if (o.stock === "Reservado") {
      stock.reserved -= qty;
      stock.available += qty;
    } else if (o.stock === "Comprometido") {
      stock.committed -= qty;
      stock.available += qty;
    }
    o.expires = 0;
    o.stock = "Liberado";
  };
  const loss = () => {
    stock.lost += qty;
    o.loss += qty;
    o.stock = "Perdido";
    post("loss", qty * f.cost);
  };
  const dispatch = () => {
    requireState(o.state === "Separação" && o.stock === "Comprometido");
    stock.committed -= qty;
    stock.out += qty;
    o.sent++;
    o.stock = "Despachado";
    o.delivery = "Expedida";
    o.state = "Expedido";
    o.tracking = "DEMO-ROTA-" + id.slice(-1) + "-" + o.sent;
    post("purchase", qty * f.cost);
    post("freight", f.outbound);
  };
  if (s.interrupted && k === "confirm") throw new Refused("TITAN interrompido");
  switch (k) {
    case "wait":
      requireState(o.state === "Criado");
      o.state = "Aguarda pagamento";
      o.pay = "Pendente";
      break;
    case "pending":
      requireState(o.pay === "Pendente");
      break;
    case "gateway":
    case "contact":
      requireState(
        k === "gateway" ? o.pay === "Pendente" : o.stock === "Reservado",
      );
      if (attempt >= limits.attempts) {
        e.status = "Fila de falhas";
        s.dead.push(e.id);
        release();
        o.state = "Falha terminal";
        e.note = "Limite de tentativas • revisão pendente";
      } else {
        e.status = "Retentar";
        s.nextHour = s.hour + 2 ** attempt;
        e.note = "Sem resposta • nova janela na hora " + s.nextHour;
      }
      break;
    case "invalid":
      throw new Refused("Resposta incompleta do gateway");
    case "early":
      throw new Refused("Entrega fora de ordem");
    case "suspect":
      e.status = "Alerta";
      e.note = "Sinal sintético para revisão • sem inferência de fraude";
      break;
    case "decline":
      requireState(o.pay === "Pendente");
      o.pay = "Recusado";
      o.state = "Recusado";
      break;
    case "capture":
    case "mismatch":
      requireState(o.pay === "Pendente" && !o.captured);
      requireState(amount === o.total, "Divergência de valor");
      o.captured = amount;
      o.pay = "Capturado";
      o.state = "Pago";
      post("gross", o.unit * qty);
      post("discount", o.discount);
      post("shipping", o.shipping);
      post("capture", amount);
      post("tax", tax(amount));
      post("fees", rate(amount, f.feeBP));
      post("processing", f.processing);
      break;
    case "reserve":
      requireState(o.state === "Pago");
      if (stock.available < qty) {
        e.status = "Alerta";
        e.note = "Saldo insuficiente • estoque negativo impedido";
        o.state = "Sem estoque";
        break;
      }
      stock.available -= qty;
      stock.reserved += qty;
      o.stock = "Reservado";
      o.state = "Estoque reservado";
      o.expires = s.hour + 12;
      if (s.scenario === "DEMO-RACE") s.winner = o.id;
      break;
    case "expire":
      requireState(o.stock === "Reservado" && s.hour >= o.expires);
      release();
      o.state = "Reserva expirada";
      break;
    case "interrupt":
      s.interrupted = true;
      break;
    case "recover":
      requireState(s.interrupted);
      s.interrupted = false;
      break;
    case "confirm":
    case "quote":
    case "short":
    case "reject":
      requireState(o.stock === "Reservado" && s.hour < o.expires);
      if (k === "quote") {
        o.supplier = "Preço divergente";
        e.status = "Alerta";
        e.note = "Custo de origem alterado • confirmação bloqueada";
        break;
      }
      if (k !== "confirm") {
        release();
        o.supplier = k === "short" ? "Sem saldo" : "Recusou";
        o.state = "Fornecedor indisponível";
        break;
      }
      requireState(amount === f.cost);
      stock.reserved -= qty;
      stock.committed += qty;
      o.expires = 0;
      o.stock = "Comprometido";
      o.supplier = "Confirmou";
      o.state = "Fornecedor confirmado";
      break;
    case "pack":
      requireState(o.state === "Fornecedor confirmado");
      o.state = "Separação";
      o.delivery = "Em separação";
      break;
    case "fault":
      dispatch();
      throw new Refused("Falha parcial injetada • despacho revertido");
    case "ship":
      dispatch();
      break;
    case "transit":
      requireState(o.delivery === "Expedida");
      o.delivery = "Em trânsito";
      o.state = "Em trânsito";
      break;
    case "delay":
    case "attempt":
    case "deliver":
    case "lost":
      requireState(o.state === "Em trânsito" && o.stock === "Despachado");
      if (k === "delay") o.delivery = "Atrasada";
      if (k === "attempt") {
        o.attempts++;
        o.delivery = "Tentativa frustrada";
      }
      if (k === "deliver") {
        o.attempts++;
        o.delivery = "Entregue";
        o.state = "Entregue";
      }
      if (k === "lost") {
        stock.out -= qty;
        loss();
        o.delivery = "Extraviada";
        o.state = "Extravio";
      }
      break;
    case "replace":
      requireState(
        o.stock === "Perdido" && stock.available >= qty && balance(o) > 0,
      );
      stock.available -= qty;
      stock.reserved += qty;
      o.stock = "Reservado";
      o.expires = s.hour + 12;
      o.state = "Reposição";
      o.supplier = "A confirmar";
      o.delivery = "Aguardando reposição";
      break;
    case "cancel":
      if (o.stock === "Despachado") {
        o.state = "Retorno solicitado";
        o.returned = "Em retorno";
        o.delivery = "Retorno solicitado";
        break;
      }
      requireState(!["Perdido", "Liberado"].includes(o.stock));
      release();
      o.state = "Cancelado";
      o.delivery = "Cancelada";
      if (!o.captured) o.pay = "Cancelado";
      break;
    case "incomplete":
      requireState(o.state === "Entregue" && qty > 1);
      stock.out--;
      stock.lost++;
      o.loss++;
      o.state = actions[k];
      post("loss", f.cost);
      break;
    case "damage":
    case "wrong":
      requireState(o.state === "Entregue");
      o.state = actions[k];
      break;
    case "return":
      requireState(o.stock === "Despachado" && o.delivery === "Entregue");
      o.state = "Retorno solicitado";
      o.returned = "Em retorno";
      break;
    case "receive":
      requireState(o.returned === "Em retorno" && o.stock === "Despachado");
      stock.out -= qty;
      stock.inspection += qty;
      o.stock = "Em inspeção";
      o.returned = "Recebido";
      o.delivery = "Retornada";
      o.state = "Em inspeção";
      post("reverse", f.reverse);
      break;
    case "inspect":
    case "discard":
      requireState(o.stock === "Em inspeção" && o.returned === "Recebido");
      stock.inspection -= qty;
      o.state = "Devolvido";
      if (k === "discard") {
        loss();
        o.returned = "Danificado";
      } else {
        stock.available += qty;
        stock.returned += qty;
        o.recovered += qty;
        o.stock = "Reposto";
        o.returned = "Aprovado em inspeção";
        post("asset", f.cost * qty);
      }
      break;
    case "dispute":
      requireState(o.delivery === "Entregue" && balance(o) > 0);
      o.disputed = true;
      o.pay = "Em disputa";
      e.status = "Alerta";
      e.note = "Entrega contestada • reservar decisão";
      break;
    case "part":
    case "over":
    case "refund":
    case "chargeback": {
      const before = balance(o);
      requireState(
        o.disputed === (k === "chargeback") && amount > 0 && amount <= before,
        "Reembolso inválido ou saldo esgotado",
      );
      requireState(o.pay !== "Estornado" && o.captured > 0);
      if (k === "chargeback") {
        o.chargedBack += amount;
        o.disputed = false;
        o.pay = "Estornado";
        o.state = "Disputa encerrada";
        post("chargeback", amount);
      } else {
        o.refunded += amount;
        o.pay = balance(o) ? "Reembolso parcial" : "Reembolsado";
        if (!balance(o)) o.state = "Reembolsado";
        post("refund", amount);
      }
      post("tax", tax(balance(o)) - tax(before));
      break;
    }
    case "status":
      break;
  }
  const ticket = tickets[k];
  if (ticket)
    s.tickets.push({
      id: "DEMO-IRIS-" + e.seq,
      order: id,
      event: e.id,
      kind: ticket[0],
      priority: ["damage", "dispute", "lost", "wrong"].includes(k)
        ? "Alta"
        : "Normal",
      answer: ticket[1],
      status: "Fechado • sem envio",
    });
}
function collaborate(s: Run, e: RecordEvent) {
  let parent: string | null = s.tasks.at(-1)?.id ?? null;
  function task(actor: Actor, answer: string, state = "Concluída") {
    const id = "DEMO-T" + (s.tasks.length + 1);
    s.tasks.push({ id, parent, event: e.id, actor, answer, version, state });
    parent = id;
  }
  const { kind: k, order } = e.packet;
  const o = s.orders.find((o) => o.id === order);
  task("NEXUS", actions[k] + " • " + order);
  if (e.status === "Aplicado" && k === "create") {
    task("ATLAS", "Hipótese de organização doméstica • demanda desconhecida");
    task("PIXEL", "Referência visual local • desenho de organizador DEMO");
    task(
      "VISION",
      "Proposta de enquadramento superior em ilustração, sem vídeo ou envio",
    );
  }
  if (o) {
    if (
      [
        "reserve",
        "expire",
        "confirm",
        "cancel",
        "replace",
        "ship",
        "receive",
        "inspect",
        "discard",
        "lost",
        "short",
        "reject",
      ].includes(k)
    )
      task("MERCURY", o.stock + " • saldo livre " + s.stock.available);
    if (
      [
        "contact",
        "confirm",
        "quote",
        "short",
        "reject",
        "pack",
        "ship",
        "transit",
        "delay",
        "attempt",
        "lost",
        "interrupt",
        "recover",
      ].includes(k)
    )
      task(
        "TITAN",
        s.interrupted
          ? "Operação interrompida"
          : o.supplier + " • " + o.delivery,
        s.interrupted ? "Interrompida" : e.status,
      );
    if (
      s.lines.some((l) => l.event === e.id) ||
      [
        "pending",
        "wait",
        "decline",
        "gateway",
        "invalid",
        "mismatch",
        "dispute",
        "over",
      ].includes(k)
    )
      task("APOLLO", o.pay + " • saldo capturado " + balance(o) + " centavos");
    task("ORION", o.state + " • " + o.delivery);
    const t = s.tickets.find((v) => v.event === e.id);
    if (t) task("IRIS", t.id + " • " + t.answer);
  }
  task(
    "SENTINEL",
    e.note || "Conservação conferida • sem comunicação externa",
    e.status,
  );
}
export function pending(s: Run) {
  return s.orders.flatMap((o) => {
    if (o.disputed) return [o.id + " • contestação aberta"];
    if (o.state === actions.incomplete)
      return [o.id + " • remessa incompleta, conferir compensação parcial"];
    if (balance(o) > 0 && o.delivery !== "Entregue")
      return [o.id + " • saldo capturado sem entrega concluída"];
    return [];
  });
}
export function check(s: Run) {
  const i = s.stock;
  if (
    !Object.values(i).every((n) => Number.isSafeInteger(n) && n >= 0) ||
    i.initial !==
      i.available + i.reserved + i.committed + i.out + i.inspection + i.lost
  )
    throw Error("Inconsistência de estoque");
  for (const [field, label] of [
    ["reserved", "Reservado"],
    ["committed", "Comprometido"],
    ["out", "Despachado"],
    ["inspection", "Em inspeção"],
  ] as const) {
    if (
      i[field] !==
      s.orders.reduce(
        (n, o) =>
          n +
          (o.stock === label
            ? field === "out"
              ? o.sent * o.qty - o.loss - o.recovered
              : o.qty
            : 0),
        0,
      )
    )
      throw Error("Vínculo de inventário inválido");
  }
  if (
    i.lost !== s.orders.reduce((n, o) => n + o.loss, 0) ||
    i.returned !== s.orders.reduce((n, o) => n + o.recovered, 0)
  )
    throw Error("Saldo físico divergente");
  if (
    s.events.length !== s.seq ||
    s.seq > limits.events ||
    s.tasks.length > limits.events * 10 ||
    s.lines.length > limits.events * 8 ||
    s.tickets.length > limits.events
  )
    throw Error("Limite de registros");
  if (
    s.lines.some(
      (l) =>
        !s.orders.some((o) => o.id === l.order) ||
        !s.events.some((e) => e.id === l.event && e.packet.order === l.order),
    )
  )
    throw Error("Lançamento órfão");
  const verified: Line[] = [];
  for (const l of s.lines) {
    const event = s.events.find((e) => e.id === l.event)!;
    if (event.status !== "Aplicado")
      throw Error("Lançamento sem evento aplicado");
    writer(verified, l.event, l.order, event.day)(l.category, l.amount);
    if (!matches(l, verified.at(-1) ?? {}))
      throw Error("Contrapartida ou identidade divergente");
  }
  for (const o of s.orders) {
    const { sums, cash, profit, net } = summarize(s.lines, o.id);
    if (
      balance(o) < 0 ||
      o.captured > o.total ||
      sums.gross !== (o.captured ? o.unit * o.qty : 0) ||
      sums.discount !== (o.captured ? o.discount : 0) ||
      sums.shipping !== (o.captured ? o.shipping : 0) ||
      sums.fees !== rate(o.captured, f.feeBP) ||
      sums.processing !== (o.captured ? f.processing : 0) ||
      sums.freight !== o.sent * f.outbound ||
      sums.reverse !== (o.delivery === "Retornada" ? f.reverse : 0) ||
      sums.capture !== o.captured ||
      net !== balance(o) ||
      sums.tax !== tax(net) ||
      sums.refund !== o.refunded ||
      sums.chargeback !== o.chargedBack ||
      cash + sums.asset !== profit ||
      sums.purchase !== o.sent * o.qty * f.cost ||
      sums.loss !== o.loss * f.cost ||
      sums.asset !== o.recovered * f.cost
    )
      throw Error("Razão divergente");
  }
  return true;
}
export class Conflict extends Error {}
export function advance(s: Run, value: unknown, owner = false): Run {
  if (replay(s, value)) return s;
  const cmd = [...options(s), control(s)].find((c) => matches(value, c));
  if (s.version !== version || !cmd || finished(s))
    throw new Conflict("Origem, sequência, chave ou conteúdo inválido");
  const { kind: k, order } = cmd.packet;
  if (ownerOnly(k) && !owner)
    throw new Conflict("Decisão de titular necessária");
  const isControl = k === "pause" || k === "resume";
  if (isControl && s.controls >= limits.controls)
    throw new Conflict("Limite de controles");
  const o = s.orders.find((v) => v.id === order);
  const hour = isControl
    ? s.hour
    : Math.max(
        s.hour + (k === "delay" ? 48 : k === "transit" ? 24 : 1),
        s.nextHour,
        k === "expire" ? o!.expires : 0,
      );
  const e: RecordEvent = {
    ...cmd,
    seq: s.seq + 1,
    id: "DEMO-E" + (s.seq + 1),
    hour,
    day: 1 + Math.floor(hour / 24),
    reviewer: ownerOnly(k) ? "DEMO-TITULAR" : "DEMO-ADMIN",
    status: "Aplicado",
    note: "",
    nextHour: 0,
  };
  let next = structuredClone(s);
  next.hour = hour;
  if (!isControl) next.nextHour = 0;
  const prior = s.events.find((v) => v.packet.key === cmd.packet.key);
  try {
    if (prior) {
      requireState(
        matches(cmd.packet, prior.packet),
        "Chave duplicada com conteúdo divergente",
      );
      e.status = "Duplicado";
      e.note = "Repetição exata • nenhum efeito adicional";
    } else process(next, e);
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    next = structuredClone(s);
    next.hour = hour;
    e.status = "Rejeitado";
    e.note = err.message;
  }
  e.nextHour = next.nextHour;
  next.events.push(e);
  next.seq++;
  if (!isControl) next.cursor++;
  collaborate(next, e);
  check(next);
  return next;
}
export function report(s: Run) {
  check(s);
  return {
    label: "DEMO • empresa fictícia • sem efeitos reais",
    version,
    project: s.project,
    run: s.run,
    scenario: s.scenario,
    scenarioName: findScenario(s.scenario)!.name,
    currency: "BRL",
    unit: "centavos",
    date: "Relógio simulado em horas desde D1",
    fixture: f,
    summary: summarize(s.lines),
    stock: s.stock,
    orders: s.orders,
    tickets: s.tickets,
    dead: s.dead,
    events: s.events,
    tasks: s.tasks,
    complete: finished(s),
    pending: pending(s),
    paused: s.paused,
    winner: s.winner,
  };
}

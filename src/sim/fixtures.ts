// Closed synthetic vocabulary. No remote service, contact details or store identifiers.
export const version = "DEMO-009A.1";
export const projects = ["DEMO-LAB", "DEMO-ENSAIO"];
export const limits = {
  events: 64,
  controls: 16,
  rejections: 32,
  runs: 80,
  attempts: 3,
};
export const fixture = {
  sku: "DEMO-VAR-01",
  product: "Organizador ilustrado",
  unit: 5000,
  discount: 500,
  shipping: 500,
  supplier: "DEMO-FAB-01",
  cost: 1800,
  outbound: 700,
  reverse: 450,
  processing: 120,
  feeBP: 300,
  taxBP: 600,
  location: "DEMO-POLO-01",
  leadHours: 24,
  policy: "Inspeção antes de repor",
  reputation: "Sintética • 3 de 5",
};
export const actions = {
  create: "Criar pedido",
  wait: "Aguardar pagamento",
  pending: "Pagamento pendente",
  capture: "Capturar pagamento",
  decline: "Pagamento recusado",
  gateway: "Timeout no gateway",
  reserve: "Reservar estoque",
  expire: "Expirar reserva",
  confirm: "Confirmar fornecedor",
  reject: "Fornecedor recusou",
  short: "Falta no fornecedor",
  quote: "Preço divergente",
  contact: "Falha de comunicação",
  pack: "Separar",
  ship: "Expedir",
  transit: "Em trânsito",
  delay: "Atraso",
  attempt: "Entrega frustrada",
  deliver: "Entregar",
  cancel: "Cancelar",
  lost: "Extravio",
  damage: "Avaria",
  incomplete: "Remessa incompleta",
  wrong: "Objeto errado",
  return: "Solicitar devolução",
  receive: "Receber retorno",
  inspect: "Inspecionar e repor",
  discard: "Baixar dano",
  refund: "Reembolsar saldo",
  part: "Reembolso parcial",
  dispute: "Contestar entrega",
  chargeback: "Estornar disputa",
  replace: "Autorizar reposição",
  mismatch: "Valor divergente",
  suspect: "Sinal fictício",
  interrupt: "Interromper TITAN",
  recover: "Retomar TITAN",
  invalid: "Resposta inválida",
  fault: "Falha parcial",
  status: "Consultar situação",
  early: "Entrega antecipada inválida",
  over: "Excesso de reembolso",
  pause: "Pausar",
  resume: "Retomar",
};
export type Action = keyof typeof actions;
export const actors = [
  "NEXUS",
  "ATLAS",
  "MERCURY",
  "TITAN",
  "APOLLO",
  "ORION",
  "PIXEL",
  "VISION",
  "IRIS",
  "SENTINEL",
] as const;
export type Actor = (typeof actors)[number];
export type Move = { kind: Action; order: string; repeat?: true };
const orderA = "DEMO-PED-A",
  orderB = "DEMO-PED-B";
const steps = (...ks: Action[]): Move[] =>
  ks.map((kind) => ({ kind, order: orderA }));
const echo = (kind: Action): Move => ({ kind, order: orderA, repeat: true });
const open = steps("create", "wait"),
  paid = [...open, ...steps("capture")],
  held = [...paid, ...steps("reserve")],
  ready = [...held, ...steps("confirm", "pack")],
  sent = [...ready, ...steps("ship", "transit")],
  ok = [...sent, ...steps("deliver")];
const back = steps("return", "receive", "inspect", "refund");
const race = [
  ...paid,
  ...paid.map((m) => ({ ...m, order: orderB })),
  ...steps("reserve"),
  { kind: "reserve" as const, order: orderB },
];
function scenario(
  slug: string,
  name: string,
  moves: Move[],
  stock = 4,
  qty = 1,
) {
  return { id: "DEMO-" + slug, name, moves, stock, qty };
}
export const scenarios = [
  scenario("OK", "Entrega completa", [...ok, ...steps("status")]),
  scenario("DECLINE", "Pagamento recusado", [...open, ...steps("decline")]),
  scenario("CAPTURE", "Captura duplicada", [
    ...paid,
    echo("capture"),
    ...ok.slice(3),
  ]),
  scenario("EMPTY", "Estoque insuficiente", [...held, ...steps("refund")], 0),
  scenario("SUPPLIER", "Fornecedor indisponível", [
    ...held,
    ...steps("reject", "refund"),
  ]),
  scenario("DELAY", "Atraso e segunda tentativa", [
    ...sent,
    ...steps("delay", "attempt", "deliver"),
  ]),
  scenario("LOST", "Extravio com estorno", [
    ...sent,
    ...steps("lost", "refund"),
  ]),
  scenario("CANCEL", "Cancelamento antes do despacho", [
    ...ready,
    ...steps("cancel", "refund"),
  ]),
  scenario("RECALL", "Cancelamento em trânsito", [
    ...sent,
    ...steps("cancel", "receive", "inspect", "refund"),
  ]),
  scenario("RETURN", "Devolução integral", [...ok, ...back]),
  scenario("PART", "Reembolso parcial", [...ok, ...steps("part")], 4, 2),
  scenario("REPLAY", "Reembolso duplicado", [...ok, ...back, echo("refund")]),
  scenario("DAMAGE", "Avaria e baixa", [
    ...ok,
    ...steps("damage", "return", "receive", "discard", "refund"),
  ]),
  scenario("DISPUTE", "Disputa após parcial", [
    ...ok,
    ...steps("part", "dispute", "chargeback", "refund"),
  ]),
  scenario("AMOUNT", "Divergência financeira", [
    ...open,
    ...steps("mismatch", "capture"),
  ]),
  scenario("EVENT", "Despacho duplicado", [
    ...ready,
    ...steps("ship"),
    echo("ship"),
    ...steps("transit", "deliver"),
  ]),
  scenario("TIMEOUT", "Comunicação com nova tentativa", [
    ...held,
    ...steps("contact"),
    ...ok.slice(4),
  ]),
  scenario("STOP", "Interrupção do TITAN", [
    ...held,
    ...steps("interrupt", "confirm", "recover"),
    ...ok.slice(4),
  ]),
  scenario("RECOVER", "Recuperação após falha parcial", [
    ...ready,
    ...steps("fault"),
    ...ok.slice(6),
  ]),
  scenario("RACE", "Disputa pela última unidade", race, 1),
  scenario("EXPIRE", "Reserva expirada", [
    ...held,
    ...steps("expire", "refund"),
  ]),
  scenario("INVALID", "Resposta inválida e retomada", [
    ...open,
    ...steps("invalid"),
    ...ok.slice(2),
  ]),
  scenario("DLQ", "Tentativas esgotadas", [
    ...held,
    ...steps("contact", "contact", "contact"),
  ]),
  scenario("PENDING", "Pendente e timeout", [
    ...open,
    ...steps("pending", "gateway"),
    ...ok.slice(2),
  ]),
  scenario("VOID", "Cancelamento sem captura", [...open, ...steps("cancel")]),
  scenario("PRICE", "Preço do fornecedor mudou", [
    ...held,
    ...steps("quote", "cancel", "refund"),
  ]),
  scenario("SHORT", "Fornecedor sem saldo", [
    ...held,
    ...steps("short", "refund"),
  ]),
  scenario("WRONG", "Item incorreto", [...ok, ...steps("wrong"), ...back]),
  scenario(
    "INCOMPLETE",
    "Remessa incompleta",
    [...ok, ...steps("incomplete", "part")],
    4,
    2,
  ),
  scenario("REPLACE", "Extravio e reposição", [
    ...sent,
    ...steps(
      "lost",
      "replace",
      "confirm",
      "pack",
      "ship",
      "transit",
      "deliver",
    ),
  ]),
  scenario("ORDER", "Evento fora de ordem", [
    ...open,
    ...steps("early"),
    ...ok.slice(2),
  ]),
  scenario("ALERT", "Suspeita fictícia", [
    ...open,
    ...steps("suspect", "cancel"),
  ]),
  scenario("LIMIT", "Reembolso acima do saldo", [
    ...ok,
    ...steps("part", "over", "refund"),
  ]),
  scenario("FULL", "Entrada de duas unidades", ok, 4, 2),
  scenario("ZERO", "Sem pedidos", []),
];
export const findScenario = (id: string) => scenarios.find((x) => x.id === id);
export const ownerOnly = (k: Action) => k === "chargeback" || k === "replace";
export const runId = (n: number) => "DEMO-RUN-" + String(n).padStart(3, "0");
export const validRun = (id: string) =>
  typeof id === "string" &&
  /^DEMO-RUN-[0-9]{3}$/.test(id) &&
  +id.slice(-3) > 0 &&
  +id.slice(-3) <= limits.runs;

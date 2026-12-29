// Offline specification for a future reader of already observed events.
// Deliberately not imported by the Worker. No HTTP input and no side effects.
const graph = {
  captured: { reserve: "reserved", cancel: "cancelled" },
  reserved: { dispatch: "sent", cancel: "cancelled" },
  sent: { deliver: "delivered", return: "returning" },
  delivered: { return: "returning", settle: "closed" },
  returning: { inspect: "received" },
  received: { refund: "received", settle: "closed" },
  cancelled: { refund: "cancelled", settle: "closed" },
  held: {},
  closed: {},
} as const;
type Phase = keyof typeof graph;
export type Snapshot = {
  phase: Phase;
  sequence: number;
  captured: number;
  refunded: number;
  ticket: boolean;
  last: number;
};
export type Observation = {
  event:
    | "capture"
    | "reserve"
    | "dispatch"
    | "deliver"
    | "return"
    | "inspect"
    | "cancel"
    | "refund"
    | "settle"
    | "openCase"
    | "closeCase"
    | "incident";
  sequence: number;
  at: number;
  cents: number;
};
export function project(
  previous: Snapshot | null,
  input: Observation,
): Snapshot | null {
  if (
    !input ||
    Object.keys(input).sort().join(",") !== "at,cents,event,sequence" ||
    !Number.isSafeInteger(input.sequence) ||
    input.sequence !== (previous?.sequence ?? 0) + 1 ||
    !Number.isSafeInteger(input.at) ||
    input.at < (previous?.last ?? 1) ||
    !Number.isSafeInteger(input.cents) ||
    input.cents < 0 ||
    typeof input.event !== "string"
  )
    return null;
  const { event, cents, at: last, sequence } = input;
  if (!previous)
    return event === "capture" && cents > 0
      ? {
          phase: "captured",
          captured: cents,
          refunded: 0,
          ticket: false,
          sequence,
          last,
        }
      : null;
  if (
    !Object.hasOwn(graph, previous.phase) ||
    previous.phase === "held" ||
    previous.phase === "closed" ||
    (event !== "refund" && event !== "settle" && cents !== 0)
  )
    return null;
  const next = { ...previous, sequence, last };
  if (event === "incident") return { ...next, phase: "held" };
  if (event === "openCase" || event === "closeCase") {
    const ticket = event === "openCase";
    return previous.ticket === ticket ? null : { ...next, ticket };
  }
  const allowed: Partial<Record<string, Phase>> = graph[previous.phase];
  if (!Object.hasOwn(allowed, event)) return null;
  const remaining = previous.captured - previous.refunded;
  if (event === "refund" && (!cents || cents > remaining)) return null;
  if (
    event === "settle" &&
    (previous.ticket ||
      cents !== remaining ||
      (previous.phase === "cancelled" && remaining !== 0))
  )
    return null;
  return {
    ...next,
    phase: allowed[event]!,
    refunded: previous.refunded + (event === "refund" ? cents : 0),
  };
}

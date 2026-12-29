// Offline-only contract. No Worker import, transport, token, address, action queue or checkout.
// The harness consumes signed, normalized test observations, not vendor webhook bodies.
import { verifyWebhook } from "../shopify.ts";
export const gates = Object.freeze({
  post: false,
  sandbox: false,
  real: false,
  writer: false,
  fulfillmentOwner: "CJ_APP",
});
const phases = {
  capture: "risk",
  risk: "stock",
  stock: "quote",
  quote: "capital",
  capital: "receipt",
  receipt: "approval",
  approval: "paid",
  paid: "packed",
  packed: "shipped",
  shipped: "synced",
  synced: "delivered",
  delivered: "closed",
  closed: "settle",
  return: "inspect",
  inspect: "refund",
  refund: "settle",
  settle: "done",
} as const;
type Step = keyof typeof phases;
type State = {
  order: string;
  sku: string;
  qty: number;
  sequence: number;
  at: number;
  phase: Step | "done";
  captured: number;
  cost: number;
  reserved: number;
  paid: number;
  refunded: number;
  reverse: number;
  fees: number;
  payout: number | null;
  supplier: string | null;
  tracking: string | null;
  expires: number;
  netCash: number | null;
};
const amount = (v: unknown): v is number =>
  Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= 100000000;
const lab = (v: unknown): v is string =>
  typeof v === "string" && /^LAB-[A-Z]{1,6}-[1-9]\d{0,4}$/.test(v);
function requireEvent(v: unknown): asserts v {
  if (!v) throw Error("Evento de laboratório recusado");
}
export interface TestObservation {
  isSandbox: 1;
  order: string;
  sku: string;
  qty: number;
  sequence: number;
  at: number;
  id: string;
  type: Step;
  currency: "BRL";
  values: (number | string | boolean)[];
}
// Fields in values are positionally typed below. All totals are explicit cents in one currency.
function transition(old: State | undefined, x: TestObservation): State {
  const { order, sku, qty, sequence, at, type, values: a } = x;
  requireEvent(
    lab(order) &&
      lab(sku) &&
      lab(x.id) &&
      x.currency === "BRL" &&
      x.isSandbox === 1 &&
      Number.isSafeInteger(qty) &&
      qty > 0 &&
      qty <= 100 &&
      Number.isSafeInteger(at) &&
      at > 0 &&
      at >= (old?.at ?? 0) &&
      sequence === (old?.sequence ?? 0) + 1 &&
      Array.isArray(a) &&
      Object.hasOwn(phases, type) &&
      typeof type === "string",
  );
  const same = (...b: unknown[]) =>
    a.length === b.length && a.every((v, i) => v === b[i]);
  if (!old) {
    requireEvent(
      type === "capture" && a.length === 1 && amount(a[0]) && a[0] > 0,
    );
    return {
      order,
      sku,
      qty,
      sequence,
      at,
      phase: "risk",
      captured: a[0],
      cost: 0,
      reserved: 0,
      paid: 0,
      refunded: 0,
      reverse: 0,
      fees: 0,
      payout: null,
      supplier: null,
      tracking: null,
      expires: 0,
      netCash: null,
    };
  }
  requireEvent(
    old.sku === sku &&
      old.qty === qty &&
      old.order === order &&
      (old.phase === type ||
        (old.phase === "settle" && type === "return" && !old.refunded)),
  );
  const next = { ...old, sequence, at, phase: phases[type] };
  if (["quote", "capital", "receipt", "approval", "paid"].includes(type))
    requireEvent(old.expires > at);
  switch (type) {
    case "risk":
      requireEvent(same("cleared", true));
      break;
    case "stock":
      requireEvent(
        a.length === 3 &&
          a[0] === "CN" &&
          amount(a[1]) &&
          a[1] >= qty &&
          typeof a[2] === "number" &&
          Number.isSafeInteger(a[2]) &&
          a[2] > at &&
          a[2] <= at + 900000,
      );
      next.expires = a[2];
      break;
    case "quote": {
      // No postal value leaves the hypothetical authorized quote boundary.
      const [
        route,
        postalChecked,
        unit,
        freight,
        duties,
        other,
        stated,
        expires,
      ] = a;
      requireEvent(
        a.length === 8 &&
          route === "CN-BR" &&
          postalChecked === true &&
          amount(unit) &&
          unit > 0 &&
          amount(freight) &&
          amount(duties) &&
          amount(other) &&
          amount(stated) &&
          stated === unit * qty + freight + duties + other &&
          typeof expires === "number" &&
          Number.isSafeInteger(expires) &&
          expires > at &&
          expires <= at + 900000,
      );
      next.cost = stated;
      next.expires = Math.min(old.expires, expires);
      break;
    }
    case "capital":
      requireEvent(same(old.cost, true));
      next.reserved = old.cost;
      break;
    case "receipt":
      requireEvent(
        a.length === 3 &&
          a[0] === gates.fulfillmentOwner &&
          lab(a[1]) &&
          a[2] === old.reserved,
      );
      next.supplier = a[1];
      break;
    case "approval":
      requireEvent(same("owner", old.supplier, old.cost, true));
      break;
    case "paid":
      requireEvent(same(300, old.supplier, old.reserved));
      next.paid = old.reserved;
      next.reserved = 0;
      break;
    case "packed":
      requireEvent(same(400, old.supplier));
      break;
    case "shipped":
      requireEvent(
        a.length === 3 && a[0] === 500 && a[1] === old.supplier && lab(a[2]),
      );
      next.tracking = a[2];
      break;
    case "synced":
      requireEvent(same("readback", old.tracking));
      break;
    case "delivered":
      requireEvent(same(600, old.tracking, true));
      break;
    case "closed":
      requireEvent(same(700, old.supplier));
      break;
    case "return":
      requireEvent(same("authorized", old.supplier));
      break;
    case "inspect":
      requireEvent(a.length === 2 && a[0] === "received" && amount(a[1]));
      next.reverse = a[1];
      break;
    case "refund":
      requireEvent(
        a.length === 2 &&
          a[0] === "confirmed" &&
          amount(a[1]) &&
          a[1] > 0 &&
          a[1] <= old.captured,
      );
      next.refunded = a[1];
      break;
    case "settle": {
      const [fees, payout] = a;
      requireEvent(
        a.length === 2 &&
          amount(fees) &&
          typeof payout === "number" &&
          Number.isSafeInteger(payout) &&
          payout === old.captured - old.refunded - fees &&
          old.paid === old.cost &&
          !old.reserved,
      );
      next.fees = fees;
      next.payout = payout;
      next.netCash = payout - old.paid - old.reverse;
      break;
    }
    default:
      requireEvent(false);
  }
  return next;
}
export function offlineObserver(secret: string) {
  requireEvent(typeof secret === "string" && secret.length >= 32);
  const seen = new Map<string, string>(),
    orders = new Map<string, State>(),
    suppliers = new Map<string, string>();
  return {
    inspect: (order: string) => {
      const v = orders.get(order);
      return v ? { ...v } : null;
    },
    async accept(bytes: ArrayBuffer, signature: string) {
      requireEvent(
        bytes instanceof ArrayBuffer &&
          bytes.byteLength > 0 &&
          bytes.byteLength <= 2048 &&
          typeof signature === "string" &&
          /^[A-Za-z0-9+/]{43}=$/.test(signature),
      );
      const raw = bytes.slice(0);
      requireEvent(await verifyWebhook(raw, signature, secret));
      try {
        const text = new TextDecoder("utf-8", {
          fatal: true,
          ignoreBOM: true,
        }).decode(raw);
        const x = JSON.parse(text);
        requireEvent(
          Object.keys(x).sort().join(",") ===
            "at,currency,id,isSandbox,order,qty,sequence,sku,type,values" &&
            JSON.stringify(x) === text,
        );
        // No async boundary between duplicate detection and commit.
        if (seen.has(x.id)) {
          requireEvent(seen.get(x.id) === signature);
          return "replay";
        }
        requireEvent(seen.size < 1024);
        const next = transition(orders.get(x.order), x);
        if (next.supplier) {
          const previous = suppliers.get(next.supplier);
          requireEvent(!previous || previous === x.order);
          suppliers.set(next.supplier, x.order);
        }
        orders.set(x.order, next);
        seen.set(x.id, signature);
        return "accepted";
      } catch {
        throw Error("Evento de laboratório recusado");
      }
    },
  };
}

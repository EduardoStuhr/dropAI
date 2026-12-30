import { repo } from "../db.ts";
export type SignalBindings = {
  DB: D1Database;
  AGENT_ENV?: string;
  GUBO_FLOW_SHARE_ENABLED?: string;
};
// Opt-in, technical summary only. No provider identifier, SKU, region, price or tracking code.
export async function flowSignal(e: SignalBindings) {
  if (e.AGENT_ENV !== "qa" || e.GUBO_FLOW_SHARE_ENABLED !== "true") return null;
  const s = await repo(e).get("qa/gubo/flow-v1"),
    last = Array.isArray(s?.log) ? s.log.at(-1) : null;
  if (
    !last ||
    !["preview", "quote", "create", "poll"].includes(last.step) ||
    !Number.isSafeInteger(last.at) ||
    last.at <= 0 ||
    last.stage !== "OK" ||
    last.at > Date.now() ||
    last.at < Date.now() - 15 * 60000
  )
    return null;
  return {
    mode: "Gubo teste",
    at: last.at,
    check: last.step,
    commercialEvidence: false,
    orders: null,
    stock: null,
    deliveredCost: null,
    permission: false,
  };
}

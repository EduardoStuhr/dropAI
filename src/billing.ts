import type { Row } from "./core.ts";

// Responses Standard only. Explicit mode with no breakpoints means no cache
// writes. Neither store:false nor the configured project tier guarantees this.
export const billingBlock = "Fatura N/D · conciliação necessária";
export const searchBlock = "Pesquisa web suspensa · teto faturável N/D";
export const billingPolicy = () => ({
  service_tier: "default",
  prompt_cache_options: { mode: "explicit", ttl: "30m" },
});
export const intercepted = (e: {
  AGENT_ENV?: string;
  testTransport?: () => boolean;
  fixtureSearch?: typeof fetch;
}) =>
  (e.AGENT_ENV === "qa" || e.AGENT_ENV === "fixture") &&
  typeof e.testTransport === "function" &&
  e.testTransport() === true &&
  typeof e.fixtureSearch === "function" &&
  e.fixtureSearch !== fetch;

// No HTTP parameter, string binding or approval can substitute for a test transport.
export function requestPolicy(body: Row) {
  const opt = body.prompt_cache_options;
  return (
    body.service_tier === "default" &&
    opt?.mode === "explicit" &&
    opt.ttl === "30m" &&
    Object.keys(opt).length === 2 &&
    !("background" in body) &&
    !("prompt_cache_retention" in body) &&
    !JSON.stringify(body).includes('"prompt_cache_breakpoint":')
  );
}

// Only the documented zero-write, zero-read subset is accepted. A mismatch
// invalidates the estimate, even when the apparent total would be affordable.
export function verifiedUsage(v: Row, model: string) {
  const d = v?.usage?.input_tokens_details;
  const ttl = d?.cache_write_tokens_details;
  return (
    v?.service_tier === "default" &&
    v.model === model &&
    d?.cached_tokens === 0 &&
    d.cache_write_tokens === 0 &&
    ttl?.ttl_30m_tokens === 0 &&
    ttl.ttl_12h_tokens === 0 &&
    Number.isSafeInteger(v.usage.input_tokens) &&
    v.usage.input_tokens > 0 &&
    Number.isSafeInteger(v.usage.output_tokens) &&
    v.usage.output_tokens >= 0 &&
    v.usage.total_tokens === v.usage.input_tokens + v.usage.output_tokens
  );
}

// Integer nano-USD per token at long-context rates, rounded up to micros.
// Keep the entire 30m write stress case for web despite explicit-only mode.
// This is a hold, NOT a contractual provider cap.
export function webReserve(terra: boolean, output: number, actions: number) {
  return (
    Math.ceil(((1050000 * 250 + output * 750) * (terra ? 10 : 1)) / 1000) +
    actions * 10000
  );
}

// A lost settlement or a billing mismatch must survive a restart/day boundary.
// Previous versions' rows remain immutable. No reset via the application.
export const unresolved = "status='Reserva v47' OR status LIKE '%Fatura N/D%'";

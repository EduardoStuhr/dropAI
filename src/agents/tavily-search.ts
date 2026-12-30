// Single fixed transport. No caller URLs, inference, next page, or retry.
import type { Row } from "../core.ts";
import { uniqueObject } from "../access.ts";
const endpoint = "https://api.tavily.com/search";
export const timeout = 8000;
const cap = 65536;
export const reasons = [
  "OK",
  "EMPTY",
  "FILTERED",
  "TRANSPORT",
  "TIMEOUT",
  "REDIRECT",
  "HTTP",
  "HTTP_401",
  "HTTP_403",
  "HTTP_429",
  "HTTP_432",
  "MIME",
  "SIZE",
  "JSON",
  "RECEIPT",
  "CREDITS",
  "CREDIT_MISMATCH",
  "RECEIPT_REPLAY",
  "GUARD",
  "ERROR_ENVELOPE",
  "QUERY",
  "ANSWER",
  "AUTO_TYPE",
  "AUTO_DEPTH",
  "AUTO_FIELDS",
  "IMAGES",
  "RESPONSE_TIME",
  "RESULTS",
  "COUNT",
  "ROW",
  "ROW_URL",
  "ROW_CONTENT",
  "ROW_META",
  "RAW_CONTENT",
  "PENDING",
] as const;
export type Reason = (typeof reasons)[number];
class Fault extends Error {
  readonly code: Reason;
  constructor(code: Reason) {
    super("Tavily");
    this.code = code;
  }
}
function check(v: unknown, code: Reason): asserts v {
  if (!v) throw new Fault(code);
}
export const reasonOf = (x: unknown): Reason =>
  x instanceof Fault && reasons.includes(x.code) ? x.code : "TRANSPORT";
const record = (v: any) =>
  v !== null && typeof v === "object" && !Array.isArray(v);

export async function basic(send: typeof fetch, key: string, query: string) {
  const signal = AbortSignal.timeout(timeout);
  try {
    const r = await send(endpoint, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal,
      body: JSON.stringify({
        query,
        topic: "general",
        country: "brazil",
        search_depth: "basic",
        max_results: 10,
        auto_parameters: false,
        include_usage: true,
        include_answer: false,
        include_raw_content: false,
        include_images: false,
      }),
    });
    check(
      !r.redirected &&
        !r.headers.has("Location") &&
        (!r.url || r.url === endpoint) &&
        !(r.status >= 300 && r.status < 400),
      "REDIRECT",
    );
    check(
      r.status === 200,
      r.status === 401
        ? "HTTP_401"
        : r.status === 403
          ? "HTTP_403"
          : r.status === 429
            ? "HTTP_429"
            : r.status === 432
              ? "HTTP_432"
              : "HTTP",
    );
    check(
      /^application\/json(?:;|$)/i.test(r.headers.get("content-type") || "") &&
        r.body,
      "MIME",
    );
    check(Number(r.headers.get("content-length") || 0) <= cap, "SIZE");
    const reader = r.body.getReader(),
      buf = new Uint8Array(cap);
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        check(!signal.aborted, "TIMEOUT");
        if (done) break;
        check(size + value.length <= cap, "SIZE");
        buf.set(value, size);
        size += value.length;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    try {
      return uniqueObject(buf.subarray(0, size)) as Row;
    } catch {
      throw new Fault("JSON");
    }
  } catch (err) {
    if (
      signal.aborted ||
      (err instanceof DOMException && err.name === "TimeoutError")
    )
      throw new Fault("TIMEOUT");
    throw err;
  }
}

// Credit and request_id are reconciled BEFORE envelope validation so a rejected
// payload cannot turn a recorded charge into an unknown charge.
export function searchRows(v: Row, query: string): Row[] {
  check(
    record(v) && v.error == null && v.detail == null && v.errors == null,
    "ERROR_ENVELOPE",
  );
  check(v.query === query, "QUERY");
  check(v.answer == null || v.answer === "", "ANSWER");
  const auto = v.auto_parameters;
  if (auto != null) {
    check(record(auto), "AUTO_TYPE");
    check(
      !Object.hasOwn(auto, "search_depth") || auto.search_depth === "basic",
      "AUTO_DEPTH",
    );
    check(
      Object.keys(auto).every(
        (k) =>
          k === "search_depth" ||
          (k === "topic" && auto.topic === "general") ||
          (k === "country" && auto.country === "brazil"),
      ),
      "AUTO_FIELDS",
    );
  }
  check(
    v.images === undefined ||
      (Array.isArray(v.images) && v.images.length === 0),
    "IMAGES",
  );
  check(
    v.response_time === undefined ||
      (Number.isFinite(v.response_time) && v.response_time >= 0) ||
      // The OpenAPI schema's own example is a quoted decimal. Telemetry
      // only. Never coerce credits, amounts, or result scores.
      (typeof v.response_time === "string" &&
        /^\d{1,5}\.\d{1,6}$/.test(v.response_time)),
    "RESPONSE_TIME",
  );
  check(Array.isArray(v.results), "RESULTS");
  check(v.results.length <= 10, "COUNT");
  for (const x of v.results) {
    check(record(x), "ROW");
    check(typeof x.url === "string" && !!x.url, "ROW_URL");
    check(typeof x.content === "string", "ROW_CONTENT");
    check(
      (x.title === undefined || typeof x.title === "string") &&
        (x.score === undefined || Number.isFinite(x.score)),
      "ROW_META",
    );
    check(x.raw_content == null || x.raw_content === "", "RAW_CONTENT");
  }
  return v.results;
}

// The Responses tool ceiling is not a count of queries, citations, or billed
// searches. Never persist a tool id, a query, a page, or provider text here.
import type { Row } from "../core.ts";
import { ensure } from "./tools.ts";

export const batchCalls = 2;
export const webHold = "Pesquisa suspensa · ";
export function webMeter(v: Row) {
  let search = 0,
    open = 0,
    find = 0,
    other = 0;
  let invalid = false,
    duplicate = false;
  const ids = new Set<string>();
  for (const x of v.output) {
    if (x?.type !== "web_search_call") continue;
    if (typeof x.id !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(x.id))
      invalid = true;
    else if (ids.has(x.id)) duplicate = true;
    else ids.add(x.id);
    switch (x.action?.type) {
      case "search":
        search++;
        break;
      case "open_page":
        open++;
        break;
      case "find_in_page":
        find++;
        break;
      default:
        other++;
    }
  }
  const raw = v.tool_usage?.web_search?.num_requests;
  const absent = v.tool_usage == null;
  const billed: number | null =
    Number.isSafeInteger(raw) && raw >= 0 && raw <= 10000000 ? raw : null;
  const total = search + open + find + other;
  const mismatch = !absent && (billed == null || billed > search);
  const summary =
    "itens " +
    total +
    " · search " +
    search +
    " · open_page " +
    open +
    " · find_in_page " +
    find +
    " · outros " +
    other +
    " · faturáveis " +
    (billed ?? "N/D");
  return {
    total,
    search,
    billed,
    mismatch,
    other,
    invalid,
    duplicate,
    summary,
  };
}

export function validateBatch(v: Row) {
  const m = webMeter(v);
  const prefix = "R1 · pesquisa · ";
  ensure(
    m.total >= 1 &&
      m.total <= batchCalls &&
      m.search >= 1 &&
      v.output[0]?.action?.type === "search" &&
      v.output[0]?.type === "web_search_call" &&
      v.output.at(-1)?.type === "message" &&
      !m.other &&
      !m.invalid,
    prefix + "Ações web incompatíveis",
  );
  ensure(!m.duplicate, prefix + "Ação web duplicada");
  ensure(!m.mismatch, prefix + "Contagem financeira incompatível");
}

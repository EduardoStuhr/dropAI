// An index hit can nominate a route for review, never grant access to it.
import { publicPage } from "./index-evidence.ts";
import { exact } from "./contracts.ts";
import { researchTopic } from "./research.ts";
import type { Row } from "../core.ts";
export type Identity = Readonly<{ origin: string; entity: string }>;
export type Grant = Identity &
  Readonly<{
    id: string;
    path: "/" | "/catalogo" | "/produtos" | "/atacado";
    method: "GET";
    permission: "AUTOMATED_PUBLIC_READ";
    cost: 0;
    proof: string;
    reviewed: string;
    until: string;
    topics: readonly string[];
  }>;

// Compliance record supplied by the operator. Never fetched or used as product evidence.
export const refusal = {
  domain: "dropdrop.com.br",
  checked: "2026-12-30",
  reason: "NO_GO_CUSTO_PERMISSAO",
  terms: "https://dropdrop.com.br/termo",
  clauses: ["04", "10"],
  plans: "https://hub.dropdrop.com.br/plans",
} as const;
function denied(host: string) {
  return host === refusal.domain || host.endsWith("." + refusal.domain);
}
// Operator exclusions (30 Dec). A label match may exclude, never grant access.
const softwareHost = (host: string) =>
  /(?:^|[.-])(?:afflux|hoxus|saas|erp|software)(?:[.-]|$)/i.test(host);
// Operator notes on customization only. These links are citations, never grants.
const minimums = [
  {
    host: "argecobag.com.br",
    paths: ["/", "/ecobags-para-lojas"],
    units: 30,
    basis: "para personalização",
  },
  {
    host: "lsconfex.com.br",
    paths: ["/ecobags-personalizadas.html"],
    units: 20,
    basis: "por modelo/cor",
  },
  {
    host: "bagpacks.com.br",
    paths: ["/ecobags"],
    units: 100,
    basis: "para personalização (FAQ)",
  },
];
export function minimumObservation(batch: string, url: string) {
  if (batch !== "produtos-pod") return null;
  // Called after projectEvidence validates the exact stored URL.
  const match = minimums.find((x) =>
    x.paths.some(
      (path) =>
        url === "https://" + x.host + path ||
        url === "https://www." + x.host + path,
    ),
  );
  if (!match) return null;
  return {
    method: "Conferência manual do operador",
    date: "2026-12-30",
    url: "https://www." + match.host + "/",
    scope: "Personalização de ecobags",
    units: match.units,
    basis: match.basis,
    unitSupply: null,
    directDispatch: null,
  };
}
export const excluded = (triage: string) =>
  [
    "NO_GO_CUSTO_PERMISSAO",
    "NO_GO_SOFTWARE",
    "REFERENCIA_EDITORIAL",
    "BLOQUEADO_LOTE_MINIMO",
  ].includes(triage);
export function screening(s: Row) {
  const u = new URL(s.url);
  if (denied(u.hostname)) return "NO_GO_CUSTO_PERMISSAO";
  if (softwareHost(u.hostname) || s.tags.includes("software"))
    return "NO_GO_SOFTWARE";
  if (s.tags.includes("editorial")) return "REFERENCIA_EDITORIAL";
  if (
    /(?:^|[\/.\-])(blog|lista|guia|melhores|artigo|post|fornecedores)(?:$|[\/.\-])/i.test(
      u.pathname,
    )
  )
    return "REFERENCIA_EDITORIAL";
  if (
    s.tags.includes("integration") ||
    /^\/(documentacao|integracoes|docs)(\/|$)/.test(u.pathname)
  )
    return "REVISAR_API";
  if (
    s.sku ||
    s.tags.includes("catalog") ||
    /^\/(catalogo|produtos|atacado)(\/|$)/.test(u.pathname)
  )
    return "REVISAR_CATALOGO";
  return "SEM_VINCULO";
}
export function grantFor(
  map: readonly Grant[],
  url: string,
  topic: string,
  now = Date.now(),
) {
  if (
    !["ATLAS", "MERCURY"].includes(researchTopic(topic)?.actor ?? "") ||
    publicPage(url) !== url
  )
    return null;
  const u = new URL(url);
  if (denied(u.hostname) || softwareHost(u.hostname)) return null;
  const hits = map.filter(
    (g) => g.origin === u.origin && g.path === u.pathname,
  );
  if (hits.length !== 1) return null;
  const g = hits[0];
  if (
    !exact(g, [
      "origin",
      "entity",
      "id",
      "path",
      "permission",
      "proof",
      "method",
      "cost",
      "topics",
      "reviewed",
      "until",
    ]) ||
    typeof g.id !== "string" ||
    typeof g.proof !== "string" ||
    typeof g.entity !== "string" ||
    !Array.isArray(g.topics) ||
    !/^[a-z][a-z0-9-]{2,48}$/.test(g.id) ||
    map.filter((x) => x.id === g.id).length !== 1 ||
    !["/", "/catalogo", "/produtos", "/atacado"].includes(g.path) ||
    !g.topics.includes(topic) ||
    g.method !== "GET" ||
    g.permission !== "AUTOMATED_PUBLIC_READ" ||
    g.cost !== 0 ||
    !/^[\p{L}0-9][\p{L}0-9 .&-]{1,63}$/u.test(g.entity) ||
    !g.proof.startsWith(g.origin + "/") ||
    !/^\/[a-z][a-z0-9/-]{1,94}$/.test(g.proof.slice(g.origin.length)) ||
    g.proof === url
  )
    return null;
  const times = [g.reviewed, g.until].map((t) => Date.parse(t));
  if (
    !times.every(
      (t, i) =>
        Number.isFinite(t) &&
        new Date(t).toISOString() === [g.reviewed, g.until][i],
    ) ||
    times[0] > now ||
    times[1] <= now ||
    times[1] - times[0] > 30 * 86400000
  )
    return null;
  return g;
}

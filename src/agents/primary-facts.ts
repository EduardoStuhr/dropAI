// Identity comes from the reviewed policy only. Never resolve a link, JSON-LD context or @id.
import { uniqueObject } from "../access.ts";
import type { Row } from "../core.ts";
import { ensure, exact } from "./contracts.ts";
import { skuOk } from "./index-evidence.ts";
import type { Identity } from "./primary-policy.ts";

// Receita Federal: ASCII - 48 for the first 12 positions, including letters.
// A correct check digit does not establish registration or dispatch country.
export function cnpj(s: unknown) {
  if (
    typeof s !== "string" ||
    !/^([A-Z0-9]{12}\d{2}|[A-Z0-9]{2}\.[A-Z0-9]{3}\.[A-Z0-9]{3}\/[A-Z0-9]{4}-\d{2})$/.test(
      s,
    )
  )
    return null;
  const n = s.replace(/[.\/-]/g, "");
  if (/^(.)\1{11}/.test(n)) return null;
  for (const end of [12, 13]) {
    let sum = 0;
    for (let i = 0; i < end; i++)
      sum += (n.charCodeAt(i) - 48) * (2 + ((end - 1 - i) % 8));
    const remainder = sum % 11;
    if ((remainder < 2 ? 0 : 11 - remainder) !== Number(n[end])) return null;
  }
  return n;
}
const tokens = {
  dropshipping: /\bdrop\s?shipping\b/i,
  catalogo: /\bcat[aá]logo\b/i,
  estoque: /\bestoque\b/i,
  despacho: /\b(?:envio|despacho|expedição) nacional\b/i,
  frete: /\bfrete\b/i,
  prazo: /\bprazo\b/i,
  trocas: /\b(?:trocas?|devolu(?:ção|ções))\b/i,
};
function organization(x: Row, source: Identity) {
  return (
    x?.["@type"] === "Organization" &&
    x.url === source.origin + "/" &&
    x.name === source.entity &&
    !Object.hasOwn(x, "@context")
  );
}
const safeSKU = (s: unknown): s is string =>
  typeof s === "string" &&
  skuOk(s) &&
  /^[A-Z]{2,6}-[A-Z0-9]{1,6}(-[A-Z0-9]{1,6})?$/.test(s);
function item(p: Row, source: Identity) {
  const o = p.offers;
  if (
    !safeSKU(p.sku) ||
    o?.["@type"] !== "Offer" ||
    Object.hasOwn(o, "@context") ||
    !organization(o.seller, source) ||
    (o.sku !== undefined && o.sku !== p.sku) ||
    o.priceCurrency !== "BRL" ||
    typeof o.price !== "string" ||
    !/^(0|[1-9]\d{0,4})\.\d\d$/.test(o.price) ||
    o.price === "0.00" ||
    o.priceValidUntil !== undefined ||
    o.validThrough !== undefined ||
    o.priceSpecification !== undefined
  )
    return null;
  return {
    sku: p.sku,
    cents: Number(o.price.replace(".", "")),
    availability:
      o.availability === "https://schema.org/InStock"
        ? "InStock"
        : o.availability === "https://schema.org/OutOfStock"
          ? "OutOfStock"
          : null,
  };
}
// Only closed, bounded projections can leave the parser or be read back.
export function checked(x: Row) {
  ensure(
    exact(x, ["mentions", "tax", "identity", "listing", "ambiguous"]) &&
      Array.isArray(x.mentions) &&
      x.mentions.length <= 7 &&
      x.mentions.every(
        (m: unknown) => typeof m === "string" && Object.hasOwn(tokens, m),
      ) &&
      typeof x.identity === "boolean" &&
      typeof x.ambiguous === "boolean" &&
      (x.tax === null ||
        (x.identity && typeof x.tax === "string" && cnpj(x.tax) === x.tax)),
  );
  const a = x.listing;
  ensure(
    a === null ||
      (!x.ambiguous &&
        exact(a, ["sku", "cents", "availability"]) &&
        safeSKU(a.sku) &&
        Number.isInteger(a.cents) &&
        a.cents > 0 &&
        a.cents <= 9999999 &&
        [null, "InStock", "OutOfStock"].includes(a.availability)),
  );
  return x;
}
export function extract(
  mentions: Set<string>,
  blocks: string[],
  source: Identity,
) {
  let identity = false,
    ambiguous = false,
    count = 0;
  const ids = new Set<string>();
  let listing: ReturnType<typeof item> = null;
  for (const text of blocks) {
    let doc: Row;
    try {
      doc = uniqueObject(new TextEncoder().encode(text));
    } catch {
      ambiguous = true;
      continue;
    }
    if (
      !["https://schema.org", "https://schema.org/"].includes(doc["@context"])
    )
      continue;
    const { "@context": _, ...node } = doc;
    const nodes = node["@graph"] ?? [node];
    ensure(Array.isArray(nodes) && nodes.length <= 64);
    for (const n of nodes) {
      if (!n || Object.hasOwn(n, "@context")) continue;
      if (organization(n, source)) {
        identity = true;
        const id = cnpj(n.taxID);
        if (id) ids.add(id);
        else if (n.taxID !== undefined) ambiguous = true;
      }
      if (n["@type"] === "Product") {
        count++;
        listing = item(n, source);
        if (listing && n.offers.seller.taxID !== undefined) {
          const id = cnpj(n.offers.seller.taxID);
          if (id) ids.add(id);
          else ambiguous = true;
          identity = true;
        }
      }
    }
  }
  ambiguous ||= ids.size > 1 || count > 1;
  return checked({
    mentions: [...mentions],
    identity,
    ambiguous,
    tax: ambiguous ? null : ([...ids][0] ?? null),
    listing: ambiguous ? null : listing,
  });
}
export function restricted(value: string) {
  return /(?:none|noindex|nosnippet|noarchive|noai|noimageai|notrain|unavailable_after|max-snippet|no-store)/i.test(
    value,
  );
}
export async function parsePage(html: string, source: Identity) {
  const mentions = new Set<string>(),
    blocks: string[] = [];
  let denied = false,
    body = false,
    block = "",
    ld = false,
    hidden = 0;
  // No DOM execution, forms, text storage, JSON-LD expansion or model prompt.
  const parsed = new HTMLRewriter()
    .on("meta", {
      element(el) {
        if (
          /^(robots|.*bot|dropaireader)$/i.test(
            (el.getAttribute("name") ?? "").trim(),
          ) &&
          restricted(el.getAttribute("content") ?? "")
        )
          denied = true;
        if (el.getAttribute("http-equiv")?.trim().toLowerCase() === "refresh")
          denied = true;
      },
    })
    .on("script", {
      element(el) {
        ld =
          hidden === 0 &&
          el.getAttribute("type")?.trim().toLowerCase() ===
            "application/ld+json" &&
          !el.hasAttribute("src");
        hidden++;
        block = "";
        el.onEndTag(() => {
          hidden--;
          if (ld) {
            ensure(blocks.length < 16);
            blocks.push(block);
          }
          ld = false;
        });
      },
      text(t) {
        if (ld) {
          block += t.text;
          ensure(block.length <= 65536);
        }
      },
    })
    .on("style,template,form,noscript,textarea,svg,div[hidden],span[hidden]", {
      element(el) {
        hidden++;
        el.onEndTag(() => {
          hidden--;
        });
      },
    })
    .on("body", {
      element() {
        body = true;
      },
      text(t) {
        if (hidden) return;
        for (const [key, re] of Object.entries(tokens))
          if (re.test(t.text)) mentions.add(key);
      },
    })
    .transform(
      new Response(html, {
        headers: { "Content-Type": "text/html;charset=UTF-8" },
      }),
    );
  await parsed.body!.pipeTo(new WritableStream({ write() {} }));
  ensure(body && !denied && !ld);
  return extract(mentions, blocks, source);
}

export function routeFacts(f: Row) {
  const x = checked(f),
    has = (k: string) => x.mentions.includes(k);
  return {
    MERCURY: {
      listing: x.listing,
      variantConfirmed: false,
      catalogMention: has("catalogo"),
    },
    TITAN: {
      dispatchMention: has("despacho"),
      stockMention: has("estoque"),
      freightMention: has("frete"),
      deadlineMention: has("prazo"),
      supplierConfirmed: false,
      national: null,
      stock: null,
      freight: null,
      cep: null,
      sla: null,
    },
    IRIS: { returnsMention: has("trocas"), policy: null },
    SENTINEL: {
      identityDeclared: x.identity,
      cnpj: x.tax,
      registration: null,
      ambiguous: x.ambiguous,
      verdict: "sem_prova",
    },
    APOLLO: {
      acquisition: null,
      landed: null,
      margin: null,
      comparable: false,
    },
    NEXUS: {
      shortlisted: false,
      finalist: false,
      next: x.ambiguous
        ? "Resolver conflito de identidade ou oferta"
        : !x.identity
          ? "Validar identidade e catálogo oficial"
          : !x.listing
            ? "Obter SKU e variante em catálogo autorizado"
            : "Confirmar a variante, aquisição, despacho, estoque, cotação por CEP, prazo e devolução",
    },
    mentions: x.mentions,
  };
}

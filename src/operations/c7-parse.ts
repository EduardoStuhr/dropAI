// Parse C7 product HTML or the public JSON the product page itself loads.
// Fail soft: missing fields return parseOk false instead of throwing.
import { C7_PRODUCT_URL, c7Slug } from "./c7-catalog.ts";

export type C7Offer = {
  parseOk: boolean;
  source: "html" | "json" | "none";
  slug: string | null;
  sku: string | null;
  priceCents: number | null;
  dropshipPriceCents: number | null;
  inStock: boolean | null;
  stockUnits: number | null;
  stockControlled: boolean | null;
  reason: string;
};

const empty = (reason: string, slug: string | null = null): C7Offer => ({
  parseOk: false,
  source: "none",
  slug,
  sku: null,
  priceCents: null,
  dropshipPriceCents: null,
  inStock: null,
  stockUnits: null,
  stockControlled: null,
  reason,
});

const reaisToCents = (n: unknown): number | null => {
  if (typeof n === "string") {
    const s = n.trim().replace(/\./g, "").replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(s) && !/^\d+\.\d{1,2}$/.test(n.trim()))
      return null;
    n = Number(String(n).trim().replace(",", "."));
  }
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100000)
    return null;
  return Math.round(n * 100);
};

const moneyFromText = (raw: string): number | null => {
  const m = raw.replace(/\s/g, "").match(/R\$(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})/);
  if (!m) return null;
  return Number(m[1].replace(/\./g, "") + m[2]);
};

function stockFromFlags(
  active: unknown,
  manageStock: unknown,
  stock: unknown,
): {
  inStock: boolean | null;
  stockUnits: number | null;
  stockControlled: boolean | null;
} {
  const units =
    typeof stock === "number" && Number.isSafeInteger(stock) ? stock : null;
  const controlled =
    typeof manageStock === "boolean" ? manageStock : null;
  if (active === false)
    return { inStock: false, stockUnits: units, stockControlled: controlled };
  if (manageStock === false)
    return {
      inStock: active !== false,
      stockUnits: units,
      stockControlled: false,
    };
  if (units === null)
    return { inStock: null, stockUnits: null, stockControlled: controlled };
  return { inStock: units > 0, stockUnits: units, stockControlled: controlled };
}

function dropshipFromVariants(
  variants: unknown,
  fallback: number | null,
): number | null {
  if (!Array.isArray(variants) || !variants.length) return fallback;
  const labeled = variants.find((v) => {
    if (!v || typeof v !== "object") return false;
    const row = v as Record<string, unknown>;
    return (
      /dropshipping/i.test(String(row.tier ?? "")) ||
      /dropshipping/i.test(String(row.value ?? row.name ?? ""))
    );
  }) as Record<string, unknown> | undefined;
  if (labeled) return reaisToCents(labeled.price) ?? fallback;
  const prices = variants
    .map((v) =>
      v && typeof v === "object"
        ? reaisToCents((v as Record<string, unknown>).price)
        : null,
    )
    .filter((n): n is number => n !== null);
  if (!prices.length) return fallback;
  // C7 encodes purchase tiers as unlabeled variants; the launch cost matches
  // the highest listed tier when no Dropshipping label exists.
  return Math.max(...prices);
}

export function parseC7Json(raw: unknown, slug: string | null = null): C7Offer {
  try {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return empty("JSON_INVALIDO", slug);
    const x = raw as Record<string, unknown>;
    const priceCents = reaisToCents(x.price);
    const dropshipPriceCents = dropshipFromVariants(x.variants, priceCents);
    const stock = stockFromFlags(x.active, x.manageStock, x.stock);
    if (dropshipPriceCents === null || stock.inStock === null)
      return {
        ...empty("JSON_INCOMPLETO", typeof x.slug === "string" ? x.slug : slug),
        sku: typeof x.sku === "string" ? x.sku : null,
        priceCents,
        dropshipPriceCents,
        inStock: stock.inStock,
        stockUnits: stock.stockUnits,
        stockControlled: stock.stockControlled,
      };
    return {
      parseOk: true,
      source: "json",
      slug: typeof x.slug === "string" ? x.slug : slug,
      sku: typeof x.sku === "string" ? x.sku : null,
      priceCents,
      dropshipPriceCents,
      inStock: stock.inStock,
      stockUnits: stock.stockUnits,
      stockControlled: stock.stockControlled,
      reason:
        stock.stockControlled === false ? "OK;ESTOQUE_NAO_CONTROLADO" : "OK",
    };
  } catch {
    return empty("JSON_INVALIDO", slug);
  }
}

export function parseC7Html(html: unknown, url?: string): C7Offer {
  const slug = url ? c7Slug(url) : null;
  try {
    if (typeof html !== "string" || html.length < 32 || html.length > 512_000)
      return empty("HTML_INVALIDO", slug);
    if (url && !C7_PRODUCT_URL.test(url)) return empty("URL_RECUSADA", slug);

    const ld = html.match(
      /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i,
    );
    if (ld) {
      try {
        const data = JSON.parse(ld[1]);
        const node = Array.isArray(data) ? data[0] : data;
        const offer = node?.offers ?? node;
        const priceCents =
          reaisToCents(offer?.price) ??
          moneyFromText(String(offer?.price ?? ""));
        const availability = String(offer?.availability ?? "");
        const inStock = /InStock/i.test(availability)
          ? true
          : /OutOfStock|SoldOut/i.test(availability)
            ? false
            : null;
        if (priceCents !== null && inStock !== null)
          return {
            parseOk: true,
            source: "html",
            slug,
            sku: typeof node?.sku === "string" ? node.sku : null,
            priceCents,
            dropshipPriceCents: priceCents,
            inStock,
            stockUnits: null,
            stockControlled: null,
            reason: "OK",
          };
      } catch {
        /* fall through to visible markers */
      }
    }

    const visible = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ");
    const inStock = /\bEm estoque\b/i.test(visible)
      ? true
      : /\bEsgotado\b|\bProduto esgotado\b|\bfora[- ]de[- ]estoque\b/i.test(
            visible,
          )
        ? false
        : null;
    const priceCents = moneyFromText(visible);
    if (priceCents !== null && inStock !== null)
      return {
        parseOk: true,
        source: "html",
        slug,
        sku: null,
        priceCents,
        dropshipPriceCents: priceCents,
        inStock,
        stockUnits: null,
        stockControlled: null,
        reason: "OK",
      };

    if (/Carregando produto/i.test(html)) return empty("HTML_SHELL", slug);
    return empty("HTML_SEM_PRECO_OU_ESTOQUE", slug);
  } catch {
    return empty("HTML_INVALIDO", slug);
  }
}

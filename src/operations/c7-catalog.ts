// Durable C7 Drop mapping. Manual supplier: no order API. Production stays gated.
export const C7_SUPPLIER_ID = "c7-drop";
export const C7_PACK_CENTS = 150;
export const C7_NF_BPS = 400;
export const C7_HOST = "www.c7drop.com.br";
export const C7_PRODUCT_URL =
  /^https:\/\/www\.c7drop\.com\.br\/produto\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type C7Map = {
  id: string;
  supplierId: typeof C7_SUPPLIER_ID;
  shopProductId: string;
  shopVariantId: string | null;
  sku: string;
  title: string;
  salePriceCents: number;
  supplierUrl: string;
  costCents: number;
  packCents: number;
  nfOptional: boolean;
  nfBps: number;
  active: boolean;
};

export const c7LaunchMaps: readonly C7Map[] = Object.freeze([
  {
    id: "c7-15746292809940",
    supplierId: C7_SUPPLIER_ID,
    shopProductId: "15746292809940",
    shopVariantId: null,
    sku: "KIT-0924-3000",
    title: "Kit 4 Caixas Organizadoras Dobráveis para Guarda-Roupa",
    salePriceCents: 6599,
    supplierUrl:
      "https://www.c7drop.com.br/produto/kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa",
    costCents: 3500,
    packCents: C7_PACK_CENTS,
    nfOptional: true,
    nfBps: C7_NF_BPS,
    active: true,
  },
  {
    id: "c7-15746292842708",
    supplierId: C7_SUPPLIER_ID,
    shopProductId: "15746292842708",
    shopVariantId: null,
    sku: "LINHA-MULTIFILAMENTO-DYNEEMA",
    title:
      "Linha de Pesca Multifilamento Dyneema 0,15 mm (#1.5) – 100 Metros",
    salePriceCents: 6990,
    supplierUrl:
      "https://www.c7drop.com.br/produto/linha-multifilamento-dyneema-1-5mm-100-metros",
    costCents: 3600,
    packCents: C7_PACK_CENTS,
    nfOptional: true,
    nfBps: C7_NF_BPS,
    active: true,
  },
  {
    id: "c7-15746292908244",
    supplierId: C7_SUPPLIER_ID,
    shopProductId: "15746292908244",
    shopVariantId: null,
    sku: "LUM-2229-0787",
    title: "Luminária de Mesa LED com Grampo, Regulável 360°, para Leitura",
    salePriceCents: 4699,
    supplierUrl:
      "https://www.c7drop.com.br/produto/luminaria-de-mesa-led-grampo-regulavel-360-p-leitura",
    costCents: 3000,
    packCents: C7_PACK_CENTS,
    nfOptional: true,
    nfBps: C7_NF_BPS,
    active: true,
  },
]);

export function c7Slug(url: string) {
  if (!C7_PRODUCT_URL.test(url)) return null;
  return url.slice(url.lastIndexOf("/") + 1);
}

export function c7ApiUrl(url: string) {
  const slug = c7Slug(url);
  return slug ? "https://" + C7_HOST + "/api/products/" + slug : null;
}

export function resolveC7Map(
  key: string | null | undefined,
  maps: readonly C7Map[] = c7LaunchMaps,
) {
  if (!key) return null;
  const hit = maps.find(
    (m) =>
      m.active &&
      (m.sku === key ||
        m.shopProductId === key ||
        m.id === key ||
        m.supplierUrl === key),
  );
  return hit ?? null;
}

export function nfCents(
  costCents: number,
  nfBps: number,
  includeNf: boolean = true,
) {
  if (includeNf === false) return 0;
  return Math.round((costCents * nfBps) / 10000);
}

export function mapFromRow(r: Record<string, unknown>): C7Map {
  return {
    id: String(r.id),
    supplierId: C7_SUPPLIER_ID,
    shopProductId: String(r.shop_product_id),
    shopVariantId: r.shop_variant_id == null ? null : String(r.shop_variant_id),
    sku: String(r.sku),
    title: String(r.title),
    salePriceCents: Number(r.sale_price_cents),
    supplierUrl: String(r.supplier_url),
    costCents: Number(r.cost_cents),
    packCents: Number(r.pack_cents),
    nfOptional: Number(r.nf_optional) === 1,
    nfBps: Number(r.nf_bps),
    active: Number(r.active) === 1,
  };
}

type SqlDb = {
  prepare: (sql: string) => {
    all: (...args: unknown[]) => Record<string, unknown>[];
  };
};

export const C7_MAP_SQL =
  "SELECT id,supplier_id,shop_product_id,shop_variant_id,sku,title,sale_price_cents,supplier_url,cost_cents,pack_cents,nf_optional,nf_bps,active FROM supplier_skus WHERE supplier_id='c7-drop' ORDER BY shop_product_id";

export function readC7Maps(db: SqlDb): C7Map[] {
  return (db.prepare(C7_MAP_SQL).all() as Record<string, unknown>[]).map(
    mapFromRow,
  );
}

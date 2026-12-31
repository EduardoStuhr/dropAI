-- C7 Drop as a manual national supplier. Extends the SKU journal model with a
-- durable Shopify product mapping. Seed is operational linkage only: no shop
-- catalog, orders, demo rows or customer data.
CREATE TABLE IF NOT EXISTS suppliers(
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('manual','api')),
 site TEXT NOT NULL,
 pack_cents INTEGER NOT NULL CHECK(pack_cents>=0 AND pack_cents<=1000000),
 nf_bps INTEGER NOT NULL CHECK(nf_bps>=0 AND nf_bps<=10000),
 notes TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS supplier_skus(
 id TEXT PRIMARY KEY,
 supplier_id TEXT NOT NULL REFERENCES suppliers(id),
 shop_product_id TEXT NOT NULL,
 shop_variant_id TEXT,
 sku TEXT NOT NULL,
 title TEXT NOT NULL,
 sale_price_cents INTEGER NOT NULL CHECK(sale_price_cents>0),
 supplier_url TEXT NOT NULL,
 cost_cents INTEGER NOT NULL CHECK(cost_cents>0),
 pack_cents INTEGER NOT NULL CHECK(pack_cents>=0),
 nf_optional INTEGER NOT NULL CHECK(nf_optional IN (0,1)),
 nf_bps INTEGER NOT NULL CHECK(nf_bps>=0 AND nf_bps<=10000),
 active INTEGER NOT NULL CHECK(active IN (0,1)),
 UNIQUE(supplier_id, shop_product_id),
 UNIQUE(sku)
);
CREATE TABLE IF NOT EXISTS supplier_checks(
 id TEXT PRIMARY KEY,
 map_id TEXT NOT NULL REFERENCES supplier_skus(id),
 checked_at INTEGER NOT NULL,
 parse_ok INTEGER NOT NULL CHECK(parse_ok IN (0,1)),
 in_stock INTEGER CHECK(in_stock IS NULL OR in_stock IN (0,1)),
 price_cents INTEGER,
 stock_units INTEGER,
 alert TEXT,
 detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS supplier_checks_map ON supplier_checks(map_id, checked_at);
INSERT OR IGNORE INTO suppliers(id,name,kind,site,pack_cents,nf_bps,notes) VALUES(
 'c7-drop','C7 Drop','manual','https://www.c7drop.com.br',150,400,
 'Sem API pública de pedidos. Compra manual no site. Embalagem R$1,50 por pedido. NF opcional +4% do valor do produto.'
);
INSERT OR IGNORE INTO supplier_skus(
 id,supplier_id,shop_product_id,shop_variant_id,sku,title,sale_price_cents,
 supplier_url,cost_cents,pack_cents,nf_optional,nf_bps,active
) VALUES
(
 'c7-15746292809940','c7-drop','15746292809940',NULL,'KIT-0924-3000',
 'Kit 4 Caixas Organizadoras Dobráveis para Guarda-Roupa',6599,
 'https://www.c7drop.com.br/produto/kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa',
 3500,150,1,400,1
),
(
 'c7-15746292842708','c7-drop','15746292842708',NULL,'LINHA-MULTIFILAMENTO-DYNEEMA',
 'Linha de Pesca Multifilamento Dyneema 0,15 mm (#1.5) – 100 Metros',6990,
 'https://www.c7drop.com.br/produto/linha-multifilamento-dyneema-1-5mm-100-metros',
 3600,150,1,400,1
),
(
 'c7-15746292908244','c7-drop','15746292908244',NULL,'LUM-2229-0787',
 'Luminária de Mesa LED com Grampo, Regulável 360°, para Leitura',4990,
 'https://www.c7drop.com.br/produto/luminaria-de-mesa-led-grampo-regulavel-360-p-leitura',
 3000,150,1,400,1
);

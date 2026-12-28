-- Additive staging. Each scope-checked batch persists one page.
CREATE TABLE IF NOT EXISTS shop_runs (
 store TEXT NOT NULL, run TEXT NOT NULL, version TEXT NOT NULL,
 stage TEXT NOT NULL DEFAULT 'products', cursor TEXT, position INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','failed','complete')),
 owner TEXT, lease INTEGER NOT NULL DEFAULT 0, resume INTEGER NOT NULL DEFAULT 0,
 started INTEGER NOT NULL, finished INTEGER, watermark INTEGER NOT NULL,
 policy TEXT, error TEXT, pages INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(store,run)
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_single ON shop_runs(store) WHERE state='open';
CREATE TABLE IF NOT EXISTS shop_rows (
 store TEXT NOT NULL,run TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,
 body TEXT NOT NULL, PRIMARY KEY(store,run,kind,id),
 FOREIGN KEY(store,run) REFERENCES shop_runs(store,run)
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_items ON shop_rows(store,run,json_extract(body,'$.item')) WHERE kind='variants';
CREATE UNIQUE INDEX IF NOT EXISTS shop_levels ON shop_rows(store,run,json_extract(body,'$.item'),json_extract(body,'$.location')) WHERE kind='levels';
CREATE TABLE IF NOT EXISTS shop_pages (
 store TEXT NOT NULL,run TEXT NOT NULL,stage TEXT NOT NULL,position INTEGER NOT NULL,cursor TEXT NOT NULL,
 PRIMARY KEY(store,run,stage,position,cursor), FOREIGN KEY(store,run) REFERENCES shop_runs(store,run)
);
CREATE TABLE IF NOT EXISTS shop_active (
 store TEXT PRIMARY KEY,run TEXT NOT NULL,FOREIGN KEY(store,run) REFERENCES shop_runs(store,run)
);
CREATE INDEX IF NOT EXISTS shop_product ON shop_rows(store,run,json_extract(body,'$.product')) WHERE kind='variants';

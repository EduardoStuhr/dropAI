-- Only diagnostic metadata. No keys, provider payloads, call IDs or billing data.
CREATE TABLE IF NOT EXISTS provider_checks(
 service TEXT PRIMARY KEY CHECK(service IN ('OpenAI','Shopify','CJ')),
 checked INTEGER NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, origin TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS supplier_reads(
 id TEXT PRIMARY KEY, scope TEXT NOT NULL, day TEXT NOT NULL,
 points INTEGER NOT NULL CHECK(points IN (10,50)), started INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','complete','failed')),
 summary TEXT CHECK(summary IS NULL OR (json_valid(summary) AND length(summary)<4096))
);
CREATE INDEX IF NOT EXISTS supplier_daily ON supplier_reads(day,started);
CREATE INDEX IF NOT EXISTS supplier_cache ON supplier_reads(scope,started);

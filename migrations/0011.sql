-- No commercial defaults. Only server-established sources, no URL or prose columns.
CREATE TABLE IF NOT EXISTS source_facts (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('candidate','operator','fx','variant','stock','freight')),
 topic TEXT NOT NULL CHECK(topic IN ('mala','cabos','rolo','BR')),
 parent TEXT REFERENCES source_facts(id), external_id TEXT,
 observed INTEGER NOT NULL, collected INTEGER NOT NULL, expires INTEGER NOT NULL,
 body TEXT NOT NULL CHECK(json_valid(body) AND length(body)<=4096),
 fingerprint TEXT UNIQUE NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64),
 CHECK(observed<=collected AND expires>collected)
);
CREATE INDEX IF NOT EXISTS source_fresh ON source_facts(kind,topic,expires);
CREATE TABLE IF NOT EXISTS source_reviews (
 id TEXT PRIMARY KEY, fact TEXT NOT NULL REFERENCES source_facts(id), seq INTEGER NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('approve','invalidate','revoke')),
 reason TEXT NOT NULL CHECK(reason IN ('checked','scope','conflict','withdraw')),
 reviewer TEXT NOT NULL CHECK(reviewer='owner-access'), at INTEGER NOT NULL, UNIQUE(fact,seq)
);
CREATE TABLE IF NOT EXISTS source_attempts (
 id TEXT PRIMARY KEY, action TEXT NOT NULL, started INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','failed','complete')), fact TEXT REFERENCES source_facts(id), error TEXT
);
CREATE INDEX IF NOT EXISTS source_limits ON source_attempts(started,action);
CREATE TABLE IF NOT EXISTS cj_links (
 id TEXT PRIMARY KEY REFERENCES supplier_reads(id), started INTEGER NOT NULL,
 iv TEXT NOT NULL, sealed TEXT NOT NULL
);

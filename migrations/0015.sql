-- Reviews of the operating procedure only. No order identifier or event storage.
CREATE TABLE IF NOT EXISTS procedure_reviews (
 id TEXT PRIMARY KEY, edition INTEGER NOT NULL CHECK(edition>0),
 stage TEXT NOT NULL CHECK(stage IN ('intake','stock','dispatch','delivery','service','cancel','return','refund','settle','incident')),
 version INTEGER NOT NULL CHECK(version>0),
 decision TEXT NOT NULL CHECK(decision IN ('review','revoke')),
 reviewer TEXT NOT NULL CHECK(reviewer='owner-access'), at INTEGER NOT NULL,
 UNIQUE(edition,stage,version)
);

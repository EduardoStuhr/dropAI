-- Private review journal. The SKU is an immutable local key, not a supplier identity.
CREATE TABLE IF NOT EXISTS sku_journal(
 id TEXT PRIMARY KEY, sku TEXT NOT NULL COLLATE NOCASE,
 version INTEGER NOT NULL CHECK(version>0), at INTEGER NOT NULL,
 op TEXT NOT NULL CHECK(op IN ('save','approve','reject','revoke','link','unlink')),
 body TEXT NOT NULL CHECK(json_valid(body) AND length(body)<4096),
 reviewer TEXT NOT NULL CHECK(reviewer='owner-access'),
 UNIQUE(sku,version)
);

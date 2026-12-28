-- Immutable review events. No connection to catalogue, generic approvals or payment jobs.
CREATE TABLE IF NOT EXISTS product_decisions(
 request TEXT PRIMARY KEY, product TEXT NOT NULL, revision TEXT NOT NULL, sequence INTEGER NOT NULL,
 reviewer TEXT NOT NULL, decision TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL,
 snapshot TEXT NOT NULL, UNIQUE(product,revision,sequence)
);

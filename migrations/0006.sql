-- Local draft history only. No relation to commercial approvals.
CREATE TABLE IF NOT EXISTS marketing_reviews(
 request TEXT PRIMARY KEY, campaign TEXT NOT NULL, revision TEXT NOT NULL,
 seq INTEGER NOT NULL, reviewer TEXT NOT NULL, at INTEGER NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('Solicitar alteração','Rejeitar rascunho','Aprovar rascunho')),
 reason TEXT NOT NULL, comment TEXT NOT NULL, snapshot TEXT NOT NULL,
 UNIQUE(campaign,revision,seq)
);

-- Isolated design decisions. No foreign key or trigger to commercial records.
CREATE TABLE IF NOT EXISTS design_reviews (
 request TEXT PRIMARY KEY, concept TEXT NOT NULL CHECK(concept IN ('A','B','C')),
 revision TEXT NOT NULL, topic TEXT NOT NULL, seq INTEGER NOT NULL,
 reviewer TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('Aprovar design','Rejeitar design','Solicitar alteração')),
 reason TEXT NOT NULL, comment TEXT NOT NULL, at INTEGER NOT NULL,
 UNIQUE(concept,revision,topic,seq)
);

-- Append-only decisions about the evidence available at review time.
CREATE TABLE IF NOT EXISTS candidate_checks (
 id TEXT PRIMARY KEY, candidate TEXT NOT NULL REFERENCES source_facts(id),
 version INTEGER NOT NULL CHECK(version>0), snapshot TEXT NOT NULL CHECK(length(snapshot)=64),
 dependencies TEXT NOT NULL CHECK(json_valid(dependencies) AND length(dependencies)<=2048),
 action TEXT NOT NULL CHECK(action IN ('review','reject','revoke')),
 reason TEXT NOT NULL CHECK((action='review' AND reason='gaps') OR
   (action='reject' AND reason IN ('risk','identity','cost','market')) OR
   (action='revoke' AND reason='withdraw')),
 reviewer TEXT NOT NULL CHECK(reviewer='owner-access'),
 at INTEGER NOT NULL, valid_until INTEGER NOT NULL, UNIQUE(candidate,version)
);

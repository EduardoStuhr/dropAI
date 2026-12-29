-- Internal intent only. No audience, copy, asset, price, link, token or job payload.
CREATE TABLE IF NOT EXISTS editorial_versions (
 id TEXT PRIMARY KEY, plan TEXT NOT NULL, version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 40),
 style INTEGER REFERENCES atelier_drafts(version), day TEXT NOT NULL,
 format TEXT NOT NULL CHECK(format IN ('feed','carousel','story','reel','vertical')),
 focus TEXT NOT NULL CHECK(focus IN ('shape','type','contrast')),
 framing TEXT NOT NULL CHECK(framing IN ('detail','wide')),
 finish TEXT NOT NULL CHECK(finish IN ('fade','cut')),
 experiment TEXT NOT NULL CHECK(experiment IN ('none','frame','ending')),
 reviewer TEXT NOT NULL CHECK(reviewer='owner-access'), at INTEGER NOT NULL,
 UNIQUE(plan,version), CHECK((version=1 AND id=plan) OR version>1)
);
CREATE TABLE IF NOT EXISTS editorial_decisions (
 id TEXT PRIMARY KEY, revision TEXT NOT NULL REFERENCES editorial_versions(id),
 seq INTEGER NOT NULL CHECK(seq IN (1,2)),
 decision TEXT NOT NULL CHECK(decision IN ('approve','reject','revoke')),
 rights INTEGER NOT NULL, privacy INTEGER NOT NULL, share INTEGER NOT NULL CHECK(share IN (0,1)),
 reviewer TEXT NOT NULL CHECK(reviewer='owner-access'), at INTEGER NOT NULL,
 CHECK((seq=1 AND decision='approve' AND rights=1 AND privacy=1) OR
       (decision!='approve' AND rights=0 AND privacy=0 AND share=0 AND
       ((seq=1 AND decision='reject') OR (seq=2 AND decision='revoke')))),
 UNIQUE(revision,seq)
);

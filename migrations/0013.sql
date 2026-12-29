-- No default draft. No free-text storage, merchant data or publication state.
CREATE TABLE IF NOT EXISTS atelier_drafts (
 id TEXT PRIMARY KEY, version INTEGER NOT NULL UNIQUE CHECK(version>0),
 direction TEXT NOT NULL CHECK(direction IN ('editorial','grid','organic')),
 palette TEXT NOT NULL CHECK(palette IN ('clay','pine','ocean')),
 face TEXT NOT NULL CHECK(face IN ('serif','sans','mono')),
 brief INTEGER NOT NULL DEFAULT 0 CHECK(brief IN (0,1)),
 reviewer TEXT NOT NULL CHECK(reviewer='owner-access'),
 at INTEGER NOT NULL
);

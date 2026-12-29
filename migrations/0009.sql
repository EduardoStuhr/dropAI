-- Private QA journal. Sealed preparation or credential pair, never a provider payload.
CREATE TABLE IF NOT EXISTS cj_auth (
 id TEXT PRIMARY KEY,
 mode TEXT NOT NULL CHECK(mode IN ('issue','refresh')),
 state TEXT NOT NULL CHECK(state IN ('prepared','pending','complete','failed')),
 prepared INTEGER NOT NULL,
 started INTEGER,
 finished INTEGER,
 status TEXT,
 expires INTEGER,
 refresh_until INTEGER,
 iv TEXT NOT NULL CHECK(length(iv)=16),
 sealed TEXT NOT NULL CHECK(length(sealed) BETWEEN 24 AND 8192)
);
CREATE INDEX IF NOT EXISTS cj_attempts ON cj_auth(started);
CREATE TRIGGER IF NOT EXISTS stop_cj_auth AFTER UPDATE OF value ON records
 WHEN NEW.name='control' AND json_extract(NEW.value,'$.paused')=1
 BEGIN
  UPDATE cj_auth SET state='failed',status='Pausa ativa'
   WHERE state IN ('prepared','pending');
 END;
CREATE TRIGGER IF NOT EXISTS stop_cj_insert AFTER INSERT ON records
 WHEN NEW.name='control' AND json_extract(NEW.value,'$.paused')=1
 BEGIN
  UPDATE cj_auth SET state='failed',status='Pausa ativa'
   WHERE state IN ('prepared','pending');
 END;

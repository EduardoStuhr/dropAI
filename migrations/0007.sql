-- Isolated DEMO aggregate. One conditional update and its triggers form one SQLite statement.
CREATE TABLE IF NOT EXISTS demo_runs(
 project TEXT NOT NULL CHECK(project IN ('DEMO-LAB','DEMO-ENSAIO')),
 run TEXT NOT NULL CHECK(run GLOB 'DEMO-RUN-[0-9][0-9][0-9]'),
 seq INTEGER NOT NULL CHECK(seq BETWEEN 0 AND 64),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<500000
 AND json_extract(snapshot,'$.seq')=seq AND json_extract(snapshot,'$.run')=run
 AND json_extract(snapshot,'$.project')=project AND json_array_length(snapshot,'$.events')=seq),
 PRIMARY KEY(project,run)
);
CREATE TABLE IF NOT EXISTS demo_events(
 project TEXT NOT NULL,run TEXT NOT NULL,seq INTEGER NOT NULL,
 event TEXT NOT NULL CHECK(json_valid(event)),PRIMARY KEY(project,run,seq),
 FOREIGN KEY(project,run) REFERENCES demo_runs(project,run)
);
CREATE TABLE IF NOT EXISTS demo_lines(
 project TEXT NOT NULL,run TEXT NOT NULL,seq INTEGER NOT NULL,id TEXT NOT NULL,
 entry TEXT NOT NULL CHECK(json_valid(entry) AND json_extract(entry,'$.currency')='BRL'),
 PRIMARY KEY(project,run,id),FOREIGN KEY(project,run,seq) REFERENCES demo_events(project,run,seq)
);
CREATE TABLE IF NOT EXISTS demo_rejections(
 id INTEGER PRIMARY KEY,project TEXT NOT NULL,run TEXT NOT NULL,
 seq INTEGER NOT NULL,hour INTEGER NOT NULL,reason TEXT NOT NULL,
 FOREIGN KEY(project,run) REFERENCES demo_runs(project,run)
);
CREATE INDEX IF NOT EXISTS demo_history ON demo_rejections(project,run);
CREATE TRIGGER IF NOT EXISTS demo_append AFTER UPDATE OF seq ON demo_runs BEGIN
 SELECT CASE WHEN NEW.seq!=OLD.seq+1 THEN RAISE(ABORT,'DEMO sequence') END;
 INSERT INTO demo_events(project,run,seq,event) VALUES(NEW.project,NEW.run,NEW.seq,json_extract(NEW.snapshot,'$.events[#-1]'));
 INSERT INTO demo_lines(project,run,seq,id,entry)
 SELECT NEW.project,NEW.run,NEW.seq,json_extract(value,'$.id'),value FROM json_each(NEW.snapshot,'$.lines')
 WHERE json_extract(value,'$.event')=json_extract(NEW.snapshot,'$.events[#-1].id');
END;

CREATE TABLE IF NOT EXISTS operators(
 name TEXT PRIMARY KEY,enabled INTEGER DEFAULT 1,model TEXT DEFAULT '',times TEXT DEFAULT '',frequency INTEGER DEFAULT 1,cap INTEGER DEFAULT 0);
INSERT OR IGNORE INTO operators(name,times) VALUES ('ATLAS','06:00'),('MERCURY','06:30'),('TITAN','07:00'),('APOLLO','07:30'),('NEXUS','08:00,09:15'),('ORION','08:30'),('PIXEL','08:30'),('VISION','08:30'),('IRIS',''),('SENTINEL','09:00');
CREATE TABLE IF NOT EXISTS tasks(
 id TEXT PRIMARY KEY,run TEXT NOT NULL,actor TEXT NOT NULL REFERENCES operators(name),sender TEXT,goal TEXT,kind TEXT,mode TEXT,priority INTEGER,parents TEXT,created INTEGER,due INTEGER,deadline INTEGER,
 state TEXT DEFAULT 'Pendente',attempts INTEGER DEFAULT 0,lease INTEGER DEFAULT 0,owner TEXT,result TEXT,error TEXT,updated INTEGER,approval INTEGER,market TEXT);
CREATE INDEX IF NOT EXISTS queue_order ON tasks(state,due,priority);
CREATE INDEX IF NOT EXISTS convo ON tasks(actor,created);
CREATE INDEX IF NOT EXISTS flow ON tasks(run);
CREATE TABLE IF NOT EXISTS transitions(id INTEGER PRIMARY KEY,task TEXT,state TEXT,at INTEGER,reason TEXT);
CREATE TRIGGER IF NOT EXISTS newtask AFTER INSERT ON tasks BEGIN
 INSERT INTO transitions(task,state,at) VALUES(NEW.id,NEW.state,NEW.created);
END;
CREATE TRIGGER IF NOT EXISTS taskchange AFTER UPDATE OF state ON tasks WHEN OLD.state<>NEW.state BEGIN
 INSERT INTO transitions(task,state,at,reason) VALUES(NEW.id,NEW.state,NEW.updated,NEW.error);
END;
CREATE TABLE IF NOT EXISTS memory(id INTEGER PRIMARY KEY,actor TEXT,body TEXT,source TEXT,confidence TEXT,created INTEGER,expires INTEGER);
CREATE INDEX IF NOT EXISTS recall ON memory(actor,created);
CREATE TABLE IF NOT EXISTS ledger(task TEXT PRIMARY KEY,run TEXT,actor TEXT,model TEXT,web INTEGER,day TEXT,month TEXT,fx REAL,reserved INTEGER,charge INTEGER,inputs INTEGER DEFAULT 0,outputs INTEGER DEFAULT 0,status TEXT,created INTEGER);
CREATE INDEX IF NOT EXISTS totals ON ledger(month,day);
CREATE TABLE IF NOT EXISTS engine_config(id INTEGER PRIMARY KEY,daily INTEGER,monthly INTEGER,calls INTEGER);
INSERT OR IGNORE INTO engine_config VALUES(1,0,0,0);

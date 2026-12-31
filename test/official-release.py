"""Synthetic local exports only. No remote access or files with merchant data."""
from pathlib import Path
import sqlite3, sys
from uuid import uuid4
sys.path.insert(0, str(Path.cwd()))
from tools import official_release as r

def denied(call):
    try:
        call()
    except (ValueError, sqlite3.Error, KeyError):
        return
    raise AssertionError("unsafe approval")

before=Path("migrations/0001.sql").read_text()+"""
CREATE TABLE _cf_KV(k TEXT PRIMARY KEY, v BLOB);
INSERT INTO _cf_KV VALUES('fixture',x'1234');
INSERT INTO activity(actor,task,status,result) VALUES('file','file','file','legacy');
INSERT INTO events(id,topic) VALUES('fixture','fixture');
INSERT INTO quota VALUES('fixture',3);
INSERT INTO approvals(title) VALUES('fixture');
INSERT INTO sessions VALUES('fixture',1,'Admin');
INSERT INTO locks VALUES('fixture','fixture',1);
INSERT INTO records VALUES('study/hold','opaque');
UPDATE records SET value='{"paused":0,"scheduled":true,"level":3,"opaque":"keep"}' WHERE name='control';
"""
sql=r.rehearse(before)
assert "ALTER TABLE tasks" not in sql and "opaque" not in sql
assert "DELETE FROM" not in sql and "DROP TABLE" not in sql
db=sqlite3.connect(":memory:")
db.executescript(before+sql)
assert db.execute("SELECT hex(v) FROM _cf_KV").fetchone()==("1234",)
assert db.execute("SELECT count(*) FROM sqlite_master WHERE type='table' AND name!='_cf_KV'").fetchone()==(40,)
assert db.execute("SELECT count(*) FROM tasks").fetchone()==(0,)
db.execute("INSERT INTO records VALUES('production/research/tavily/basic-v1','retained')")
db.execute("INSERT INTO records VALUES('production/research/tavily/v2/lab','index-fixture')")
db.execute("INSERT INTO records VALUES('production/research/primary/v1/lab','reserved-fixture')")
db.commit()
assert r.rehearse("\n".join(db.iterdump()),True)==sql
db.close()
for fault in [
    "INSERT INTO records VALUES('qa/test','x');",
    "ALTER TABLE sessions ADD COLUMN leak TEXT;",
    "UPDATE records SET value='{' WHERE name='control';",
    "UPDATE records SET value='{\"level\":1,\"level\":2}' WHERE name='control';",
    "CREATE TABLE tasks(id TEXT);",
    "ATTACH DATABASE ':memory:' AS other;",
]:
    denied(lambda:r.rehearse(before+fault))
denied(lambda:r.rehearse(before,True))
template=r.TEMPLATE.read_text()
a,b=str(uuid4()),str(uuid4())
denied(lambda:r.config(template,a,b))
r.PIN=r.hashlib.sha256(("dropai/v1:"+a).encode()).hexdigest()
r.config(template,a,b)
denied(lambda:r.config(template.replace('PROD_PRIMARY_READ_ENABLED = "false"', 'PROD_PRIMARY_READ_ENABLED = "true"'),a,b))
denied(lambda:r.config(template,a,a))
for x,y in [('crons = []','crons = ["* * * * *"]'),('ENABLED = "false"','ENABLED = "true"'),
            ('src/official.ts','src/worker.ts'),('dropai"','dropai-qa"')]:
    denied(lambda:r.config(template.replace(x,y),a,b))
print("OK")

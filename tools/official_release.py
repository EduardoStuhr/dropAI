"""Offline only. Validate the pinned target, restore an owner's D1 export in memory,
rehearse twice and write a private SQL plan. Never open a network connection."""
import hashlib
import json
import os
import re
import sqlite3
import sys
import tomllib
from pathlib import Path
from uuid import UUID

PIN = "aa5c16d970817d076b3c3dba3c9e39b2bd6d0df3dc32988583fc085e7171a139"
MARKER = "release/official/v1"
TEMPLATE = Path("wrangler.official.toml")
CONFIG = Path("wrangler.official.private.toml")
PLAN = Path("private/official-v1.sql")


def require(value):
    if not value:
        raise ValueError("unsafe")


def config(template, prod, qa):
    target, other = UUID(prod), UUID(qa)
    require(other.int and target != other and
            hashlib.sha256(("dropai/v1:" + str(target)).encode()).hexdigest() == PIN)
    require(template.count("CHECK_PRODUCTION_ID") == template.count("CHECK_DATABASE_PIN") == 1)
    raw = template.replace("CHECK_PRODUCTION_ID", str(target)).replace("CHECK_DATABASE_PIN", PIN)
    d = tomllib.loads(raw)
    v = d.pop("vars")
    require(d == dict(name="dropai", main="src/official.ts", workers_dev=True, preview_urls=False,
                      keep_vars=True, compatibility_date="2026-07-01", compatibility_flags=["fetch_redirect_error"],
                      assets=dict(directory="./dist", binding="ASSETS", run_worker_first=True),
                      d1_databases=[dict(binding="DB",database_name="dropai",database_id=str(target))],
                      triggers=dict(crons=[])))
    require(v.pop("MAX_LEVEL") == 2 and v.pop("AGENT_ENV") == "production"
            and v.pop("PROD_DATABASE_PIN") == PIN and v.pop("PROD_ACCESS_AUTH_ENABLED") == "true"
            and v.pop("PROD_TAVILY_KEY_CAP") == "30")
    for key in ("QA_ACCESS_AUTH_ENABLED TAVILY_QA_ENABLED PROD_TAVILY_ENABLED PROD_TAVILY_BATCH_ENABLED PROD_PRIMARY_READ_ENABLED PROD_SHOP_READ_ENABLED PROD_GUBO_CATALOG_ENABLED PROD_GUBO_FREIGHT_ENABLED "
                "AI_ENABLED AI_WEB_ENABLED AI_ASSISTED_ENABLED LEGACY_AI_ENABLED SHOP_READ_ENABLED "
                "SHOP_ORDERS_READ_ENABLED CJ_AUTH_ENABLED CJ_READ_ENABLED CJ_STOCK_ENABLED CJ_LINK_ENABLED "
                "BCB_READ_ENABLED GUBO_SANDBOX_ENABLED GUBO_FLOW_ENABLED GUBO_FLOW_CREATE_ENABLED "
                "GUBO_FLOW_PAY_ENABLED GUBO_QA_QUOTE_ENABLED "
                "PROD_FULFILLMENT_READ_ENABLED PROD_FULFILLMENT_WRITES_ENABLED PROD_C7_PAYMENT_POLL_ENABLED "
                "PROD_C7_CHECK_ENABLED PROD_AGENT_EMAIL_ENABLED PROD_AGENT_ROUTINES_ENABLED PROD_AGENT_AI_ENABLED").split():
        require(v.pop(key) == "false")
    require(v.pop("PROD_AGENT_EMAIL_FROM") == "avisos@storeutilities.com.br")
    require(v.pop("PROD_AGENT_AUTONOMY_LEVEL") == "1")
    require(v == dict(AI_DAILY_BUDGET="0.15",AI_MONTHLY_BUDGET="4.50",AI_TASK_USD="0",AI_WEB_USD="0",
                      AI_MODEL_USD="0",AI_RUN_USD="0",AI_MAX_CALLS_PER_DAY="0"))
    return raw


def schema(db):
    return {name: (kind, re.sub(r'[\s"`\[\]]', '', sql).lower())
            for kind, name, sql in db.execute("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL")
            if not name.startswith("sqlite_") and name != "_cf_KV"}


def healthy(db):
    require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)])
    require(not db.execute("PRAGMA foreign_key_check").fetchone())


def compile_plan():
    # SQLite itself applies 0010 to a disposable canonical schema. Embed the
    # resulting tasks definition in 0002 to avoid a second ALTER on replay.
    files = sorted(Path("migrations").glob("*.sql"))
    require([f.stem for f in files] == [f"{i:04}" for i in range(1,19)])
    chunks = [f.read_text() for f in files]
    canonical = sqlite3.connect(":memory:")
    canonical.executescript(chunks[0])
    legacy = schema(canonical)
    for sql in chunks[1:]:
        canonical.executescript(sql)
    final = schema(canonical)
    tasks = canonical.execute("SELECT sql FROM sqlite_master WHERE name='tasks'").fetchone()[0]
    canonical.close()
    a = chunks[1].index("CREATE TABLE IF NOT EXISTS tasks(")
    b = chunks[1].index(";", a)
    chunks[1] = chunks[1][:a] + tasks.replace("CREATE TABLE tasks", "CREATE TABLE IF NOT EXISTS tasks",1) + chunks[1][b:]
    chunks[9] = "-- 0010 is folded into the final tasks schema in 0002."
    # No ID reset, session wipe, usage import or budget increase. All other
    # control fields and all commercial histories are retained.
    pause = """UPDATE records SET value=json_set(value,'$.paused',json('true'),'$.scheduled',json('false'),'$.level',1)
 WHERE name='control';"""
    chunks[0] += "\n" + pause
    plan = "\n".join(f"-- {i:04}\n{sql}\n" for i, sql in enumerate(chunks, 1))
    plan += f"INSERT OR IGNORE INTO records(name,value) VALUES('{MARKER}','{PIN}');\n"
    return legacy, final, plan


def snapshot(db, tables):
    # Compare privately. Never emit rows or their hashes.
    def digest(table):
        sql = "SELECT * FROM " + table
        if table == "records":
            sql += " WHERE name NOT IN ('control','release/official/v1')"
        h = hashlib.sha256()
        for row in db.execute(sql+" ORDER BY 1"):
            h.update(repr(row).encode())
        return h.digest()
    return {k:digest(k) for k,(kind,_) in tables.items() if kind == "table"}


def rehearse(dump, verify=False, baseline=None):
    legacy, final, plan = compile_plan()
    db = sqlite3.connect(":memory:")
    try:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA temp_store=MEMORY")
        # Only a trusted local export is accepted. Disallow secondary files.
        db.set_authorizer(lambda op,*_: sqlite3.SQLITE_DENY if op in
                          (sqlite3.SQLITE_ATTACH,sqlite3.SQLITE_DETACH,sqlite3.SQLITE_CREATE_VTABLE)
                          else sqlite3.SQLITE_OK)
        db.executescript(dump)
        healthy(db)
        actual = schema(db)
        require(actual in (legacy,final))
        fields = dict(db.execute("SELECT name,value FROM records WHERE name IN ('control',?)",(MARKER,)))
        require(not db.execute("SELECT 1 FROM records WHERE name LIKE 'qa/%'").fetchone())
        require((actual == legacy and MARKER not in fields and not verify)
                or (actual == final and fields.get(MARKER) == PIN))
        if actual == legacy:
            require(not db.execute("SELECT 1 FROM records WHERE name LIKE 'production/%'").fetchone())
        else:
            require(not db.execute("SELECT 1 FROM cj_auth WHERE state IN ('prepared','pending')").fetchone())
        raw = fields.get("control",'{}')
        control = json.loads(raw)
        require(type(control) is dict and len(control)==db.execute("SELECT count(*) FROM json_each(?)",(raw,)).fetchone()[0])
        if verify:
            require(control.get("paused") is True and control.get("scheduled") is False and control.get("level")==1)
        if baseline is not None:
            require(verify and snapshot(db,legacy)==baseline)
        saved = snapshot(db,actual)
        db.execute("PRAGMA foreign_keys=ON")
        for _ in range(2):
            db.executescript(plan)
            healthy(db)
            require(schema(db)==final and snapshot(db,actual)==saved)
            require(json.loads(db.execute("SELECT value FROM records WHERE name='control'").fetchone()[0])
                    == {**control,"paused":True,"scheduled":False,"level":1})
            require(db.execute("SELECT value FROM records WHERE name=?",(MARKER,)).fetchone()==(PIN,))
            require(db.execute("SELECT count(*) FROM operators").fetchone()==(10,))
            require(db.execute("SELECT daily,monthly,calls FROM engine_config").fetchall()==[(0,0,0)])
        return plan
    finally:
        db.close()


def main():
    os.umask(0o077)
    raw = config(TEMPLATE.read_text(),os.environ["D1_PROD_ID"], os.environ["D1_QA_ID"])
    args = sys.argv[1:]
    if args == ["config"]:
        with CONFIG.open("x") as f:
            f.write(raw)
        return
    require(not CONFIG.is_symlink() and CONFIG.read_text()==raw)
    if args == ["check"]:
        return
    require(len(args)==2 and args[0] in ("plan","verify"))
    path = Path(args[1])
    require(path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o077
            and path.resolve().parent==Path("private").resolve() and not Path("private").is_symlink())
    original = Path("private/before.sql")
    require(not original.is_symlink() and original.is_file() and not original.stat().st_mode & 0o077)
    require(path == (original if args[0]=="plan" else Path("private/after.sql")))
    baseline = None
    if args[0]=="verify":
        # Both exports are taken under a write freeze, before Worker rollout.
        old=sqlite3.connect(":memory:")
        try:
            old.execute("PRAGMA temp_store=MEMORY")
            old.set_authorizer(lambda op,*_: sqlite3.SQLITE_DENY if op in
                               (sqlite3.SQLITE_ATTACH,sqlite3.SQLITE_DETACH,sqlite3.SQLITE_CREATE_VTABLE)
                               else sqlite3.SQLITE_OK)
            old.executescript(original.read_text())
            healthy(old)
            baseline=snapshot(old,compile_plan()[0])
        finally:
            old.close()
    out = rehearse(path.read_text(),args[0]=="verify",baseline)
    if args[0]=="plan":
        with PLAN.open("x") as f:
            f.write(out)
    else:
        require(not PLAN.is_symlink() and out==PLAN.read_text())


if __name__=="__main__":
    try:
        main()
    except Exception:
        sys.exit("Bloqueado. Confira o destino, o esquema, o controle e os arquivos privados. Nenhuma ação remota.")
    print("Conferência local aprovada. Nenhuma ação remota.")

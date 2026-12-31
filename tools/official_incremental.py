"""Offline only. Rehearse the incremental production upgrade from 0001-0016.
Never opens a network connection and never changes the input export."""
import argparse
import json
import sqlite3
import sys
from pathlib import Path

from official_release import MARKER, PIN, healthy, require, schema

AGENTS = (
    "agent_runs",
    "agent_approvals",
    "agent_audit",
    "agent_ai_ledger",
    "agent_outbox",
    "agent_shop_sim",
    "agent_reply_sim",
)
INCREMENT = ("migrations/0017.sql", "migrations/0018.sql")


def memory():
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA trusted_schema=OFF")
    db.execute("PRAGMA temp_store=MEMORY")
    return db


def canonical(last, agents=False):
    db = memory()
    for f in sorted(Path("migrations").glob("*.sql"))[:last]:
        db.executescript(f.read_text())
    if agents:
        db.executescript(Path("tools/qa-agent-activation.sql").read_text())
    return db


def rows(db, table):
    return db.execute('SELECT * FROM "' + table.replace('"', '""') + '"').fetchall()


def normalized(values):
    return sorted(values, key=repr)


def load(text):
    db = memory()
    db.set_authorizer(
        lambda op, *_: sqlite3.SQLITE_DENY
        if op in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH, sqlite3.SQLITE_CREATE_VTABLE)
        else sqlite3.SQLITE_OK
    )
    db.executescript(text)
    return db


def inspect(db, agents=False):
    healthy(db)
    actual = schema(db)
    states = [
        ("0001-0016", canonical(16)),
        ("0001-0018", canonical(18)),
    ]
    if agents:
        states.append(("0001-0018+agents", canonical(18, True)))
    found = None
    for name, ref in states:
        if actual == schema(ref):
            found = name
        ref.close()
    require(found is not None)
    require(
        db.execute("SELECT value FROM records WHERE name=?", (MARKER,)).fetchone()
        == (PIN,)
    )
    require(not db.execute("SELECT 1 FROM records WHERE name LIKE 'qa/%'").fetchone())
    control = db.execute("SELECT value FROM records WHERE name='control'").fetchone()
    require(control is not None)
    c = json.loads(control[0])
    require(
        isinstance(c, dict)
        and c.get("paused") is True
        and c.get("scheduled") is False
        and c.get("level") == 1
    )
    require(db.execute("SELECT count(*) FROM operators").fetchone() == (10,))
    require(
        db.execute("SELECT daily,monthly,calls FROM engine_config").fetchall()
        == [(0, 0, 0)]
    )
    require(
        not db.execute(
            "SELECT 1 FROM cj_auth WHERE state IN ('prepared','pending')"
        ).fetchone()
    )
    return found


def upgrade(db, agents=False):
    state = inspect(db, agents)
    tables = [
        name
        for name, (kind, _) in schema(db).items()
        if kind == "table"
    ]
    before = {t: normalized(rows(db, t)) for t in tables}
    files = []
    if state == "0001-0016":
        files.extend(INCREMENT)
    if agents and state != "0001-0018+agents":
        files.append("tools/qa-agent-activation.sql")
    sql = "\n".join(Path(f).read_text() for f in files)
    db.execute("PRAGMA foreign_keys=ON")
    if sql:
        try:
            db.executescript("BEGIN;\n" + sql + "\nCOMMIT;")
        except Exception:
            db.rollback()
            raise
    expected = "0001-0018+agents" if agents else "0001-0018"
    require(inspect(db, agents) == expected)
    for t, values in before.items():
        require(normalized(rows(db, t)) == values)
    after = {
        name: (kind, normalized(rows(db, name)) if kind == "table" else None)
        for name, (kind, _) in schema(db).items()
    }
    require(upgrade_noop(db, agents))
    for name, (kind, values) in after.items():
        if kind == "table":
            require(normalized(rows(db, name)) == values)
    return sql


def upgrade_noop(db, agents):
    return inspect(db, agents) == ("0001-0018+agents" if agents else "0001-0018")


def read_private(path):
    p = Path(path)
    require(
        not p.is_symlink()
        and p.is_file()
        and not p.stat().st_mode & 0o077
    )
    return p.read_text()


def main():
    import os

    os.umask(0o077)
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["plan", "verify", "verify-upgrade"])
    ap.add_argument("before")
    ap.add_argument("output", nargs="?")
    ap.add_argument("--agents", action="store_true")
    a = ap.parse_args()
    db = load(read_private(a.before))
    try:
        if a.mode == "plan":
            require(a.output)
            sql = upgrade(db, a.agents)
            require(sql)
            with open(a.output, "x") as f:
                f.write(sql)
        elif a.mode == "verify":
            require(
                inspect(db, a.agents)
                == ("0001-0018+agents" if a.agents else "0001-0018")
            )
        else:
            require(a.output)
            upgrade(db, a.agents)
            other = load(read_private(a.output))
            try:
                require(
                    inspect(other, a.agents)
                    == ("0001-0018+agents" if a.agents else "0001-0018")
                )
                require(schema(db) == schema(other))
                for name, (kind, _) in schema(db).items():
                    if kind == "table":
                        require(
                            normalized(rows(db, name))
                            == normalized(rows(other, name))
                        )
            finally:
                other.close()
    finally:
        db.close()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(
            "Bloqueado. Confira o export, o esquema e o controle pausado. Nenhuma ação remota."
        )
    print("Conferência incremental local aprovada. Nenhuma ação remota.")

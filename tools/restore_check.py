"""Read-only source. Rehearse SQLite backup and restore on disposable Wrangler data."""
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path


def check(db):
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise RuntimeError("Falha de integridade")
    if db.execute("PRAGMA foreign_key_check").fetchone():
        raise RuntimeError("Referência inválida")
    tables = ("records", "operators", "tasks", "transitions", "memory",
              "engine_config", "ledger", "approvals", "activity", "quota", "events", "sessions", "locks",
              "shop_runs", "shop_pages", "shop_rows", "shop_active", "product_decisions", "design_reviews", "marketing_reviews",
              "demo_runs", "demo_events", "demo_lines", "demo_rejections", "provider_checks", "supplier_reads", "cj_auth","source_facts","source_reviews","source_attempts","cj_links","candidate_checks","atelier_drafts","editorial_versions","editorial_decisions","procedure_reviews","sku_journal","suppliers","supplier_skus","supplier_checks")
    agent_tables = ("agent_runs", "agent_approvals", "agent_audit",
                    "agent_ai_ledger", "agent_outbox", "agent_shop_sim",
                    "agent_reply_sim")
    existing = {row[0] for row in db.execute(
        "SELECT name FROM sqlite_master WHERE type='table'")}
    present = tuple(name for name in agent_tables if name in existing)
    if present and len(present) != len(agent_tables):
        raise RuntimeError("Esquema dos agentes incompleto")
    tables = tables + present
    unknown = {name for name in existing
               if not name.startswith(("sqlite_", "_cf_"))
               and name != "d1_migrations"} - set(tables)
    if unknown:
        raise RuntimeError("Tabelas não cobertas pela verificação de restauração")
    counts = {name: db.execute("SELECT count(*) FROM " + name).fetchone()[0]
              for name in tables}
    counts["study"] = db.execute(
        "SELECT coalesce(sum(json_array_length(value)),0) FROM records WHERE name LIKE 'study/%'"
    ).fetchone()[0]
    if counts["operators"] != 10:
        raise RuntimeError("Verifique as migrações locais")
    return counts


def main():
    files = [p for p in Path(".wrangler/state/v3/d1").glob("*/*.sqlite")
             if p.name != "metadata.sqlite"]
    if len(files) != 1:
        raise RuntimeError("Use uma instância local descartável com apenas um D1")
    os.umask(0o077)
    Path("private").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir="private") as tmp:
        backup = Path(tmp) / "copy.sqlite"
        restored = Path(tmp) / "restored.sqlite"
        with closing(sqlite3.connect(files[0].resolve().as_uri() + "?mode=ro",
                                     uri=True)) as src:
            src.execute("BEGIN")
            expected = check(src)
            with closing(sqlite3.connect(backup)) as target:
                src.backup(target)
            with closing(sqlite3.connect(backup.resolve().as_uri() + "?mode=ro", uri=True)) as copy:
                with closing(sqlite3.connect(restored)) as dest:
                    copy.backup(dest)
                    if expected != check(dest):
                        raise RuntimeError("Contagens divergentes")
                    for table in expected.keys() - {"study"}:
                        sql = "SELECT * FROM " + table + " ORDER BY rowid"
                        if list(src.execute(sql)) != list(dest.execute(sql)):
                            raise RuntimeError("Conteúdo divergente")
        print("Restauração local verificada", expected)


if __name__ == "__main__":
    main()

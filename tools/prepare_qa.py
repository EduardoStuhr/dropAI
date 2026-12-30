"""Offline QA preflight only. No Wrangler command, API or identifier in stdout."""
import os
import sys
import tomllib
from pathlib import Path
from uuid import UUID

TARGET = Path("wrangler.qa.private.toml")
PLACEHOLDER = "REPLACE_WITH_CHECKED_QA_ID"


def render(template, qa, prod):
    ids = [UUID(value) for value in (qa, prod)]
    if not all(i.int for i in ids) or ids[0] == ids[1]:
        raise ValueError()
    c = tomllib.loads(template)
    if (set(c) != {"name", "main", "compatibility_date", "compatibility_flags", "workers_dev", "preview_urls",
                   "assets", "d1_databases", "triggers", "vars"}
            or c["name"] != "dropai-qa" or c["main"] != "src/worker.ts"
            or c["compatibility_flags"] != ["fetch_redirect_error"]
            or c["workers_dev"] is not True or c["preview_urls"] is not False
            or c["assets"] != dict(directory="./dist", binding="ASSETS", run_worker_first=True)
            or c["triggers"] != {"crons": []}
            or c["d1_databases"] != [dict(binding="DB", database_name="dropai-qa", database_id=PLACEHOLDER)]
            or template.count(PLACEHOLDER) != 1):
        raise ValueError()
    flags = c["vars"]
    if (flags.get("AGENT_ENV") != "qa" or flags.get("QA_ACCESS_AUTH_ENABLED") != "true"
            or type(flags.get("MAX_LEVEL")) is not int or flags["MAX_LEVEL"] != 1
            or any(flags.get(key) != "false" for key in (
                "AI_ENABLED", "AI_ROTATED", "AI_SPEND_CONFIRMED", "AI_ASSISTED_ENABLED", "AI_WEB_ENABLED", "LEGACY_AI_ENABLED", "TAVILY_QA_ENABLED",
                "GUBO_FLOW_ENABLED", "GUBO_FLOW_SCOPE_CONFIRMED", "GUBO_FLOW_CREATE_ENABLED", "GUBO_FLOW_PAY_ENABLED", "GUBO_FLOW_WEBHOOKS_OFF_CONFIRMED", "GUBO_FLOW_SHARE_ENABLED",
                "SHOP_READ_ENABLED", "SHOP_ORDERS_READ_ENABLED", "SHOP_ORDERS_PROTECTED_APPROVED", "GUBO_SANDBOX_ENABLED", "GUBO_SCOPE_CONFIRMED", "GUBO_QA_QUOTE_ENABLED", "CJ_READ_ENABLED", "CJ_AUTH_ENABLED", "CJ_ROTATED"))
            or any(flags.get(key) != "0" for key in (
                "AI_DAILY_BUDGET", "AI_MONTHLY_BUDGET", "AI_MAX_CALLS_PER_DAY",
                "AI_TASK_USD", "AI_MODEL_USD", "AI_RUN_USD", "AI_WEB_USD", "CJ_REQUEST_POINTS", "CJ_DAILY_POINTS"))):
        raise ValueError()
    return template.replace(PLACEHOLDER, str(ids[0]))


def main():
    os.umask(0o077)
    try:
        safe = render(Path("wrangler.qa.toml").read_text(), os.environ["D1_QA_ID"],
                      os.environ["D1_PROD_ID"])
        if sys.argv[1:] == ["--check"]:
            if TARGET.is_symlink() or TARGET.read_text() != safe:
                raise ValueError()
        elif not sys.argv[1:]:
            with TARGET.open("x") as f:
                f.write(safe)
        else:
            raise ValueError()
    except (ValueError, KeyError, OSError, TypeError):
        sys.exit("Bloqueado. Confira IDs distintos, modelo, argumentos e arquivo privado.")
    print("Configuração local de QA conferida. Nenhuma operação remota.")


if __name__ == "__main__":
    main()

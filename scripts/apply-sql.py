#!/usr/bin/env python
"""
Apply SQL migrations to the Supabase Postgres instance.

Usage:  python scripts/apply-sql.py
Reads SUPABASE_DB_URL from .env.local. Never prints the connection string.
"""
import os
import sys
import glob
from urllib.parse import urlparse, unquote

try:
    import pg8000.dbapi as pg
except ImportError:
    print("pg8000 is required:  pip install pg8000")
    sys.exit(1)

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_PATH = os.path.join(ROOT, ".env.local")


def load_env(path):
    env = {}
    with open(path, encoding="utf-8-sig") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def main():
    env = load_env(ENV_PATH)
    url = env.get("SUPABASE_DB_URL")
    if not url:
        print("SUPABASE_DB_URL missing from .env.local")
        sys.exit(1)

    u = urlparse(url)
    conn = pg.connect(
        user=unquote(u.username),
        password=unquote(u.password),
        host=u.hostname,
        port=u.port or 5432,
        database=(u.path or "/postgres").lstrip("/"),
        timeout=60,
        ssl_context=True,
    )
    conn.autocommit = True
    cur = conn.cursor()

    files = sorted(glob.glob(os.path.join(ROOT, "supabase", "migrations", "*.sql")))
    if not files:
        print("No migration files found.")
        return

    for path in files:
        name = os.path.basename(path)
        sql = open(path, encoding="utf-8-sig").read()
        try:
            cur.execute(sql)
            print(f"OK   {name}")
        except Exception as exc:  # noqa: BLE001
            print(f"FAIL {name}: {exc}")
            conn.close()
            sys.exit(1)

    cur.execute(
        "select count(*) from information_schema.tables where table_schema='public'"
    )
    print(f"public tables: {cur.fetchone()[0]}")
    cur.close()
    conn.close()


if __name__ == "__main__":
    main()

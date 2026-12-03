"""Збирає дані сайту «UEB Analytics Hub» (docs/data.js) і пушить їх на GitHub Pages.

  python build.py            # торги з Google Таблиці + РДН з ОРЕЕ → docs/data.js → git push
  python build.py --no-push  # лише оновити локально (відкрити docs/index.html)
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import os
import subprocess
import sys

import auctions
import oree
import sheets

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_JS = os.path.join(HERE, "docs", "data.js")
RDN_CACHE = os.path.join(HERE, "data", "rdn_ua.json")

log = logging.getLogger("build")


def rdn_block(cache: dict[str, list[float]], start: dt.date) -> dict:
    """Компактно: масив діб від start (null — даних немає)."""
    last = max(dt.date.fromisoformat(d) for d in cache)
    days = []
    d = start
    while d <= last:
        days.append(cache.get(d.isoformat()))
        d += dt.timedelta(days=1)
    return {"start": start.isoformat(), "days": days}


def collect() -> dict:
    svc = sheets.service()
    rows, fee_rows = sheets.read_ranges(svc, auctions.SPREADSHEET_ID, [auctions.AUCTIONS_RANGE, auctions.FEES_RANGE])
    recs, warnings = auctions.parse_auctions(rows)
    if not recs:
        raise RuntimeError("У листі «Аналітика» не знайдено жодних торгів")
    first = min(dt.date.fromisoformat(r[9]) for r in recs).replace(day=1)
    cache = oree.update_cache(RDN_CACHE, first, dt.date.today() + dt.timedelta(days=1))
    return {
        "updated": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "fields": list(auctions.FIELDS),
        "auctions": recs,
        "fees": auctions.parse_fees(fee_rows),
        "rdn": rdn_block(cache, first),
        "warnings": warnings,
    }


def write_js(path: str, var: str, payload: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(f"window.{var}=")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")


def git_push(paths: list[str], message: str) -> None:
    def run(*a):
        return subprocess.run(["git", *a], cwd=HERE, capture_output=True, text=True, encoding="utf-8")

    run("add", *paths)
    if run("diff", "--cached", "--quiet").returncode == 0:
        log.info("Дані не змінились — пуш не потрібен")
        return
    for args in (("commit", "-m", message), ("push",)):
        res = run(*args)
        if res.returncode != 0:
            raise RuntimeError(f"git {args[0]}: {res.stderr or res.stdout}")
    log.info("Дані запушено на GitHub")


def main(argv: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    data = collect()
    write_js(DATA_JS, "UEB", data)
    log.info("docs/data.js: %d торгів, РДН до %s", len(data["auctions"]),
             dt.date.fromisoformat(data["rdn"]["start"]) + dt.timedelta(days=len(data["rdn"]["days"]) - 1))
    for w in data["warnings"]:
        log.warning(w)
    if "--no-push" not in argv:
        git_push(["docs/data.js", "data/rdn_ua.json"], f"data: auctions update {dt.date.today():%Y-%m-%d}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

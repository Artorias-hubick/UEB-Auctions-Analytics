"""Збирає дані сайту «UEB Analytics Hub» (docs/data.js) і пушить їх на GitHub Pages.

  python build.py              # торги з Google Таблиць + РДН з ОРЕЕ → docs/data.js → git push
  python build.py --no-push    # лише оновити локально (відкрити docs/index.html)
  python build.py --push-only  # лише запушити вже зібрані дані (крок workflow «Оновити дані»)
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import os
import re
import subprocess
import sys

import auctions
import oree
import sheets

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_JS = os.path.join(HERE, "docs", "data.js")
RDN_CACHE = os.path.join(HERE, "data", "rdn_ua.json")
DATA_FILES = ["docs/data.js", "data/rdn_ua.json"]
FROM = auctions.FIELDS.index("from")
DATE = auctions.FIELDS.index("date")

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


def read_sellers(svc) -> tuple[list[list], dict, list[str]]:
    """Торги Енергоатома, ДТЕК і Укргідроенерго з однієї таблиці + тарифи ОР."""
    titles = set(sheets.sheet_titles(svc, auctions.SPREADSHEET_ID))
    sheet_sellers, warnings = [], []
    for seller in (s for s in auctions.SELLERS if s["sheet"]):
        names = (seller["sheet"],) if isinstance(seller["sheet"], str) else seller["sheet"]
        found = next((n for n in names if n in titles), None)
        if found is None:
            warnings.append(f"{seller['short']}: у таблиці немає листа «{' / '.join(names)}» — торги пропущено")
            continue
        sheet_sellers.append({**seller, "sheet": found})
    ranges = [f"{sheets.quote(s['sheet'])}!A2:O" for s in sheet_sellers] + [auctions.FEES_RANGE]
    values = sheets.read_ranges(svc, auctions.SPREADSHEET_ID, ranges)
    recs = []
    for seller, rows in zip(sheet_sellers, values):
        r, w = auctions.parse_auctions(seller, rows)
        log.info("%s: %d торгів", seller["short"], len(r))
        if not r:
            warnings.append(f"Лист «{seller['sheet']}»: не знайдено жодних торгів")
        recs += r
        warnings += w
    return recs, auctions.parse_fees(values[-1]), warnings


def read_garpok(svc) -> tuple[list[list], list[str]]:
    """Угоди Гарантованого покупця: усі листи-роки («2025», «2026», …)."""
    years = sorted(t for t in sheets.sheet_titles(svc, auctions.GARPOK_ID) if re.fullmatch(r"\d{4}", t))
    values = sheets.read_ranges(svc, auctions.GARPOK_ID, [f"{sheets.quote(y)}!A2:P" for y in years])
    recs, warnings = [], []
    for y, rows in zip(years, values):
        r, w = auctions.parse_garpok(y, rows)
        recs += r
        warnings += w
    log.info("ГарПок: %d угод (%s)", len(recs), ", ".join(years))
    return recs, warnings


def collect() -> dict:
    svc = sheets.service()
    recs, fees, warnings = read_sellers(svc)
    gp, gp_warn = read_garpok(svc)
    recs = sorted(recs + gp, key=lambda r: (r[FROM] or "", r[DATE] or ""))
    if not recs:
        raise RuntimeError("У таблицях не знайдено жодних торгів")
    first = min(dt.date.fromisoformat(r[FROM]) for r in recs).replace(day=1)
    cache = oree.update_cache(RDN_CACHE, first, dt.date.today() + dt.timedelta(days=1))
    return {
        "updated": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "sellers": [{k: s[k] for k in ("id", "name", "short")} for s in auctions.SELLERS],
        "fields": list(auctions.FIELDS),
        "auctions": recs,
        "fees": fees,
        "rdn": rdn_block(cache, first),
        "warnings": warnings + gp_warn,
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
    for args in (("commit", "-m", message), ("pull", "--rebase", "--autostash"), ("push",)):
        res = run(*args)
        if res.returncode != 0:
            raise RuntimeError(f"git {args[0]}: {res.stderr or res.stdout}")
    log.info("Дані запушено на GitHub")


def main(argv: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    message = f"data: auctions update {dt.date.today():%Y-%m-%d}"
    if "--push-only" in argv:
        git_push(DATA_FILES, message)
        return 0
    data = collect()
    write_js(DATA_JS, "UEB", data)
    log.info("docs/data.js: %d торгів, РДН до %s", len(data["auctions"]),
             dt.date.fromisoformat(data["rdn"]["start"]) + dt.timedelta(days=len(data["rdn"]["days"]) - 1))
    for w in data["warnings"]:
        log.warning(w)
    if "--no-push" not in argv:
        git_push(DATA_FILES, message)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

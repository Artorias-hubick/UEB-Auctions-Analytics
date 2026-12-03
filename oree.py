"""Погодинні ціни РДН України (ОЕС) з сайту ОРЕЕ, грн/МВт·год без ПДВ, київський час.

Історія кешується в data/rdn_ua.json, і щоразу дозавантажуються лише місяці,
у яких ще не всі дні (поточний, наступний і пропущені).
"""
from __future__ import annotations

import calendar
import datetime as dt
import html
import json
import logging
import os
import re
import time

import requests

log = logging.getLogger(__name__)

URL = "https://www.oree.com.ua/index.php/pricectr/data_view"
HEADERS = {"User-Agent": "Mozilla/5.0 (ueb-analytics)"}
ATTEMPTS = 6
RETRY_PAUSE_SECONDS = 8
TIMEOUT_SECONDS = 90
MIN_HOURS_IN_DAY = 23  # доба переходу на літній час


def month_content(year: int, month: int) -> str:
    """HTML-таблиця місяця. ОРЕЕ інколи віддає звичайну сторінку замість JSON — тоді повторюємо."""
    last_error = ""
    for attempt in range(1, ATTEMPTS + 1):
        try:
            r = requests.post(URL, data={"date": f"{month:02d}.{year}", "market": "DAM", "zone": "IPS"},
                              headers=HEADERS, timeout=TIMEOUT_SECONDS)
            if r.status_code == 200:
                return json.loads(r.text)["content"]
            last_error = f"HTTP {r.status_code}"
        except (requests.RequestException, ValueError, KeyError) as e:
            last_error = str(e)[:200]
        time.sleep(RETRY_PAUSE_SECONDS * attempt)
    raise RuntimeError(f"ОРЕЕ {month:02d}.{year}: не вдалося отримати дані ({last_error})")


def parse_month(content: str) -> dict[str, list[float]]:
    out = {}
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", content, re.S):
        cells = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip()
                 for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S)]
        if not cells or not re.fullmatch(r"\d\d\.\d\d\.\d{4}", cells[0]):
            continue
        day = dt.datetime.strptime(cells[0], "%d.%m.%Y").date()
        try:
            vals = [round(float(c.replace(" ", "").replace(",", ".")), 2) for c in cells[1:] if c not in ("", "-")]
        except ValueError:
            log.warning("ОРЕЕ: не розібрано рядок %s", cells[0])
            continue
        if len(vals) >= MIN_HOURS_IN_DAY:
            out[day.isoformat()] = vals
    return out


def _months(start: dt.date, end: dt.date) -> list[tuple[int, int]]:
    out, y, m = [], start.year, start.month
    while (y, m) <= (end.year, end.month):
        out.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _month_complete(cache: dict, year: int, month: int) -> bool:
    days = calendar.monthrange(year, month)[1]
    return all(dt.date(year, month, d).isoformat() in cache for d in range(1, days + 1))


def update_cache(path: str, start: dt.date, end: dt.date) -> dict[str, list[float]]:
    """Повертає {"YYYY-MM-DD": [ціни по годинах]} від start до end (до завтра включно)."""
    cache = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cache = json.load(f)
    todo = [(y, m) for y, m in _months(start, end) if not _month_complete(cache, y, m)]
    for y, m in todo:
        log.info("ОРЕЕ: завантаження %02d.%d", m, y)
        new = parse_month(month_content(y, m))
        cache = {**cache, **new}
        time.sleep(0.5)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(cache.items())), f, ensure_ascii=False, separators=(",", ":"))
    return cache

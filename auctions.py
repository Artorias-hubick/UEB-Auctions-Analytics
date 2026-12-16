"""Розбір листів таблиці «Аналітика торгів Атома» (торги УЕБ на продаж електроенергії) і таблиці «Аналітика ГарПок».

Таблиця торгів:
  «Аналітика» (НАЕК «Енергоатом»): Date | Number | Lots_Off | Lots_Sold | Vol_set | Vol_sold | Min_price |
                                    Max_price | VWAP | From | To | Days | DAM_Avg_Price
  «ДТЕК», «УКРГІДРОЕНЕРГО": те саме, але після Number є колонка «1-24» — блок годин, напр. «8-22, робочі».
  «Номер аукціону», колонки J:K: рік (01.01.YYYY) | комісія (тариф ОР) РДН, грн/МВт·год.
Таблиця ГарПок, листи-роки («2025», «2026», …):
  № | Блок | Година З | Година ПО | Період З | Період ПО | Місяць | Обсяг (МВт) | Ціна УЕБ | К-ть днів |
  Годин в блоці | Загальний обсяг | Витрати УЕБ | Дохід РДН | Прибуток/Збиток | Рентабельність
"""
from __future__ import annotations

import datetime as dt
import re

from sheets import cell, date, num

SPREADSHEET_ID = "1AeGqSxzQx6T0arXHRtPmsGoAi3cLhirFV2fl7dyPg0A"
FEES_RANGE = "'Номер аукціону'!J2:K"
GARPOK_ID = "1PigTOZSlMl_hsgtnITSBL_9HdrRvDdPR08mqo6Mzmmo"

# продавці: id, назва, лист (або кілька можливих назв — береться перша наявна), чи є колонка блоку
SELLERS = (
    {"id": "atom", "name": "НАЕК «Енергоатом»", "short": "Енергоатом", "sheet": ("АТОМ", "Аналітика"), "block_col": False},
    {"id": "dtek", "name": "ДТЕК", "short": "ДТЕК", "sheet": "ДТЕК", "block_col": True},
    {"id": "uhe", "name": "ПрАТ «Укргідроенерго»", "short": "Укргідроенерго", "sheet": "УКРГІДРОЕНЕРГО", "block_col": True},
    {"id": "gp", "name": "ДП «Гарантований покупець»", "short": "ГарПок", "sheet": None, "block_col": True},
)

# порядок полів у рядку data.js (масиви компактніші за словники)
FIELDS = ("seller", "date", "bulletin", "hw", "ho", "lotsOff", "lotsSold", "volSet", "volSold",
          "minPrice", "maxPrice", "vwap", "from", "to", "mwFix", "no", "refProfit", "refRent")

DAY_TYPES = {"всі": "a", "робочі": "w", "неробочі": "o"}
FULL_DAY = (1 << 24) - 1
_SEGMENT = re.compile(r"\s*(.+?)\s*,\s*(всі|робочі|неробочі)\s*", re.I)
_RANGE = re.compile(r"\s*(\d{1,2})\s*(?:-\s*(\d{1,2}))?\s*")


def parse_block(text: str) -> tuple[int, int] | None:
    """Блок годин → (маска годин робочих днів, маска неробочих); біт h-1 — година h (1–24, включно).

    «8-22, робочі» · «1-7, 24-24, всі» · «1-7, 23-24, робочі; 1-24, неробочі»."""
    hw = ho = 0
    for seg in str(text or "").split(";"):
        m = _SEGMENT.fullmatch(seg)
        if not m:
            return None
        mask = 0
        for part in m[1].split(","):
            r = _RANGE.fullmatch(part)
            if not r:
                return None
            h0, h1 = int(r[1]), int(r[2] or r[1])
            if not 1 <= h0 <= h1 <= 24:
                return None
            mask |= ((1 << h1) - 1) ^ ((1 << (h0 - 1)) - 1)
        kind = DAY_TYPES[m[2].lower()]
        if kind in "aw":
            hw |= mask
        if kind in "ao":
            ho |= mask
    return (hw, ho) if hw or ho else None


def _iso(d: dt.date | None) -> str | None:
    return d.isoformat() if d else None


def _rec(**kw) -> list:
    return [kw.get(f) for f in FIELDS]


def parse_auctions(seller: dict, rows: list[list]) -> tuple[list[list], list[str]]:
    """Рядки торгів продавця у порядку FIELDS і попередження. Повні дублікати рядків прибираються."""
    out, seen, warnings = [], set(), []
    off = 1 if seller["block_col"] else 0
    for i, row in enumerate(rows, start=2):
        bulletin = str(cell(row, 1)).strip()
        if not bulletin:
            continue
        where = f"{seller['short']}, рядок {i} ({bulletin})"
        start, end = date(cell(row, 9 + off)), date(cell(row, 10 + off))
        if not start or not end:
            warnings.append(f"{where}: немає періоду поставки — пропущено")
            continue
        block = parse_block(cell(row, 2)) if off else (FULL_DAY, FULL_DAY)
        if not block:
            warnings.append(f"{where}: не розібрано блок «{cell(row, 2)}» — пропущено")
            continue
        key = tuple(str(c) for c in row)
        if key in seen:
            continue
        seen.add(key)
        v = [num(cell(row, j + off)) for j in range(2, 9)]
        out.append(_rec(seller=seller["id"], date=_iso(date(cell(row, 0))), bulletin=bulletin,
                        hw=block[0], ho=block[1],
                        lotsOff=v[0], lotsSold=v[1], volSet=v[2], volSold=v[3],
                        minPrice=v[4], maxPrice=v[5], vwap=v[6], **{"from": start.isoformat(), "to": end.isoformat()}))
    return out, warnings


def parse_garpok(year_sheet: str, rows: list[list]) -> tuple[list[list], list[str]]:
    """Угоди Гарантованого покупця з листа-року: ціна УЕБ протягується на години блоку в дні відповідного типу."""
    out, warnings = [], []
    for i, row in enumerate(rows, start=2):
        if not any(str(c).strip() for c in row):
            continue
        where = f"ГарПок {year_sheet}, рядок {i}"
        block = parse_block(cell(row, 1))
        start, end = date(cell(row, 4)), date(cell(row, 5))
        price, mw = num(cell(row, 8)), num(cell(row, 7))
        if not block or not start or not end or price is None:
            warnings.append(f"{where}: не розібрано блок / період / ціну — пропущено")
            continue
        no = num(cell(row, 0))
        sold = price > 0  # ціна 0 — блок не продано
        out.append(_rec(seller="gp", date=None, bulletin=None, hw=block[0], ho=block[1],
                        volSet=num(cell(row, 11)), volSold=num(cell(row, 11)) if sold else 0,
                        minPrice=price, maxPrice=price, vwap=price,
                        mwFix=mw, no=f"{year_sheet}-{int(no) if no else i - 1}",
                        refProfit=num(cell(row, 14)), refRent=num(cell(row, 15)),
                        **{"from": start.isoformat(), "to": end.isoformat()}))
    return out, warnings


def parse_fees(rows: list[list]) -> dict[str, float]:
    """{"2026": 6.88, ...} — тариф ОР за рік (віднімається від ціни РДН)."""
    fees = {}
    for row in rows:
        d, fee = date(cell(row, 0)), num(cell(row, 1))
        if d and fee is not None:
            fees[str(d.year)] = fee
    return fees

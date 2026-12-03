"""Розбір листів таблиці «Аналітика торгів Атома» (торги УЕБ на продаж електроенергії).

Лист «Аналітика»: Date | Number | Lots_Off | Lots_Sold | Vol_set | Vol_sold | Min_price |
                  Max_price | VWAP | From | To | Days | DAM_Avg_Price
Лист «Номер аукціону», колонки J:K: рік (01.01.YYYY) | комісія (тариф ОР) РДН, грн/МВт·год.
"""
from __future__ import annotations

import datetime as dt

from sheets import cell, date, num

SPREADSHEET_ID = "1AeGqSxzQx6T0arXHRtPmsGoAi3cLhirFV2fl7dyPg0A"
AUCTIONS_RANGE = "'Аналітика'!A2:M"
FEES_RANGE = "'Номер аукціону'!J2:K"

# порядок полів у рядку data.js (масиви компактніші за словники)
FIELDS = ("date", "bulletin", "lotsOff", "lotsSold", "volSet", "volSold",
          "minPrice", "maxPrice", "vwap", "from", "to", "days", "damSheet")


def _iso(d: dt.date | None) -> str | None:
    return d.isoformat() if d else None


def parse_auctions(rows: list[list]) -> tuple[list[list], list[str]]:
    """Повертає (рядки у порядку FIELDS, попередження). Повні дублікати рядків прибираються."""
    out, seen, warnings = [], set(), []
    for i, row in enumerate(rows, start=2):
        bulletin = str(cell(row, 1)).strip()
        start, end = date(cell(row, 9)), date(cell(row, 10))
        if not bulletin:
            continue
        if not start or not end:
            warnings.append(f"Рядок {i} ({bulletin}): немає періоду поставки — пропущено")
            continue
        key = tuple(str(c) for c in row)
        if key in seen:
            continue
        seen.add(key)
        days = num(cell(row, 11)) or (end - start).days + 1
        rec = [
            _iso(date(cell(row, 0))), bulletin,
            num(cell(row, 2)), num(cell(row, 3)), num(cell(row, 4)), num(cell(row, 5)),
            num(cell(row, 6)), num(cell(row, 7)), num(cell(row, 8)),
            start.isoformat(), end.isoformat(), int(days), num(cell(row, 12)),
        ]
        out.append(rec)
    out.sort(key=lambda r: (r[0] or "", r[9]))
    return out, warnings


def parse_fees(rows: list[list]) -> dict[str, float]:
    """{"2026": 6.88, ...} — тариф ОР за рік (віднімається від ціни РДН)."""
    fees = {}
    for row in rows:
        d, fee = date(cell(row, 0)), num(cell(row, 1))
        if d and fee is not None:
            fees[str(d.year)] = fee
    return fees

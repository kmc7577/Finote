"""Collect FSC stock-price history by short code and date range."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import xml.etree.ElementTree as ET

from collector import Denied, FIELDS, Invalid, SERVICES, fetch, flags

FIELDS = FIELDS["stock"].split()
COLUMNS = [*FIELDS, "issues"]
STOCK_ENDPOINT = SERVICES["stock"]


def read_page(raw, code, start, stop):
    if b"<!DOCTYPE" in raw.upper():
        raise Invalid("Unexpected XML document type")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        raise Invalid("Invalid XML response") from None
    status = root.findtext("header/resultCode") or root.findtext(".//returnReasonCode")
    if status not in ("00", "0", "0000"):
        safe_status = status if re.fullmatch(r"[0-9]{1,4}", status or "") else "unknown"
        raise Denied(f"FSC result {safe_status}")
    try:
        count, page, width = (
            int(root.findtext(f"body/{key}", "")) for key in ("totalCount", "pageNo", "numOfRows")
        )
    except ValueError:
        raise Invalid("Invalid FSC pagination metadata") from None
    rows = []
    for item in root.findall("body/items/item"):
        row = {field: (item.findtext(field) or "").strip() for field in FIELDS}
        row["srtnCd"] = row["srtnCd"].removeprefix("A") if len(row["srtnCd"]) == 7 else row["srtnCd"]
        if row["srtnCd"] != code or not re.fullmatch(r"[0-9]{8}", row["basDt"]):
            raise Invalid("Response changed the requested code or returned an invalid date")
        if not start <= row["basDt"] < stop:
            raise Invalid("Response returned a date outside the requested interval")
        rows.append(row)
    return count, page, width, rows


def collect_code(code, start, stop, key, size):
    page = 1
    total = None
    rows = {}
    filters = dict(srtnCd=code, beginBasDt=start, endBasDt=stop)
    while True:
        raw = fetch("stock", None, page, size, key, filters=filters)
        count, index, width, records = read_page(raw, code, start, stop)
        if (not 0 <= count <= 100000 or total not in (None, count) or index != page
                or not 0 < width <= size or len(records) != min(width, count - len(rows))
                or (page > 1 and width != size)):
            raise Invalid("Inconsistent FSC pagination metadata or row count")
        total = count
        for row in records:
            day = row["basDt"]
            if day in rows:
                raise Invalid("Duplicate FSC code and date")
            rows[day] = row
        if len(rows) == total:
            return rows, total, page
        size = width
        page += 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--codes", required=True)
    parser.add_argument("--start", required=True)
    parser.add_argument("--stop", required=True, help="exclusive date")
    parser.add_argument("--db", required=True, type=Path)
    parser.add_argument("--page-size", type=int, default=2000)
    args = parser.parse_args()
    codes = sorted(set(args.codes.split(",")))
    if not all(re.fullmatch(r"[A-Z0-9]{6}", code) for code in codes):
        parser.error("Invalid stock code")
    for bound in (args.start, args.stop):
        if not re.fullmatch(r"[0-9]{8}", bound):
            parser.error("Dates must have YYYYMMDD form")
        datetime.strptime(bound, "%Y%m%d")
    if args.start >= args.stop or not 1 <= args.page_size <= 10000:
        parser.error("Invalid date interval or page size")
    key = os.environ.get("FSC_STOCK_SERVICE_KEY")
    if not key:
        parser.error("Missing FSC_STOCK_SERVICE_KEY")
    os.umask(0o077)
    with sqlite3.connect(args.db) as db:
        db.execute("CREATE TABLE IF NOT EXISTS stock_rows ("
                   + ", ".join(field + " TEXT NOT NULL" for field in COLUMNS)
                   + ", PRIMARY KEY (srtnCd, basDt))")
        db.execute("""CREATE TABLE IF NOT EXISTS stock_requests (
            srtnCd TEXT NOT NULL, beginBasDt TEXT NOT NULL, endBasDt TEXT NOT NULL,
            endpoint TEXT NOT NULL, retrieved_utc TEXT NOT NULL, requested_rows INTEGER NOT NULL,
            total_count INTEGER, pages INTEGER, status TEXT NOT NULL,
            PRIMARY KEY (srtnCd, beginBasDt, endBasDt))""")
        failures = 0
        for code in codes:
            issues = Counter()
            try:
                rows, total, pages = collect_code(code, args.start, args.stop, key, args.page_size)
                status = "ok"
            except Invalid as exc:
                rows, total, pages, status = {}, None, None, str(exc)
                failures += 1
            with db:
                if status == "ok":
                    for row in rows.values():
                        problems = flags("stock", row)
                        issues.update(problems)
                        db.execute("INSERT OR REPLACE INTO stock_rows VALUES ("
                                   + ", ".join("?" for _ in COLUMNS) + ")",
                                   (*(row[field] for field in FIELDS), json.dumps(problems)))
                db.execute("INSERT OR REPLACE INTO stock_requests VALUES (?,?,?,?,?,?,?,?,?)",
                           (code, args.start, args.stop, STOCK_ENDPOINT,
                            datetime.now(timezone.utc).isoformat(),
                            args.page_size, total, pages, status))
            print(json.dumps(dict(code=code, status=status, count=total, pages=pages,
                                  first=min(rows, default=None), last=max(rows, default=None),
                                  issues=dict(issues))), flush=True)
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())

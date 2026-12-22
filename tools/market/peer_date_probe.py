"""Collect stock records for selected codes via separate date-only requests."""
import argparse
import json
import os
from pathlib import Path
import sqlite3

from collector import Invalid, fetch, flags, pages
from collect_stock_range import COLUMNS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', type=Path, required=True)
    parser.add_argument('--codes', required=True)
    parser.add_argument('--days', required=True)
    args = parser.parse_args()
    codes = set(args.codes.split(','))
    key = os.environ['FSC_STOCK_SERVICE_KEY']
    os.umask(0o077)
    with sqlite3.connect(args.db) as db:
        db.execute("CREATE TABLE stock_rows ("
                   + ", ".join(field + " TEXT NOT NULL" for field in COLUMNS)
                   + ", PRIMARY KEY (srtnCd, basDt))")
        db.execute('CREATE TABLE samples(day TEXT PRIMARY KEY, source_count INTEGER, retained_count INTEGER, status TEXT)')
        failed = False
        for day in args.days.split(','):
            try:
                rows = pages('stock', day, lambda kind, date, page, size: fetch(kind, date, page, size, key))
                status = 'ok'
                source_count = len(rows)
            except Invalid as exc:
                rows = {}
                status = str(exc)
                source_count = None
                failed = True
            selected = [rows[code] for code in sorted(rows.keys() & codes)]
            db.executemany("INSERT INTO stock_rows VALUES (" + ", ".join("?" for _ in COLUMNS) + ")",
                           [(*(row[field] for field in COLUMNS[:-1]), json.dumps(flags('stock', row)))
                            for row in selected])
            db.execute('INSERT INTO samples VALUES(?,?,?,?)', (day, source_count, len(selected), status))
            print(json.dumps(dict(day=day, source_count=source_count, retained_count=len(selected), status=status)),
                  flush=True)
    raise SystemExit(int(failed))


if __name__ == '__main__':
    main()

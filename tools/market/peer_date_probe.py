"""Collect stock records for selected codes via separate date-only requests."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sqlite3
from xml.etree import ElementTree

from collector import Denied, Invalid, fetch, flags, pages
from collect_stock_range import COLUMNS


def daily_plan(args, parser):
    if args.plan:
        if args.codes or args.days:
            parser.error('A date plan cannot be combined with individual day and code lists')
        plan = json.loads(args.plan)
    else:
        if not (args.codes and args.days):
            parser.error('Provide both --codes and --days, or use --plan')
        plan = {day: args.codes.split(',') for day in args.days.split(',')}
    if not isinstance(plan, dict) or not plan:
        parser.error('Date plan must associate dates with code lists')
    for day, codes in plan.items():
        if not re.fullmatch(r'[0-9]{8}', day) or not isinstance(codes, list) or not codes:
            parser.error('Invalid date plan entry')
        datetime.strptime(day, '%Y%m%d')
        if not all(isinstance(code, str) and re.fullmatch(r'[A-Z0-9]{6}', code) for code in codes):
            parser.error('Invalid stock code in date plan')
        if len(set(codes)) != len(codes):
            parser.error('Duplicate stock code in date plan')
    return plan


def quota_exceeded(raw):
    if raw is None or b'<!DOCTYPE' in raw.upper():
        return False
    try:
        response = ElementTree.fromstring(raw)
    except ElementTree.ParseError:
        return False
    code = response.findtext('header/resultCode') or response.findtext('.//returnReasonCode')
    return bool(re.fullmatch(r'0{0,2}22', code or ''))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', type=Path, required=True)
    parser.add_argument('--codes')
    parser.add_argument('--days')
    parser.add_argument('--plan')
    args = parser.parse_args()
    plan = daily_plan(args, parser)
    key = os.environ['FSC_STOCK_SERVICE_KEY']
    os.umask(0o077)
    with sqlite3.connect(args.db) as db:
        db.execute("CREATE TABLE stock_rows ("
                   + ", ".join(field + " TEXT NOT NULL" for field in COLUMNS)
                   + ", PRIMARY KEY (srtnCd, basDt))")
        db.execute('CREATE TABLE samples(day TEXT PRIMARY KEY, source_count INTEGER, retained_count INTEGER, status TEXT)')
        db.execute("""CREATE TABLE sample_requests(
            day TEXT NOT NULL, code TEXT NOT NULL, status TEXT NOT NULL, retrieved_utc TEXT,
            PRIMARY KEY(day, code)
        )""")
        failed = limited = False
        for day, target in sorted(plan.items()):
            raw_page = None

            def request_page(kind, date, page, size):
                nonlocal raw_page
                raw_page = None
                raw_page = fetch(kind, date, page, size, key)
                return raw_page

            if limited:
                rows = {}
                status = 'not_requested_after_quota'
                source_count = None
                timestamp = None
            else:
                try:
                    rows = pages('stock', day, request_page)
                    status = 'ok'
                    source_count = len(rows)
                except Invalid as exc:
                    limited = isinstance(exc, Denied) and quota_exceeded(raw_page)
                    rows = {}
                    status = 'FSC result 22' if limited else str(exc)
                    source_count = None
                    failed = True
                timestamp = datetime.now(timezone.utc).isoformat()
            selected = [rows[code] for code in sorted(rows.keys() & set(target))]
            with db:
                db.executemany("INSERT INTO stock_rows VALUES (" + ", ".join("?" for _ in COLUMNS) + ")",
                               [(*(row[field] for field in COLUMNS[:-1]), json.dumps(flags('stock', row)))
                                for row in selected])
                db.execute('INSERT INTO samples VALUES(?,?,?,?)', (day, source_count, len(selected), status))
                db.executemany('INSERT INTO sample_requests VALUES(?,?,?,?)',
                               [(day, code, 'found' if code in rows else 'absent' if status == 'ok' else status, timestamp)
                                for code in sorted(target)])
            print(json.dumps(dict(day=day, source_count=source_count, retained_count=len(selected), status=status)),
                  flush=True)
    raise SystemExit(int(failed))


if __name__ == '__main__':
    main()

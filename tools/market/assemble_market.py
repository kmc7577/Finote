"""Consolidate and validate private FSC stock artifacts with reproducible provenance."""
import argparse
from collections import Counter, defaultdict
from datetime import datetime
import json
import os
from pathlib import Path
import sqlite3

from collect_stock_range import COLUMNS
ENDPOINT = 'GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3'
START, STOP = '20211222', '20261201'


def read_only(path):
    return sqlite3.connect(path.resolve(strict=True).as_uri()+'?mode=ro', uri=True)


def assemble(shards, target, manifest):
    plan = json.loads(manifest.read_text())
    allowed = set(plan['external'])
    if not allowed or not shards or target.exists() or any(target.with_suffix(s).exists() for s in (".provenance.json",".month-coverage.json")):
        raise ValueError("Need a nonempty manifest, inputs and an unused destination")
    market_days = {date.replace('-','') for date in plan['periods']}
    source_records, requests, rows, schemas = [], {}, {}, {}
    errors = Counter()
    order_map = {}
    for shard in shards:
        with read_only(shard) as db:
            if db.execute('pragma integrity_check').fetchone() != ('ok',):
                raise ValueError(f'Integrity check failed: {shard.name}')
            current_schema = dict(db.execute("select name,sql from sqlite_master where type='table'"))
            if set(current_schema)!= {'stock_rows','stock_requests'} or schemas not in ({}, current_schema):
                raise ValueError(f'Unexpected table definitions: {shard.name}')
            schemas = current_schema
            order_map = {table:[x[1] for x in db.execute('pragma table_info('+table+')')] for table in schemas}
            db.row_factory = sqlite3.Row
            observed = defaultdict(set)
            for row in db.execute('select * from stock_rows'):
                code, day = row['srtnCd'], row['basDt']
                if code not in allowed or not START <= day < STOP:
                    raise ValueError(f'Unexpected FSC observation key {code} {day}')
                datetime.strptime(day, '%Y%m%d')
                observed[code].add(day)
                if rows.setdefault((code,day),tuple(row)) != tuple(row):
                    raise ValueError(f'Conflicting FSC observations for {code} {day}')
                errors.update(json.loads(row['issues']))
            validated = defaultdict(set)
            for row in db.execute('select * from stock_requests'):
                code, begin, end = row['srtnCd'], row['beginBasDt'], row['endBasDt']
                if code not in allowed or not START <= begin < end <= STOP or row['endpoint'] != ENDPOINT:
                    raise ValueError(f'Unexpected FSC request for {code} {begin}–{end}')
                datetime.fromisoformat(row['retrieved_utc'])
                if row['status'] != 'ok':
                    errors[f"Request: {row['status']}"] += 1
                    continue
                covered = {day for day in observed[code] if begin <= day < end}
                if len(covered) != row['total_count'] or row['pages'] < 1:
                    raise ValueError(f'FSC response count differs for {code} {begin}–{end}')
                validated[code].update(covered)
                requests.setdefault((code,begin,end),tuple(row))
                source_records.append(dict(code=code, start=begin, stop=end, collected=row['retrieved_utc'],
                                           source=ENDPOINT, artifact=str(shard), rows=len(covered)))
            if any(days-validated[code] for code,days in observed.items()):
                raise ValueError(f'Observations without validated FSC provenance: {shard.name}')
    if not schemas:
        raise ValueError('No stock artifacts found')
    temp = target.with_suffix('.tmp')
    if temp.exists():
        raise FileExistsError(temp)
    with sqlite3.connect(temp) as db:

        db.execute("CREATE TABLE IF NOT EXISTS stock_rows ("
                   + ", ".join(field + " TEXT NOT NULL" for field in COLUMNS)
                   + ", PRIMARY KEY (srtnCd, basDt))")
        db.execute("""CREATE TABLE IF NOT EXISTS stock_requests (
            srtnCd TEXT NOT NULL, beginBasDt TEXT NOT NULL, endBasDt TEXT NOT NULL,
            endpoint TEXT NOT NULL, retrieved_utc TEXT NOT NULL, requested_rows INTEGER NOT NULL,
            total_count INTEGER, pages INTEGER, status TEXT NOT NULL,
            PRIMARY KEY (srtnCd, beginBasDt, endBasDt))""")
        if any([x[1] for x in db.execute('pragma table_info('+table+')')] != order for table,order in order_map.items()):
            raise ValueError('Unexpected column order')
        db.executemany('insert into stock_rows values ('+','.join('?' for _ in range(16))+')', rows.values())
        db.executemany('insert into stock_requests values (?,?,?,?,?,?,?,?,?)', requests.values())
        if db.execute('pragma integrity_check').fetchone() != ('ok',):
            raise ValueError('Integrated FSC SQLite failed integrity check')
    temp.replace(target)
    counts = Counter(code for code,day in rows if day in market_days)
    coverage = {code:counts[code] for code in sorted(allowed)}
    observed_by_code = defaultdict(set)
    for code,day in rows:
        observed_by_code[code].add(day)
    periods = sorted(market_days)
    month_coverage = {code:{str(width):len(observed_by_code[code] & set(periods[-width:])) for width in (12,36,60)}
                      for code in sorted(allowed)}
    monthly = target.with_suffix('.month-coverage.json')
    monthly_temp = monthly.with_suffix('.tmp')
    monthly_temp.write_text(json.dumps(month_coverage))
    monthly_temp.replace(monthly)
    metadata = dict(stock_path=str(target), shards=len(shards), coverage=coverage, requests=source_records, flags=dict(errors))
    meta = target.with_suffix('.provenance.json')
    tmp_meta = meta.with_suffix('.tmp')
    tmp_meta.write_text(json.dumps(metadata,ensure_ascii=False))
    tmp_meta.replace(meta)
    print('FSC artifacts:', len(shards), 'Stock observations:', len(rows), 'Coverage by number of month-end observations:', dict(sorted(Counter(coverage.values()).items())), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target', type=Path, required=True)
    parser.add_argument('--artifacts', type=Path, required=True)
    parser.add_argument('--plan', type=Path, required=True)
    args = parser.parse_args()
    assemble(sorted(args.artifacts.glob('*/*.sqlite')), args.target, args.plan)


if __name__ == '__main__':
    os.umask(0o077)
    main()

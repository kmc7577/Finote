"""Select the FSC page size from a real response and collect approved sessions."""
import argparse
from datetime import date
import json
import os
from pathlib import Path
import sqlite3

from collector import Invalid, collect, fetch, init, pages

SERVICES = ('stock', 'listing')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--codes', required=True)
    parser.add_argument('--sessions', required=True)
    parser.add_argument('--db', required=True,type=Path)
    args = parser.parse_args()
    codes = set(args.codes.split(','))
    sessions = sorted({date.fromisoformat(day).strftime('%Y%m%d') for day in args.sessions.split(',')})
    if len(codes) != 200 or not 1 <= len(sessions) <= 23:
        raise SystemExit('종목·거래일 범위 확인')
    keys = {service:os.environ.get('FSC_'+service.upper()+'_SERVICE_KEY') for service in SERVICES}
    if not all(keys.values()):
        raise SystemExit('FSC 인증 설정 필요')

    def request(kind, day, page, size):
        return fetch(kind,day,page,size,keys[kind])

    os.umask(0o077)
    with sqlite3.connect(args.db) as db:
        init(db)
        for kind in SERVICES:
            try:
                probe = pages(kind,sessions[0],request,size=3000)
                page_size = 3000 if probe else 1000
            except Invalid:
                page_size = 1000
            print(kind,'page_size',page_size,flush=True)
            result = collect(db,codes,sessions,[kind],request,page_size=page_size)
            print(kind,json.dumps(result),flush=True)
            if result['errors']:
                raise SystemExit(1)

if __name__ == '__main__':
    main()

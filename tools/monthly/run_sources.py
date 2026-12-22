"""Stage FSC and DART inputs in a private directory using approved transports."""
import argparse
from datetime import datetime
import importlib
import json
import os
from pathlib import Path

from collector import KST
from dart_archive import Archive, RULES, encoded, replace_cache
from dart_collector import collect_detail, collect_list, collect_original
from fsc_update import stock_day
from recovery import day, require
from run_update import checked_path


def collect_day(plan, directory, market_request, dart_request, *, page_size=1000):
    stamp = plan['day']
    day(stamp)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    codes = set(plan['corporations'])
    require(bool(codes), 'missing stock scope')
    exclusions = plan.get('excused', {})
    require(exclusions.keys() <= codes and all(reason in ('prelisting','delisted','confirmed_suspension')
                                              for reason in exclusions.values()), 'invalid listing scope')
    archive = Archive(directory / 'receipts.sqlite')
    filings, market = [], None
    try:
        for code, corp in sorted(plan['corporations'].items()):
            # A missing mapping is a blocking source gap. A mapped corporation may have no filings.
            require(isinstance(corp, str) and len(corp) == 8 and corp.isdecimal(), 'corporation mapping gap')
            notices = collect_list(dart_request, archive, directory, code, corp, stamp, stamp)
            filings.extend({'code': code, 'receipt': row['rcept_no'],
                            'period': archive.period(code, row['rcept_no'])} for row in notices)
            documents = set(plan.get('documents', {}).get(code, []))
            documents.update(row['rcept_no'] for row in notices if archive.period(code, row['rcept_no']))
            for receipt in sorted(documents):
                collect_original(dart_request, archive, directory, code, receipt)
            for detail in plan.get('details', {}).get(code, []):
                collect_detail(dart_request, archive, directory, code, corp,
                               detail['year'], detail['report'], detail['scope'])
        session = plan['session']
        require(session in ('open', 'closed'), 'unconfirmed session calendar')
        if session == 'open':
            market = stock_day(stamp, codes - exclusions.keys(), market_request, page_size=page_size)
        staged = dict(day=stamp, rules=RULES, session=session, fscReady=market is not None, dartReady=True,
                      filings=filings, covered=sorted(market or ()), excused=exclusions, observations=[])
        if market is not None:
            # The financial normalizer must match the relevant receipt and share class before use.
            replace_cache(directory / f'stock-{stamp}.json', encoded(dict(source='FSC stock', currency='KRW',
                                                                        unit='shares', rows=market)))
        replace_cache(directory / f'sources-{stamp}.json', encoded(staged))
        return dict(day=stamp, marketCount=len(market or ()), filings=len(filings),
                    ready=session == 'closed' or market is not None)
    finally:
        archive.db.close()


def transport(reference):
    module, name = reference.split(':', 1)
    return getattr(importlib.import_module(module), name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', type=Path, required=True)
    parser.add_argument('--private', type=Path, required=True)
    parser.add_argument('--fsc-transport', required=True, help='approved callable in module:function form')
    parser.add_argument('--dart-transport', required=True, help='approved callable in module:function form')
    args = parser.parse_args()
    os.umask(0o077)
    plan = json.loads(checked_path(args.plan).read_text())
    require(plan['day'] < datetime.now(KST).strftime('%Y%m%d'),
            'session still in progress')
    try:
        status = collect_day(plan, checked_path(args.private), transport(args.fsc_transport),
                             transport(args.dart_transport))
    except Exception:
        parser.exit(1, 'Source collection failed. Review the private source configuration.\n')
    print(json.dumps(status))
    return 0 if status['ready'] else 1


if __name__ == '__main__':
    raise SystemExit(main())

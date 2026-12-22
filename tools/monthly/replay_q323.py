"""Replay the private Q3.23 archive from a workspace outputs directory."""
import argparse
from collections import Counter
from contextlib import closing
import gzip
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import xml.etree.ElementTree as ET

from collector import FIELDS
from dart_archive import Archive, encoded, replace_cache
from dart_collector import collect_list, collect_original
from fsc_update import stock_day
from recovery import Receipts, require, weighted
from reconcile import book_ratio, capital_event
from run_update import checked_path
from update import Checkpoint

MARKET = ('naru-market-private/stock-range/stock-range.sqlite', 'naru-peer39/market/peer-stock.sqlite',
          'naru-q313/market/stock.sqlite', 'naru-q320/collect/stock.sqlite')
PILOT = ('005930', '271560', '000990', '471820')


def readonly(path):
    return closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True))


def read(path):
    return json.loads(path.read_bytes())


def gate(passed):
    if not passed:
        raise RuntimeError('simulated failure after staging')


def replay_archived_receipts(root, destination, codes):
    """Re-ingest the stored response bytes; resends must not increase cardinality."""
    archive = Receipts(destination / 'replayed-receipts.sqlite')
    imported = 0
    with readonly(root / 'naru-repair/work/receipts.sqlite') as source, archive.db:
        for code, period, kind, receipt, digest, name, compressed in source.execute('SELECT * FROM snapshots'):
            if code not in codes:
                continue
            archive.store(code, period, kind, compressed, name)
            saved = archive.db.execute('''SELECT compressed FROM snapshots WHERE
                code=? AND period=? AND kind=? AND receipt=? AND digest=?''',
                (code, period, kind, receipt, digest)).fetchone()
            require(saved and saved[0] == compressed, 'archived payload round trip')
            imported += 1
    require(archive.db.execute('SELECT count(*) FROM snapshots').fetchone()[0] == imported, 'duplicate archive rows')
    archive.db.close()
    return imported


def fsc_archive(root, day, codes):
    rows = {}
    fields = FIELDS['stock'].split()
    for path in MARKET:
        with readonly(root / path) as source:
            query = f'SELECT {", ".join(fields)} FROM stock_rows WHERE basDt=?'
            for values in source.execute(query, (day,)):
                row = dict(zip(fields, values))
                code = row['srtnCd']
                if code in codes:
                    same = rows.setdefault(code, row)
                    require(all(row[k] == same[k] for k in ('clpr','lstgStCnt','mrktTotAmt','trqu')),
                            'FSC archived market mismatch')
    return rows


def validate_fsc(stamp, rows, expected):
    def archived_xml(kind, day, page, size):
        root = ET.Element('response')
        ET.SubElement(ET.SubElement(root, 'header'), 'resultCode').text = '00'
        body = ET.SubElement(root, 'body')
        for key, value in {'totalCount':len(rows), 'numOfRows':size, 'pageNo':page}.items():
            ET.SubElement(body, key).text = str(value)
        items = ET.SubElement(body, 'items')
        for row in list(rows.values())[(page - 1) * size:page * size]:
            item = ET.SubElement(items, 'item')
            for key, value in row.items():
                ET.SubElement(item, key).text = value
        return ET.tostring(root)
    return stock_day(stamp, expected, archived_xml, page_size=200)


def replay_correction_and_shares(root, output):
    code, corp = '271560', '01164989'
    original, revision = '20220316001381', '20220323000300'
    relative = ('naru-market-private/dart-history/originals', 'naru-market-private/q37/original',
                'naru-q313/dart/originals', 'naru-peer39/dart/originals', 'naru-q320/collect/originals')
    result = {}
    private = output / 'orion-source-replay'
    private.mkdir(exist_ok=True)
    archive = Archive(private / 'receipts.sqlite')
    with readonly(root / 'naru-market-private/dart-history/financial.sqlite') as source:
        rows = source.execute('SELECT receipt,title,filed_date FROM filings WHERE code=? AND receipt IN (?,?)',
                              (code, original, revision)).fetchall()
    require(len(rows) == 2, 'Orion archived correction pair')
    for rc, title, filed in sorted(rows) + [max(rows)]:
        stamp = filed.replace('-', '')
        names = dict(corp_code=corp, stock_code=code, rcept_no=rc, rcept_dt=stamp, report_nm=title)
        path = next(root / base / f'{rc}.zip' for base in relative if (root / base / f'{rc}.zip').is_file())
        collect_list(lambda *_a, **_kw: dict(status='000', list=[names], total_count=1, total_page=1,
                                             page_no=1, page_count=100), archive, private, code, corp, stamp, stamp)
        payload = path.read_bytes()
        opened = collect_original(lambda *_a, **_kw: payload, archive, private, code, rc)
        require(opened.read_bytes() == payload, 'original bytes changed')
        result[rc] = hashlib.sha256(payload).hexdigest()
    require(result[original] != result[revision] and archive.db.execute(
        "SELECT count(*) FROM filing_evidence WHERE kind='document'").fetchone()[0] == 2,
        'Orion original and revision were not both retained')
    archive.db.close()
    code = '462860'
    previous, changed = [fsc_archive(root, stamp, {code})[code] for stamp in ('20250516', '20250519')]
    before, after = (int(row['lstgStCnt']) for row in (previous, changed))
    require(capital_event(before, after, 'bonus', ratio=3) == (3, 0)
            and capital_event(before, after, 'unconfirmed') is None, 'share change reconciliation')
    price, cap = (int(changed[key]) for key in ('clpr', 'mrktTotAmt'))
    share_evidence = dict(receipt='20250425000001', issued=before, outstanding=before, preferred_outstanding=0)
    require(book_ratio('20250519', share_evidence['receipt'], share_evidence, after, price, cap, 10**12) is None,
            'stale pre-change shares accepted')
    return dict(orionVerifiedDocuments=len(result), orionSameReceiptIdempotent=True,
                shareChangeDate='20250519', listedSharesRatio=after/before, staleSharesBlocked=True)


def q323_data(root):
    preparation = root / 'naru-q320'
    # Use the trusted local Q3.20/Q3.23 historical normalizer for read-only series extraction.
    sys.path.insert(0, str(preparation))
    os.chdir(preparation)
    from profiles import D, dates, get, keys, nr
    result = root / 'naru-repair/results'
    peers, checks, engine, recovered = (read(result / f'{k}.json')
                                        for k in ('peers', 'checks', 'engine', 'observations'))
    methods = {v: k for k, v in keys.items()}
    groups, series, filing_ids, periods = {}, {}, {}, {}
    for code, profile in peers.items():
        groups[code] = dict(peers=profile['peers'], years={})
        for method in profile['methods'].keys() | profile['missing'].keys():
            years = nr[code]['years'] if method == 'per-normal' else None
            groups[code]['years'][method] = years
            key = f'{method}:{years}' if years is not None else method
            for member in [code, *profile['peers']]:
                prior = series.setdefault(member, {})
                if key not in prior:
                    prior[key] = {t: v for t, v in get(member, methods[method], years).items() if t in dates}
    for row in recovered:
        code, day, method = (row[k] for k in ('code','day','method'))
        if method in series.get(code, {}):
            require(day not in series[code][method], 'recovery cannot change existing value')
            series[code][method][day] = row['value']
    for code, rows in D.items():
        if code in series:
            for row in rows.values():
                if receipt := row.get('receipt'):
                    require(filing_ids.setdefault(receipt, code) == code, 'same receipt used for different codes')
                    if row.get('period'):
                        require(periods.setdefault(receipt, row['period']) == row['period'], 'receipt period mismatch')
    return dates, groups, series, filing_ids, periods, D, peers, checks, engine, recovered


def replay(root, output, pilot):
    dates, groups, series, receipts, periods, observed, peers, checks, engine, repairs = q323_data(root)
    if pilot:
        groups = {code: groups[code] for code in PILOT}
        codes = {member for code, group in groups.items() for member in [code, *group['peers']]}
        needed = {(member, f'{method}:{years}' if years is not None else method) for code, group in groups.items()
                  for member in [code, *group['peers']] for method, years in group['years'].items()}
        series = {code: {method: history for method, history in series[code].items() if (code, method) in needed}
                  for code in codes}
    codes = set(series)
    history = {code: {m: {t: x for t, x in values.items() if t != dates[-1]}
                      for m, values in methods.items()} for code, methods in series.items()}
    day_end = dates[-1]
    observations = []
    source_filing = {(r['code'], r['method']): r['receipt'] for r in repairs if r['day'] == day_end}
    for code, methods in series.items():
        for key, values in methods.items():
            if day_end not in values:
                continue
            method, _, years = key.partition(':')
            receipt = source_filing.get((code, method)) or observed[code][day_end]['receipt']
            require(receipts.get(receipt) == code and receipt[:8] < day_end, 'receipt check')
            observations.append(dict(code=code, method=method, years=int(years) if years else None,
                                     receipt=receipt, period=periods.get(receipt), value=values[day_end]))
    archive_counts = {}
    archive = Archive(output / ('pilot-dart.sqlite' if pilot else 'full-dart.sqlite'))
    notices = {t: {} for t in ('20261127', '20261128', '20261129', '20261130')}
    for folder in ('naru-peer39/dart', 'naru-q313/dart', 'naru-q320/collect'):
        for code in sorted(codes):
            path = root / folder / 'lists' / f'{code}.gz'
            if not path.is_file():
                continue
            with gzip.open(path) as stream:
                filing_list = json.load(stream)['filings']
            for row in filing_list:
                if row['rcept_dt'] in notices:
                    require(archive.listing(code, row), 'conflicting November filing list')
                    notices[row['rcept_dt']][row['rcept_no']] = code
    with readonly(root / 'naru-market-private/dart-history/financial.sqlite') as source:
        for receipt, code, filed in source.execute(
                'SELECT receipt,code,filed_date FROM filings WHERE filed_date BETWEEN ? AND ?',
                ('2026-11-27', '2026-11-30')):
            if code in codes:
                notices[filed.replace('-', '')][receipt] = code
    archive_counts['windowListingReceipts'] = archive.db.execute('SELECT count(*) FROM filing_evidence').fetchone()[0]
    archive.db.close()
    rows = {t: fsc_archive(root, t, codes) for t in (*notices, '20261201')}
    items = []
    for stamp in notices:
        item = dict(day=stamp, dartReady=True, filings=[{'receipt': r, 'code': c, 'period': periods.get(r)}
                                                        for r,c in notices[stamp].items()],
                    observations=observations if stamp == day_end else [], normalizationReady=stamp == day_end)
        if stamp == day_end:
            item['missing'] = [(code, method, 'insufficient_evidence') for code, methods in series.items()
                               for method, history in methods.items() if day_end not in history]
        if stamp in ('20261128', '20261129'):
            require(not rows[stamp], 'weekend has quotes')
            item.update(session='closed', fscReady=False)
        else:
            require(validate_fsc(stamp, rows[stamp], codes), 'known historical session was incomplete')
            item.update(session='open', fscReady=True, covered=sorted(codes), excused={},
                        monthEndConfirmed=stamp == day_end, monthEndSource='FSC November final and December first archived sessions')
        items.append(item)
    require(bool(rows['20261201']), 'expected subsequent session evidence')
    fresh = ('pilot' if pilot else 'full') + '-'
    final_versions = []
    for mode in ('batch', 'resume'):
        checkpoint_path = output / f'{fresh}{mode}.sqlite'
        require(not checkpoint_path.exists(), 'select a fresh replay output directory')
        updater = Checkpoint(checkpoint_path)
        baseline = updater.seed(groups, dates[:-1], history, '20261126', 'q326-replay',
                                filings={r:c for r,c in receipts.items() if c in codes and r[:8] <= '20261126'},
                                periods={r:p for r,p in periods.items() if receipts[r] in codes and r[:8] <= '20261126'})
        for item in items:
            if mode == 'resume' and item['day'] == day_end:
                previous = updater.bundle()
                try:
                    updater.apply(item, 'q326-replay', check=lambda _:gate(False))
                except RuntimeError:
                    require(updater.bundle() == previous and updater.status(day_end)['pending'] == [day_end],
                            'previous bundle lost on interruption')
                else:
                    raise ValueError('failure injection did not run')
                updater.db.close()
                updater = Checkpoint(checkpoint_path)
            version = updater.apply(item, 'q326-replay')
            require(updater.apply(item, 'q326-replay') == version, 'duplicate run changed version')
            if item['day'] != day_end:
                require(version == baseline, 'unconfirmed month changed bundle')
        final = updater.bundle()
        new = dict(day='20261201', session='open', fscReady=True, dartReady=True, filings=[], observations=[],
                   covered=sorted(rows['20261201']), excused={})
        if codes - rows['20261201'].keys():
            try:
                updater.apply(new, 'q326-replay')
            except ValueError as error:
                require(str(error) == 'FSC incomplete stock scope' and updater.bundle() == final,
                        'partial session replaced the verified bundle')
            else:
                raise ValueError('partial session accepted')
        require(updater.status('20261201')['pending'] == ['20261201'], 'pending day missing')
        final_versions.append(final)
        updater.db.close()
    require(final_versions[0] == final_versions[1], 'resume and batch differ')
    final = final_versions[0]
    verification = Counter()
    for code, methods in final['groups'].items():
        expected = peers[code]['methods']
        require(methods.keys() == expected.keys(), 'baseline method coverage')
        for method, actual in methods.items():
            reference = expected[method]
            for key in ('own', 'values', 'dates', 'common', 'grade', 'weight'):
                require(actual[key] == reference[key], 'baseline multiple difference')
            verification['multiples'] += 1
            for choice in range(len(groups[code]['peers'])):
                require(weighted(actual, choice) == weighted(reference, choice), 'choice difference')
                verification['choices'] += 1
    replace_cache(output / f'{fresh}bundle.json', encoded(final))
    report = dict(mode='pilot' if pilot else 'full', groups=len(groups), codes=len(codes), marketCoverage={
        stamp:len(value) for stamp,value in rows.items()}, q323Methods=len(checks), q323Valued=sum(
        row['base'] is not None for row in engine.values()), q323Supplemented=len(repairs), verified=dict(verification),
        month=final['basisMonth'], batchAndResumeEqual=True, sameInputIdempotent=True, failedUpdateRetained=True,
        partialDecemberRejected=bool(codes - rows['20261201'].keys()), digest=final['version'], **archive_counts)
    report.update(replay_correction_and_shares(root, output))
    if not pilot:
        report['archivedResponses'] = replay_archived_receipts(root, output, codes)
    return report


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--archive-root', type=Path, required=True)
    args.add_argument('--output', type=Path, required=True)
    args.add_argument('--pilot', action='store_true')
    cfg = args.parse_args()
    os.umask(0o077)
    root, output = checked_path(cfg.archive_root.resolve()), checked_path(cfg.output.resolve())
    output.mkdir(parents=True, exist_ok=True)
    report = replay(root, output, cfg.pilot)
    name = 'pilot' if cfg.pilot else 'full'
    replace_cache(output / f'{name}-replay.json', encoded(report))
    print(json.dumps(report))


if __name__ == '__main__':
    main()

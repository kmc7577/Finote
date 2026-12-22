"""Save DART responses by receipt before advancing a mutable collector cache."""
import gzip
import hashlib
import io
import json
import os
import re
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

from recovery import Receipts, day, require

REPORT = re.compile(r'(?:사업보고서|반기보고서|분기보고서)\s*\(([0-9]{4})\.([0-9]{2})\)')
DART = 'https://opendart.fss.or.kr/api/'
RULES = 'naru-q326-v1'


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


class Archive(Receipts):
    def __init__(self, path):
        super().__init__(path)
        self.db.executescript('''CREATE TABLE IF NOT EXISTS filing_evidence(
            receipt TEXT NOT NULL, kind TEXT NOT NULL, digest TEXT NOT NULL, code TEXT NOT NULL,
            filed TEXT NOT NULL, period TEXT, currency TEXT, unit TEXT, source TEXT NOT NULL,
            rules TEXT NOT NULL, payload BLOB NOT NULL, PRIMARY KEY(receipt,kind,digest));
            CREATE TABLE IF NOT EXISTS metadata_conflicts(
                receipt TEXT NOT NULL, kind TEXT NOT NULL, digest TEXT NOT NULL, code TEXT NOT NULL,
                filed TEXT NOT NULL, period TEXT, source TEXT NOT NULL, payload BLOB NOT NULL,
                PRIMARY KEY(receipt,kind,digest))''')

    def _record(self, code, receipt, filed, period, kind, value, source, *, digest=None, currency=None, unit=None):
        require(bool(re.fullmatch(r'[0-9A-Z]{6}', code)), 'stock identity')
        require(bool(re.fullmatch(r'[0-9]{14}', receipt)), 'receipt identity')
        require(day(filed) == day(receipt[:8]), 'publication identity')
        if period is not None:
            require(day(period.replace('-', '') + '01') <= day(filed), 'reporting period')
        key = hashlib.sha256(digest if digest is not None else value).hexdigest()
        observed = self.db.execute('''SELECT code,filed,period FROM filing_evidence WHERE receipt=?''', (receipt,))
        if any((code, filed) != row[:2] or (period is not None and row[2] not in (None, period))
               for row in observed):
            self.db.execute('INSERT OR IGNORE INTO metadata_conflicts VALUES (?,?,?,?,?,?,?,?)',
                            (receipt, kind, key, code, filed, period, source, value))
            return False
        self.db.execute('INSERT OR IGNORE INTO filing_evidence VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                        (receipt, kind, key, code, filed, period, currency, unit, source, RULES, value))
        return not self.ambiguous(receipt, kind)

    def ambiguous(self, receipt, kind):
        conflict = self.db.execute('SELECT 1 FROM metadata_conflicts WHERE receipt=?', (receipt,)).fetchone()
        return bool(conflict) or self.db.execute(
            'SELECT count(*) FROM filing_evidence WHERE receipt=? AND kind=?', (receipt, kind)).fetchone()[0] > 1

    def listing(self, code, row):
        require(row.get('stock_code') in (None, '', code), 'listing code')
        match = REPORT.search(row['report_nm'])
        period = '-'.join(match.groups()) if match else None
        clean = {key: row[key] for key in ('corp_code', 'report_nm', 'rcept_no', 'rcept_dt')}
        # DART summary annotations such as `rm` can change when a later report arrives.
        with self.db:
            return self._record(code, row['rcept_no'], row['rcept_dt'], period, 'list', encoded(row),
                                DART + 'list.json', digest=encoded(clean))

    def period(self, code, receipt):
        row = self.db.execute('''SELECT period FROM filing_evidence WHERE receipt=? AND code=?
                                 AND kind='list' AND period IS NOT NULL''', (receipt, code)).fetchall()
        return row[0][0] if len(row) == 1 else None

    def detail(self, code, payload, kind, *, corp, year=None, report=None):
        if payload.get('status') == '013' and not payload.get('list'):
            return True
        require(kind in ('CFS', 'OFS', 'S'), 'detail kind')
        rows = payload.get('list') or []
        require(payload.get('status') == '000' and rows, 'empty detail')
        require(all(row.get('corp_code') == corp and row.get('stock_code') in (None, '', code)
                    and row.get('fs_div', kind) == kind
                    and (year is None or row.get('bsns_year', str(year)) == str(year))
                    and (report is None or row.get('reprt_code', report) == report) for row in rows),
                'detail identity')
        receipts = {row.get('rcept_no') for row in rows}
        require(len(receipts) == 1, 'mixed receipts')
        receipt = receipts.pop()
        require(isinstance(receipt, str) and len(receipt) == 14, 'detail receipt')
        period = self.period(code, receipt)
        if period is None:
            # Preserve the exact response without inferring non-December fiscal periods.
            # A later refreshed list will identify the period before use.
            require(not self.ambiguous(receipt, 'list'), 'ambiguous DART listing')
        endpoint = DART + ('stockTotqySttus.json' if kind == 'S' else 'fnlttSinglAcntAll.json')
        canonical = encoded(sorted(rows, key=encoded))
        currency = {row.get('currency') for row in rows if row.get('currency')}
        compressed = gzip.compress(encoded(payload), mtime=0)
        with self.db:
            clear = self._record(code, receipt, receipt[:8], period, kind, compressed, endpoint,
                                 digest=canonical, currency=next(iter(currency)) if len(currency) == 1 else None,
                                 unit='shares' if kind == 'S' else ('KRW' if currency == {'KRW'} else None))
            if period is not None:
                self.store(code, period, kind, gzip.compress(encoded({**payload, 'list': json.loads(canonical)}),
                                                            mtime=0), endpoint)
        return clear

    def original(self, code, receipt, raw):
        with ZipFile(io.BytesIO(raw)) as archive:
            entries = archive.namelist()
            require(entries.count(receipt + '.xml') == 1 and len(set(entries)) == len(entries), 'document identity')
            require(sum(info.file_size for info in archive.infolist()) <= 128_000_000, 'document size')
            digest = encoded({name: hashlib.sha256(archive.read(name)).hexdigest() for name in sorted(entries)})
        with self.db:
            return self._record(code, receipt, receipt[:8], self.period(code, receipt), 'document', raw,
                                DART + 'document.xml', digest=digest)

    def exact(self, code, period, kind, receipt, filed, asof):
        if self.ambiguous(receipt, 'list') or self.ambiguous(receipt, kind):
            return None
        return super().exact(code, period, kind, receipt, filed, asof)


def replace_cache(path, raw):
    """Replace atomically within a directory. Concurrent temporary files never collide."""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, prefix=f'.{path.name}.', delete=False) as stream:
        temporary = stream.name
        try:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
            os.replace(temporary, path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)


def save_detail(archive, path, code, payload, scope, **identity):
    clear = archive.detail(code, payload, scope, **identity)
    if clear and payload['status'] == '000' and archive.period(code, payload['list'][0]['rcept_no']) is None:
        return False
    if clear and payload['status'] == '000':
        replace_cache(path, gzip.compress(encoded(payload), mtime=0))
    return clear


def save_list(archive, path, code, payload):
    accepted = [archive.listing(code, row) for row in payload['filings']]
    if all(accepted):
        replace_cache(path, gzip.compress(encoded(payload), mtime=0))
        return True
    return False


def save_original(archive, path, code, receipt, raw):
    if archive.original(code, receipt, raw):
        replace_cache(path, raw)
        return True
    return False

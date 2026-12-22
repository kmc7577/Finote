import gzip
import io
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

from dart_archive import Archive
from dart_collector import collect_detail, collect_list, collect_original
from run_sources import collect_day
from update import Checkpoint

CODES = ('000001', '000002', '000003', '000004', '000005')
CORP = '00000001'
ORIGINAL = '20260319000001'
REVISION = '20260325000001'


def listing(receipt, title, *, code=CODES[0], corp=CORP):
    return dict(stock_code=code, corp_code=corp, report_nm=title, rcept_no=receipt, rcept_dt=receipt[:8])


def page(rows):
    return dict(status='000', list=rows, total_count=len(rows), total_page=1, page_no=1, page_count=100)


def detail(receipt, amount='12'):
    return dict(status='000', list=[dict(rcept_no=receipt, corp_code=CORP, thstrm_amount=amount,
                                       bsns_year='2025', reprt_code='11011', currency='KRW')])


def document(receipt, text):
    body = io.BytesIO()
    with ZipFile(body, 'w') as archive:
        archive.writestr(receipt + '.xml', text)
    return body.getvalue()


class DartTest(unittest.TestCase):
    def test_archive_before_cache_and_quarantine_changed_receipt(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            archive = Archive(path / 'archive.sqlite')
            rows = [listing(ORIGINAL, '사업보고서 (2025.12)'), listing(REVISION, '[기재정정]사업보고서 (2025.12)')]
            collect_list(lambda endpoint, **opts: page(rows), archive, path, CODES[0], CORP, '20260301', '20260331')
            request = lambda payload: lambda endpoint, **opts: payload
            for receipt in (ORIGINAL, REVISION, REVISION):
                data = detail(receipt)
                collect_detail(request(data), archive, path, CODES[0], CORP, 2025, '11011', 'CFS')
                collect_original(request(document(receipt, receipt)), archive, path, CODES[0], receipt)
            self.assertIsNone(archive.exact(CODES[0], '2025-12', 'CFS', REVISION, '20260325', '20260325'))
            self.assertEqual(archive.exact(CODES[0], '2025-12', 'CFS', ORIGINAL, '20260319', '20260325'), detail(ORIGINAL))
            self.assertEqual(archive.exact(CODES[0], '2025-12', 'CFS', REVISION, '20260325', '20260326'), detail(REVISION))
            cache = path / 'detail' / '000001-2025-11011-CFS.gz'
            with self.assertRaisesRegex(ValueError, 'quarantined'):
                collect_detail(request(detail(REVISION, '13')), archive, path, CODES[0], CORP, 2025, '11011', 'CFS')
            self.assertEqual(json.loads(gzip.decompress(cache.read_bytes())), detail(REVISION))
            self.assertIsNone(archive.exact(CODES[0], '2025-12', 'CFS', REVISION, '20260325', '20260326'))
            self.assertEqual(archive.db.execute('SELECT count(*) FROM filing_evidence').fetchone()[0], 7)
            archive.db.close()

    def test_closed_day_still_collects_filings_and_malformed_pages_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            plan = dict(day='20260325', corporations={CODES[0]: CORP}, session='closed')
            rows = [listing(REVISION, '[기재정정]사업보고서 (2025.12)')]
            def market(*args):
                self.fail('FSC called on confirmed holiday')
            raw = document(REVISION, '<DOCUMENT/>')

            def dart(endpoint, **params):
                if endpoint == 'list.json':
                    return page(rows)
                self.assertEqual(endpoint, 'document.xml')
                self.assertEqual(params, {'rcept_no': REVISION})
                return raw

            status = collect_day(plan, path, market, dart)
            self.assertEqual((path / 'originals' / f'{REVISION}.zip').read_bytes(), raw)
            self.assertTrue(status['ready'])
            self.assertEqual(status['filings'], 1)
            with self.assertRaisesRegex(ValueError, 'pagination'):
                collect_day(plan, path, market, lambda *_a, **_k: {**page(rows), 'total_count': 101})


class RollingTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.checkpoint = Checkpoint(Path(work.name) / 'checkpoint.sqlite')
        self.addCleanup(self.checkpoint.db.close)
        terms = dict(years={'per': None})
        self.groups = {CODES[0]: dict(peers=list(CODES[1:3]), **terms),
                       CODES[3]: dict(peers=[CODES[2], CODES[4]], **terms)}

    def seed(self):
        dates = [f'{year}{month:02}20' for year in range(2021, 2026) for month in range(1, 13)]
        data = {c: {'per': {d: 10 + i}} for i, (c, d) in enumerate(zip(CODES, dates))}
        for vals in data.values():
            v = next(iter(vals['per'].values()))
            vals['per'] = {d:v for d in dates}
        self.checkpoint.seed(self.groups, dates, data, '20251231', 'test-build',
                             filings={'20251219000001': CODES[2]})

    def open(self, stamp, **change):
        return dict(dict(day=stamp, dartReady=True, fscReady=True, session='open', observations=[], filings=[],
                         covered=list(CODES), excused={}), **change)

    def test_market_delay_duplicate_and_60_month_roll_without_observations(self):
        self.seed()
        original = self.checkpoint.bundle()
        jan1 = self.open('20260101', session='closed', fscReady=False)
        self.checkpoint.apply(jan1, 'test-build')
        delayed = self.open('20260102', fscReady=False)
        with self.assertRaisesRegex(ValueError, 'FSC not published'):
            self.checkpoint.apply(delayed, 'test-build')
        with self.assertRaisesRegex(ValueError, 'FSC incomplete'):
            self.checkpoint.apply(self.open('20260102', covered=list(CODES[:-1])), 'test-build')
        self.assertEqual(self.checkpoint.bundle(), original)
        # Seed the immediate predecessor for an isolated test of a month ending on a weekend.
        for stamp in range(2, 30):
            self.checkpoint.apply(self.open(f'202601{stamp:02}'), 'test-build')
        with self.assertRaisesRegex(ValueError, 'observations incomplete'):
            self.checkpoint.apply(self.open('20260130', normalizationReady=True), 'test-build')
        self.checkpoint.apply(self.open('20260130', normalizationReady=True, missing=[
            [code, 'per', 'insufficient_evidence'] for code in CODES]), 'test-build')
        self.checkpoint.apply(self.open('20260131', session='closed', fscReady=False), 'test-build')
        self.checkpoint.apply(self.open('20260201', session='closed', fscReady=False), 'test-build')
        day2 = self.open('20260202')
        version = self.checkpoint.apply(day2, 'test-build')
        self.assertEqual(self.checkpoint.apply(day2, 'test-build'), version)
        self.assertEqual(self.checkpoint.bundle()['basisMonth'], '202601')
        self.assertEqual(self.checkpoint.bundle()['groups'][CODES[0]]['per']['common'], 59)
        self.assertEqual(len(self.checkpoint._state()['calendar']), 60)

    def test_new_revision_takes_effect_only_next_open_session(self):
        self.seed()
        initial = '20251219000001'
        revised = '20260102000001'
        period = '2025-09'
        self.checkpoint.apply(self.open('20260101', filings=[]), 'test-build')
        self.checkpoint.apply(self.open('20260102', filings=[dict(code=CODES[2], receipt=revised, period=period)]), 'test-build')
        self.checkpoint.apply(self.open('20260103', session='closed', fscReady=False), 'test-build')
        self.checkpoint.apply(self.open('20260104', session='closed', fscReady=False), 'test-build')
        observation = dict(code=CODES[2], method='per', value=12, period=period, receipt=initial)
        with self.assertRaisesRegex(ValueError, 'stale, ambiguous or unknown'):
            self.checkpoint.apply(self.open('20260105', observations=[observation]), 'test-build')
        self.checkpoint.apply(self.open('20260105', observations=[dict(observation, receipt=revised)]), 'test-build')

    def test_shared_member_and_as_of_guard(self):
        self.seed()
        self.assertEqual(self.checkpoint.bundle()['members'][CODES[0]], list(CODES[1:3]))
        with self.assertRaisesRegex(ValueError, 'same-day filing'):
            self.checkpoint.apply(self.open('20260101', filings=[dict(code=CODES[2], receipt='20260101000001')],
                                            observations=[dict(code=CODES[2], method='per', value=12,
                                                               receipt='20260101000001')]), 'test-build')
        before = self.checkpoint.bundle()
        correction = dict(code=CODES[2], day='20251220', method='per', value=None,
                          receipt='20251219000001', review='review-1', source='exact statement')
        version = self.checkpoint.correct_month(correction, 'test-build')
        self.assertNotEqual(before['version'], version)
        for code in self.groups:
            self.assertEqual(self.checkpoint.bundle()['groups'][code]['per']['common'], 59)
        self.assertEqual(self.checkpoint.correct_month(correction, 'test-build'), version)
        with self.assertRaisesRegex(ValueError, 'lookahead'):
            self.checkpoint.correct_month(dict(correction, day='20251120', review='review-2'), 'test-build')


if __name__ == '__main__':
    unittest.main()

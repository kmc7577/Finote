import runpy
import tempfile
import unittest
from pathlib import Path

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/finote-families.py'))
classify = module['classify']


class ProductFamilyTests(unittest.TestCase):
    def test_first_product_exclusions_and_misleading_substrings(self):
        for ksic, product in [('46', '가스기기 판매'), ('26', '지주회사, 반도체'),
                              ('21', '치료제 개발, 의료기기'), ('26', '기타, 전자부품'),
                              ('64', '반도체'), ('26', '선박용 전자부품')]:
            self.assertIsNone(classify('123456', ksic, product), product)
        self.assertEqual(classify('123456', '26', '인쇄회로기판(PCB)용 전해동박')[1], '전지·회로 소재')
        self.assertEqual(classify('123456', '26', 'SMT(PCB 표면실장) 이송 및 추적장비')[0], 'equipment')

    def test_company_and_receipt_must_match_even_if_a_keyword_is_found(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            listing = folder / 'listing.xls'
            listing.write_text('<tr><td>가</td><td>시장</td><td>000001</td><td>업종</td><td>모바일게임</td></tr>', encoding='cp949')
            data = folder / 'issuers'
            data.write_text('["000001","가","58","20260301000001"]')
            r = dict(code='000001', name='가', receipt='20260301000001', pattern=None, models=['general'])
            def build(row):
                return dict(module['build'](listing, [row], data, None, folder))
            self.assertFalse(build({**r, 'name': '나'}))
            self.assertFalse(build({**r, 'receipt': '20260301000002'}))
            self.assertFalse(build({**r, 'models': ['loan']}))
            self.assertFalse(build({**r, 'pattern': 'game'}))
            self.assertEqual(build(r)['000001'][1:], ['game', '게임', False])
            (folder / r['receipt']).write_text('사업의 내용 모바일 게임')
            self.assertTrue(build(r)['000001'][3])

    def test_ambiguous_segment_is_rejected(self):
        row = ['2025', 'III', '표 578', '연결 부문표', '여행관련서비스부문', 10, '천원', 100]
        for data in ([], [row, row], [[*row[:6], '원', 100]], [[*row[:7], 9]]):
            with self.assertRaises(ValueError):
                module['segment']('032350', {'business_review': data})

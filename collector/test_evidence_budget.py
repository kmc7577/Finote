import csv
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import evidence_budget as eb
from test_business import table


class EvidenceBudget(unittest.TestCase):
    def test_plain_text_preserves_entities(self):
        self.assertEqual(eb.document_text("<P>A&amp;B</P><P>2,500 원</P>"), "A&B 2,500 원")

    def test_context_and_statement_extract(self):
        xml = ("<TITLE>II. 사업의 내용</TITLE><TITLE>2. 주요 제품</TITLE>"
               "<P>단위: 천원</P>" + table("품목|매출액", "장비|34", "합계|34")
               + "<TITLE>III. 재무에 관한 사항</TITLE><TITLE>2-2. 연결손익계산서</TITLE>"
               "<P>제3기 (단위: 원)</P>" + table("|제3기|제2기", "매출액|34000|100", "매출원가|22|10"))
        rows = {k: body for k, _, body in eb.blocks(xml, [[""]*5 + ["1"]], set(), {"표 2"})}
        self.assertIn("단위:천원", rows["대상표 1"])
        self.assertIn("합계 | 34", rows["대상표 1"])
        self.assertIn("제3기", rows["표 2"])
        self.assertIn("단위:원", rows["표 2"])
        self.assertIn("매출액 | 34000", rows["표 2"])
        self.assertNotIn("매출원가", rows["표 2"])

    @patch.object(eb, "count", len)
    def test_skip_oversized_block_without_cutting_rows(self):
        parts = [("표 1", 20, "123456789", 9), ("표 2", 10, "abc", 3)]
        text, picked, n = eb.select("헤더", parts, 7)
        self.assertEqual((text, list(picked), n), ("헤더\n\nabc", ["표 2"], 7))
        with self.assertRaises(ValueError):
            eb.select("헤더", parts, 1)

    def test_pick_smallest_matching_coverage(self):
        full = dict(totals=1, sources=2, included_leads=0, revenue_tables=1,
                    labels=3, tokens=1150, budget=1500)
        for change in (dict(sources=1, tokens=500), dict(tokens=1650, budget=3000),
                       dict(labels=2, tokens=780), dict(revenue_tables=0, tokens=600)):
            self.assertIs(eb.pick([full, dict(full, **change)]), full)

    def test_mixed_receipts_are_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            def write(name, *row):
                with (p / (name + ".csv")).open("w", newline="") as f:
                    csv.writer(f).writerows([[], row])
            write("status", "001", "회사", "20260101000001", "review")
            write("sha256", "001", "회사", "20260101000001", 100, "a")
            write("candidates", "001", "20260101000002")
            with self.assertRaisesRegex(ValueError, "receipt mismatch"):
                list(eb.jobs(p, p, [3000], None))

    def test_discover_uses_current_consolidated_notes(self):
        args = ["2.순수수료손익(연결)", "공시당기(단위:천원)", "공시금액수수료수익600"]
        self.assertGreater(eb.discovery_score(*args), 0)
        self.assertEqual(eb.discovery_score(args[0], "전기(단위:천원)", args[2]), 0)
        self.assertEqual(eb.discovery_score("2.순수수료손익", *args[1:]), 0)
        self.assertGreater(eb.discovery_score("3.영업부문(연결)", args[1], "매출액1200"), 0)

    @patch.object(eb, "measure")
    def test_withhold_first_then_score(self, mock_measure):
        metrics = [[""]*5 + ["표 2", "", "", "0"], [""]*5 + ["표 3", "", "", "14"]]
        mock_measure.return_value = [dict(locations="표 2 / 표 30", chosen=1)]
        out = eb.probe((None, None, None, [], metrics, [], [1500], None, True))[0]
        self.assertEqual(mock_measure.call_args.args[0][4], [])
        self.assertEqual((out["business"], out["sources"], out["missing"]), (2, 1, "표 3"))

    def test_wider_pass_skipped_only_if_complete(self):
        r = dict(sources=1, business=1, totals=2, statements=2, leads=1, included_leads=1,
                 labels=4, candidates=4, revenue_tables=1)
        self.assertTrue(eb.complete(r))
        for col in ["labels", "totals", "sources", "revenue_tables", "included_leads"]:
            self.assertFalse(eb.complete(dict(r, **{col: 0})))

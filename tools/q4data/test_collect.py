"""Regression checks for period, source, and unit boundaries."""
from datetime import date
from decimal import Decimal
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

from lxml import etree

from audit import reconcile
from collect import derive_matched_volume, ttm_rows
from dart_tables import Filing, Table, amount, annual_columns, expand_rows, read_archive
from public_sections import as_section, viewer_sections
from series import extract, reviewed_prices
from statements import extract as extract_statements


def filing(code="011200", receipt="20260318001444", end=date(2025, 12, 31), report="11011"):
    return Filing(code, receipt, receipt+".xml", "hash",
                  date(int(receipt[:4]), int(receipt[4:6]), int(receipt[6:8])),
                  date(end.year, 1, 1), end, report, "initial")


def xml(text):
    return etree.fromstring(text.encode())


class TestDartTables(unittest.TestCase):
    def test_amount_preserves_missing_and_refuses_intervals(self):
        self.assertEqual(amount("(1,230)"), Decimal("-1230"))
        self.assertEqual(amount("△ 4.5"), Decimal("-4.5"))
        self.assertIsNone(amount("1,000~2,000"))
        self.assertIsNone(amount("-"))
        self.assertEqual(amount("0"), Decimal("0"))

    def test_merges_keep_original_coordinates(self):
        doc = xml("""<TABLE><TR><TH ROWSPAN="2">품목</TH><TH COLSPAN="2">당기</TH></TR>
                          <TR><TH>수량</TH><TH>금액</TH></TR>
                          <TR><TD>제품</TD><TD>3</TD><TD>500</TD></TR></TABLE>""")
        self.assertEqual(expand_rows(doc), ((("품목", 1), ("당기", 2), ("당기", 2)),
                                            (("품목", 1), ("수량", 1), ("금액", 2)),
                                            (("제품", 1), ("3", 2), ("500", 3))))

    def test_current_term_absent_is_not_assigned_to_prior_year(self):
        header = ((("품목", 1), ("당기", 2), ("제49기", 3), ("제48기", 4)),)
        idx, periods = annual_columns(filing(), header)
        self.assertEqual(idx, 0)
        self.assertEqual({k: v[1].year for k, v in periods.items()}, {1: 2025, 2: 2024, 3: 2023})

    def test_regular_cover_and_amendment_metadata(self):
        report = """<DOCUMENT><DOCUMENT-NAME ACODE="11011">사업보고서</DOCUMENT-NAME>
          <CORRECTION/><COVER><TU AUNIT="PERIODFROM" AUNITVALUE="20250101"/>
          <TU AUNIT="PERIODTO" AUNITVALUE="20251231"/></COVER></DOCUMENT>"""
        record = filing()
        with tempfile.TemporaryDirectory() as data:
            path = Path(data) / "report.zip"
            with ZipFile(path, "w") as archive:
                archive.writestr(record.member, report)
                archive.writestr("other.xml", "<must_not_select/>")
            actual, document = read_archive(path, record.code, record.receipt, "20260301000001")
        self.assertEqual(actual.revision, "amendment")
        self.assertEqual(actual.prior_receipt, "20260301000001")
        self.assertEqual(document.tag, "DOCUMENT")

    def test_direct_shipping_volume_skips_capacity(self):
        report = xml("""<DOCUMENT><SECTION-2><TITLE>3. 원재료 및 생산설비</TITLE>
            <P>생산능력 및 실적</P><TABLE><TR><TH ROWSPAN="2">사업부문</TH><TH COLSPAN="2">당기</TH>
            <TH COLSPAN="2">제49기</TH><TH COLSPAN="2">제48기</TH></TR>
            <TR><TH>생산능력</TH><TH>생산실적</TH><TH>생산능력</TH><TH>생산실적</TH>
            <TH>생산능력</TH><TH>생산실적</TH></TR><TR><TD>컨테이너부문(TEU)</TD>
            <TD>700</TD><TD>100</TD><TD>600</TD><TD>99</TD><TD>500</TD><TD>101</TD></TR>
            </TABLE></SECTION-2></DOCUMENT>""")
        rows, _ = extract(filing(), report)
        self.assertEqual([(x["value"], x["period_end"].year, x["column"]) for x in rows],
                         [(100, 2025, 3), (99, 2024, 5), (101, 2023, 7)])

    def test_tagged_interim_does_not_add_standalone_quarter(self):
        doc = xml("""<DOCUMENT><TABLE-GROUP><TITLE>2-2. 연결 포괄손익계산서</TITLE>
          <TABLE><TR><TD>2026.01.01 부터 2026.09.30 까지</TD></TR><TR>
          <TD>2025.01.01 부터 2025.09.30 까지</TD></TR><TR><TD>(단위 : 백만원)</TD></TR></TABLE>
          <TABLE><TR><TH></TH><TH>3개월</TH><TH>누적</TH><TH>3개월</TH><TH>누적</TH></TR>
          <TR><TD>영업비용</TD><TD ACODE="ifrs-full_OperatingExpense">(20)</TD>
          <TD ACODE="ifrs-full_OperatingExpense">(56)</TD><TD ACODE="ifrs-full_OperatingExpense">(18)</TD>
          <TD ACODE="ifrs-full_OperatingExpense">(45)</TD></TR></TABLE></TABLE-GROUP></DOCUMENT>""")
        info = filing(end=date(2026, 9, 30), receipt="20261118000001", report="11013")
        values = list(extract_statements(info, doc))
        self.assertEqual([fact["value"] for fact in values], [-56_000_000, -45_000_000])
        self.assertEqual([fact["scope"] for fact in values], ["CFS:external", "CFS:external"])

    def test_older_fares_honor_disclosed_currency_and_thousands(self):
        original = ("여객", "국내선", "59")
        grid = (tuple((value, index+1) for index, value in enumerate(original)),)
        old_jin = Table("주요 제품", "7", 4, "가격 변동 (단위 : 천원/명)", (original,), grid)
        fare, = reviewed_prices(filing(code="272450"), old_jin, 0, 2,
                                (date(2024,1,1), date(2024,12,31), "FY"))
        self.assertEqual(fare["value"], 59_000)
        self.assertEqual(fare["raw_unit"], "천원/명")
        original = ("여객", "국내선(원/명) (USD/명)", "77,854 (60)")
        grid = (tuple((value, index+1) for index, value in enumerate(original)),)
        old_korean = Table("주요 제품", "7", 2, "가격 변동", (original,), grid)
        fare, = reviewed_prices(filing(code="003490"), old_korean, 0, 2,
                                (date(2023,1,1), date(2023,12,31), "FY"))
        self.assertEqual(fare["value"], 77_854)
        self.assertEqual(fare["original_value"], "77,854 (60)")


class TestRollups(unittest.TestCase):
    def make_row(self, amount, receipt, day, filed_date, term="YTD"):
        return dict(code="005930", product="메모리", metric="revenue", scope="CFS:external",
                    basis="제품과 용역", unit="KRW", value=Decimal(amount), period_kind=term,
                    period_start=date(day.year, 1, 1), period_end=day, receipt=receipt,
                    filed_date=filed_date, anchor="10", table=1, row=2, column=3)

    def test_ttm_rejects_unresolved_prior_recast(self):
        current = self.make_row(800, "20261118000003", date(2026,9,30), date(2026,11,18))
        comparative = self.make_row(350, "20261118000003", date(2025,9,30), date(2026,11,18))
        previous = self.make_row(400, "20251118000001", date(2025,9,30), date(2025,11,18))
        annual = self.make_row(500, "20260318000002", date(2025,12,31), date(2026,3,18), "FY")
        found, gaps = ttm_rows([current, comparative, previous, annual])
        self.assertEqual(found, [])
        self.assertIn("recast", gaps[0]["reason"])
        previous["value"] = Decimal(350)
        found, gaps = ttm_rows([current, comparative, previous, annual])
        self.assertEqual(gaps, [])
        self.assertEqual(found[0]["value"], 950)
        self.assertEqual(found[0]["period_start"], date(2025,10,1))

    def test_jin_air_volume_requires_matching_scope_and_period(self):
        ref = dict(self.make_row(1_000_000, "20260318000946", date(2025,12,31), date(2026,3,18), "FY"),
                   code="272450", product="여객 국내선", scope="OFS:carrier service")
        price = dict(ref, metric="price", unit="KRW/person", value=Decimal(1000))
        wrong = dict(ref, scope="CFS:external")
        self.assertFalse(list(derive_matched_volume([wrong, price])))
        fact, = derive_matched_volume([ref, price])
        self.assertEqual(fact["value"], 1000)
        self.assertEqual(fact["evidence_kind"], "derived_matching_rounded_revenue_and_price")
        self.assertIn(ref["receipt"], fact["secondary_reference"])

    def test_viewer_only_uses_requested_receipt(self):
        node = """var node2 = {}; node2['text'] = "2. 주요 제품 및 서비스";
        node2['rcpNo'] = "20260318001444"; node2['dcmNo'] = "1234"; node2['eleId'] = "2";
        node2['offset'] = "100"; node2['length'] = "500"; node2['dtd'] = "dart4.xsd";"""
        href = viewer_sections(node.encode(), "20260318001444")["products"][1]
        self.assertTrue(href.startswith("https://dart.fss.or.kr/report/viewer.do?"))
        self.assertFalse(viewer_sections(node.encode(), "20260318001445"))
        section = as_section("<html><body><p>가격 추이</p><table><tr><td>100</td></tr></table></body></html>".encode(),
                             "2. 주요 제품 및 서비스", "2")
        self.assertEqual(section.find(".//TABLE/TR/TD").text, "100")

    def test_reconciles_separate_expenses_and_other_operating_income(self):
        rows = dict(revenue=100, cogs=-50, sga=-20, research_and_development=-5,
                    other_operating_income=10, operating_income=35)
        status, method, difference = reconcile(rows)
        self.assertEqual(status, "exact")
        self.assertIn("research_and_development", method)
        self.assertEqual(difference, 0)


if __name__ == "__main__":
    unittest.main()

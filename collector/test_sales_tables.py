import unittest

from business import extract_business
from collect import extract
from sales_tables import fallback_cells, sales_table
from test_business import table

COVER = "<P>제3기 사업연도 2025.01.01부터 2025.12.31까지</P>"
INCOME = ("<TITLE>III. 재무에 관한 사항</TITLE><TITLE>2-2. 연결손익계산서</TITLE>"
          "<P>연결손익계산서 제3기 2025.01.01부터2025.12.31까지 (단위: 원)</P>"
          + table("|제3기|제2기", "매출액|100,000|90,000"))
PRODUCT = "<TITLE>II. 사업의 내용</TITLE><TITLE>2. 주요 제품 및 서비스</TITLE>"
ANNUAL = ["품목|2024년||제3기(2025년)|", "|매출액|비율|금액|비중",
          "장비|25|25%|60|60%", "부품|75|75%|40|40%", "합계|100|100%|100|100%"]
UNDATED = ["품목|매출액|비율", "장비|60|60%", "부품|40|40%", "계|100|100%"]


def parse(rows, context="(단위:천원)", facts=()):
    return sales_table([row.split("|") for row in rows], context, "2025", "3", facts)


def statements(xml):
    facts = []
    extract_business(xml, "26", "회사", facts)
    return facts


class SalesTables(unittest.TestCase):
    def test_cover_and_current_statement(self):
        facts = statements(COVER + INCOME)
        self.assertEqual(facts[0][0:3], ["2025", "연결", "제3기"])
        self.assertEqual(facts[0][-3:], ["매출액", 100000, "원"])
        self.assertEqual(statements(COVER + INCOME.replace("연결", "").replace("2-2", "4-2"))[0][1],
                         "별도·개별")
        for invalid in (COVER.replace("01.01", "04.01"), COVER.replace("12.31", "09.30"),
                        COVER.replace("2025", "2024")):
            self.assertFalse(statements(invalid + INCOME))
        for src, dst in [("제3기", "제2기"), ("원", "달러"), ("100,000", "-"), ("매출액", "매출원가")]:
            self.assertFalse(statements(COVER + INCOME.replace(src, dst, 1)))

    def test_long_amendment(self):
        self.assertEqual(statements(" " * 520000 + COVER + INCOME), statements(COVER + INCOME))
        self.assertFalse(statements(" " * 520000 + COVER.replace("01.01", "04.01") + INCOME))

    def test_current_column_and_year(self):
        self.assertEqual(parse(ANNUAL)[0][1:6], ["장비", 60, "천원", 100, 60])
        for period in ("2024년", "제2기(2025년)", "제3기(2024년)", "2025년반기", "2025년전망"):
            self.assertFalse(parse([ANNUAL[0].replace("제3기(2025년)", period)] + ANNUAL[1:]))
        self.assertFalse(parse(ANNUAL, "(단위:달러)"))
        self.assertFalse(parse(ANNUAL + ["조정|||4|4%"]))

    def test_reconciliation(self):
        for cell in ("장비|||60|59%", "장비|||61|61%", "장비||||60%", "장비|||-|60%",
                     "부품|||60|60%", "연결조정|||60|60%", "장비|||60|"):
            self.assertFalse(parse(ANNUAL[:2] + [cell] + ANNUAL[3:]))
        self.assertEqual(parse(ANNUAL[:2] + ["장비|||0|0%", "부품|||100|100%", ANNUAL[-1]])[0][2], 0)

    def test_undated_needs_independent_amount(self):
        facts = statements(COVER + INCOME)
        self.assertFalse(parse(UNDATED))
        self.assertEqual(parse(UNDATED, facts=facts)[0][6], "기간·범위 확인")
        for prefix in ("전기", "2024년", "제2기", "반기"):
            self.assertFalse(parse(UNDATED, prefix + "(단위:천원)", facts))
        self.assertFalse(parse(UNDATED, "(단위:원)", facts))
        for value, ok in [(100499, True), (100500, False), (99500, False)]:
            facts[0][6] = value
            self.assertEqual(bool(parse(UNDATED, facts=facts)), ok)
        facts[0][0] = "2024"
        facts[0][6] = 100000
        self.assertFalse(parse(UNDATED, facts=facts))

    def test_product_not_subsidiary(self):
        rows = ["품목|구분|2025년매출액|비율|제품설명", "주요종속회사|㈜가|60|60%|장비",
                "|㈜나|40|40%|부품", "계||100|100%|-"]
        self.assertEqual([r[1] for r in parse(rows)], ["장비", "부품"])
        self.assertFalse(parse([r.rsplit("|", 1)[0] for r in rows]))
        self.assertFalse(parse([r.replace("부품", "장비") for r in rows]))
        self.assertEqual(parse(["매출유형|구분|2025년매출액|비율", "제품|의류|60|60%",
                                "상품|골프공|40|40%", "계||100|100%"])[0][1], "의류")

    def test_candidate_provenance_and_exclusions(self):
        src = PRODUCT + table("사업부문|매출유형|품목|제3기", "절삭공구|제품|내수|10")
        self.assertEqual(extract(src)[1]["절삭공구"], ["제품", 1, 2, "사업부문"])
        for header in ("공사명", "수주일자", "발주처"):
            self.assertFalse(list(fallback_cells([("제품", [["매출유형", "제품군", header],
                                                            ["제품", "고객", "현장"]])], "41")))
        t = [("개요", [["건물명", "소재지"], ["A타워", "서울"]])]
        self.assertFalse(list(fallback_cells(t, "26")))
        self.assertEqual(list(fallback_cells(t, "681")), [(0, 1, 0, "건물명")])

    def test_exclude_financial_and_real_estate_sales(self):
        for industry, n in (("261", 1), ("641", 0), ("66", 0), ("681", 0)):
            groups = []
            extract(COVER + PRODUCT + "<P>(단위: 천원)</P>" + table(*ANNUAL), industry, sales=groups)
            self.assertEqual(len(groups), n)

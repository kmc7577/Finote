import unittest

from collect import extract


def report(rows, industry=""):
    xml = (
        "<SECTION-1><TITLE>II. 사업의 내용</TITLE>"
        "<TITLE>2. 주요 제품</TITLE><TABLE>" + rows + "</TABLE></SECTION-1><P>다음 장</P>"
    )
    return extract(xml, industry)


class AnnualReview(unittest.TestCase):
    def test_rowspan(self):
        rows = (
            "<TR><TH>구분</TH><TH>품목</TH></TR>"
            '<TR><TD ROWSPAN="2">제품</TD><TD>승용</TD></TR>'
            "<TR><TD>RV</TD></TR>"
        )
        parts, found = report(rows)
        self.assertEqual(list(found), ["승용", "RV"])
        self.assertEqual(found["RV"][2], 3)
        self.assertNotIn("다음 장", str(parts))

    def test_orders(self):
        _, found = report(
            "<TR><TH>품목</TH><TH>수주일자</TH><TH>수주잔고</TH></TR>"
            "<TR><TD>철도A</TD><TD>2025</TD><TD>100</TD></TR>"
        )
        self.assertFalse(found)

    def test_duplicate_and_elimination(self):
        _, found = report(
            "<TR><TH>품목</TH></TR><TR><TD>OLED 패널</TD></TR>"
            "<TR><TD>OLED패널</TD></TR><TR><TD>부문간 내부거래 제거 등</TD></TR>"
        )
        self.assertEqual(list(found), ["OLED 패널"])

    def test_bank_scope(self):
        rows = "<TR><TD>구분</TD><TD>내용</TD></TR><TR><TD>입출금통장</TD><TD>예금 상품</TD></TR>"
        self.assertFalse(report(rows)[1])
        self.assertIn("입출금통장", report(rows, "64121")[1])
        self.assertFalse(report(rows.replace("예금 상품", "일반 정보"), "64121")[1])

    def test_asset_scope(self):
        rows = (
            "<TR><TD>구 분</TD><TD>타워 A</TD></TR>"
            "<TR><TD>위치</TD><TD>서울</TD></TR>"
            "<TR><TD>주요 임차인</TD><TD>임차사</TD></TR>"
        )
        self.assertFalse(report(rows)[1])
        self.assertEqual(report(rows, "681")[1]["타워 A"][2], 1)
        self.assertFalse(report(rows.replace("위치", "기타"), "681")[1])

    def test_literal_text(self):
        self.assertIn(
            "<Manufacturing Excellence>", str(report("<TR><TD><Manufacturing Excellence></TD></TR>")[0])
        )

    def test_repeated_section_order(self):
        order = []
        xml = (
            "<SECTION-1><TITLE>II. 사업의 내용</TITLE><P>제조</P>"
            "<TITLE>주요 제품</TITLE><P>장비</P>"
            "<TITLE>사업의 개요</TITLE><P>금융</P></SECTION-1>"
        )
        sections, _ = extract(xml, order=order)
        self.assertEqual(order, [["개요", 0], ["제품", 0], ["개요", 1]])
        self.assertEqual(sections["개요"], "제조\n금융")

    def test_construction_excludes_projects(self):
        table = (
            "<TR><TH>사업부문</TH><TH>주요 생산 및 판매 제품 유형</TH><TH>구분</TH></TR>"
            "<TR><TD>건축</TD><TD>공동주택</TD><TD>국내</TD></TR>"
        )
        self.assertEqual(list(report(table, "41221")[1]), ["공동주택"])
        self.assertEqual(report(table, "641")[1], {})
        projects = (
            '<TR><TD COLSPAN="3">공사 현황</TD></TR>'
            "<TR><TH>품목</TH><TH>공사명</TH><TH>발주처</TH></TR>"
            "<TR><TD>공사현장</TD><TD>대형 공사</TD><TD>가상</TD></TR>"
        )
        self.assertEqual(report(projects, "41221")[1], {})

    def test_brokerage_segment_not_company(self):
        table = (
            "<TR><TH>사업부문</TH><TH>대상회사</TH><TH>설명</TH><TH>영업수익</TH></TR>"
            "<TR><TD>위탁매매부문</TD><TD>테스트증권</TD><TD>주식 매매</TD><TD>20</TD></TR>"
        )
        self.assertEqual(report(table, "66121")[1], {"위탁매매부문": ["제품", 1, 2, "사업부문"]})
        self.assertFalse(report(table, "41221")[1])

    def test_rental_metric_is_not_a_product(self):
        table = (
            "<TR><TH>구분</TH><TH>내용</TH></TR><TR><TD>위치</TD><TD>서울</TD></TR>"
            "<TR><TD>임대면적(평)</TD><TD>20</TD></TR>"
        )
        self.assertFalse(report(table, "68112")[1])
        self.assertEqual(
            list(report(table + "<TR><TD>자산명</TD><TD>타워 B</TD></TR>", "68112")[1]), ["타워 B"]
        )
        signals = []
        extract("<TITLE>II. 사업의 내용</TITLE><TABLE>" + table + "</TABLE>", "68112", signals=signals)
        self.assertEqual(signals, [["임대면적(평)", "개요", 1, 3, 1]])

    def test_new_headers_require_context(self):
        for industry, header, values, expected in [
            (
                "493",
                ["사업부문", "매출유형, 품목 등", "매출액(제1기)"],
                ["택배", "택배물류", "120"],
                "택배물류",
            ),
            (
                "47111",
                ["사업부문", "매출유형", "주요 재화 및 서비스"],
                ["백화점", "판매", "의류 등"],
                "의류 등",
            ),
            (
                "58211",
                ["IP", "플랫폼", "게임명", "수익 모델"],
                ["시리즈", "PC", "가상게임", "유료"],
                "가상게임",
            ),
        ]:
            table = "".join(
                "<TR>" + "".join("<TD>" + x + "</TD>" for x in row) + "</TR>" for row in [header, values]
            )
            self.assertEqual(list(report(table, industry)[1]), [expected])
            self.assertFalse(report(table, "001")[1])
            self.assertFalse(report(table.replace(header[0], "무관"), industry)[1])

    def test_lease_not_purchase(self):
        t = "<TR><TD>대상자산</TD><TD>가상빌딩</TD></TR><TR><TD>임차인(주1)</TD><TD>회사</TD></TR><TR><TD>임대료율</TD><TD>4%</TD></TR>"
        self.assertEqual(report(t, "68112")[1]["가상빌딩"][2], 1)
        self.assertFalse(report(t.replace("임대료율", "매매가"), "68112")[1])

    def test_marketing_and_subtotals(self):
        t = "<TR><TD>구분</TD></TR><TR><TD>제품</TD></TR><TR><TD>판촉</TD></TR><TR><TD>가격</TD></TR>"
        self.assertFalse(report(t)[1])
        t = "<TR><TH>품목</TH></TR>" + "".join(
            "<TR><TD>" + s + "</TD></TR>"
            for s in ["유통", "매출 총계", "설비, 내부거래 등", "지점 부문 합계(주1)", "내수단가"]
        )
        self.assertEqual(list(report(t)[1]), ["유통"])

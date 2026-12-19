import unittest

import dartdoc
from tests.fixtures import SAMPLE_PRODUCTS, SAMPLE_SALES, document, table, zip_bytes


class Decode(unittest.TestCase):
    def test_declared_utf8_and_cp949_fallback(self):
        text = '<?xml version="1.0" encoding="utf-8"?><DOCUMENT-NAME>사업보고서</DOCUMENT-NAME>'
        self.assertEqual(dartdoc.decode_xml(text.encode("utf-8"))[1], "utf-8")
        euc = text.replace("utf-8", "euc-kr").encode("cp949")
        t, enc, warns = dartdoc.decode_xml(euc)
        self.assertIn("사업보고서", t)
        self.assertEqual(enc, "cp949")
        mislabeled = text.encode("cp949")  # utf-8로 선언했지만 cp949 바이트
        t, enc, warns = dartdoc.decode_xml(mislabeled)
        self.assertIn("사업보고서", t)
        self.assertTrue(warns)

    def test_api_error_xml_is_not_a_filing(self):
        err = '<?xml version="1.0"?><result><status>014</status><message>파일이 존재하지 않습니다.</message></result>'.encode()
        with self.assertRaises(dartdoc.DocumentError) as cm:
            dartdoc.open_filing(err, "20260101000001")
        self.assertEqual(cm.exception.code, "api-014")

    def test_main_xml_is_the_receipt_file_not_the_audit_attachment(self):
        z = zip_bytes({"20260101000001_00760.xml": document([("1. 사업의 개요", "<P>감사</P>")], name="감사보고서") * 3,
                       "20260101000001.xml": document([("1. 사업의 개요", "<P>본문</P>")])})
        f = dartdoc.open_filing(z, "20260101000001")
        self.assertEqual(f["main"]["file"], "20260101000001.xml")
        self.assertEqual(len(f["attachments"]), 1)


class Numbers(unittest.TestCase):
    def test_numbers(self):
        cases = {"1,879,673": 1879673, "△301,146": -301146, "(87,248,014)": -87248014, "( 1,234 )": -1234, "56.3%": 56.3, "0": 0}
        for raw, want in cases.items():
            self.assertEqual(dartdoc.parse_number(raw)["value"], want, raw)
        for raw in ["-", "", "12 3", "제57기", "2025.12.31", "N/A"]:
            self.assertIsNone(dartdoc.parse_number(raw), raw)

    def test_units_only_in_unit_markers(self):
        self.assertEqual(dartdoc.parse_unit("(단위 : 백만원, %)")["multiplier"], 1e6)
        self.assertEqual(dartdoc.parse_unit("1. 주요 제품 (단위 :억원)")["multiplier"], 1e8)
        self.assertEqual(dartdoc.parse_unit("(금액단위 : 원)")["multiplier"], 1)
        self.assertIsNone(dartdoc.parse_unit("기본 단위의 집합으로 정의하며"))
        self.assertIsNone(dartdoc.parse_unit("(단위 : US$천)")["multiplier"])  # 외화는 원화로 환산하지 않는다


class Grid(unittest.TestCase):
    def test_rowspan_and_colspan_are_expanded(self):
        tree = dartdoc.parse_tree(table([["구분", None, "금액"], ["A", "가", "1"], [None, "나", "2"]],
                                        spans={(0, 0): (1, 2), (1, 0): (2, 1)}))
        t = next(c for c in tree.children if isinstance(c, dartdoc.Node))
        self.assertEqual(dartdoc.table_grid(t), [["구분", "구분", "금액"], ["A", "가", "1"], ["A", "나", "2"]])

    def test_unclosed_tags_do_not_stop_parsing(self):
        tree = dartdoc.parse_tree("<P>앞<SPAN>글자</P><TABLE><TR><TD>1</TD></TR></TABLE>")
        self.assertIn("글자", tree.text())


class Business(unittest.TestCase):
    def test_sections_tables_units_and_notes(self):
        doc = document([("1. 사업의 개요", "<P>당사는 가전과 부품을 제조 및 판매합니다.</P>"),
                        ("2. 주요 제품 및 서비스", SAMPLE_PRODUCTS), ("4. 매출 및 수주상황", SAMPLE_SALES)])
        cover = dartdoc.cover_info(doc)
        self.assertEqual((cover["report_type"], cover["period_months"], cover["term"]), ("사업보고서", 12, 10))
        b = dartdoc.extract_business(doc)
        self.assertEqual([s["key"] for s in b["sections"]], ["overview", "products", "sales"])
        t1, t2 = b["tables"]
        self.assertEqual(t1["unit"]["money"], "억원")
        self.assertEqual(t1["rows"][4][:2], ["총 계", "총 계"])
        self.assertIn("별도 기준", " ".join(t2["notes"]))
        self.assertIn("(1) 주요 지역별 매출 현황", t2["heading"])

    def test_financial_and_manufacturing_parts(self):
        doc = document([("1. (제조서비스업)사업의 개요", "<P>a</P>"), ("1. (금융업)사업의 개요", "<P>b</P>"),
                        ("2. (금융업)영업의 현황", "<P>c</P>")])
        secs = dartdoc.extract_business(doc)["sections"]
        self.assertEqual([(s["key"], s["part"]) for s in secs], [("overview", "제조서비스업"), ("overview", "금융업"), ("operations", "금융업")])

    def test_quarterly_and_short_period_are_visible(self):
        q = dartdoc.cover_info(document([], name="분기보고서", end="2025년 03월 31일"))
        self.assertEqual(q["report_type"], "분기보고서")
        h = dartdoc.cover_info(document([], start="2025년 07월 01일"))
        self.assertEqual(h["period_months"], 6)

    def test_missing_business_section(self):
        with self.assertRaises(dartdoc.DocumentError):
            dartdoc.extract_business("<DOCUMENT><SECTION-1><TITLE>I. 회사의 개요</TITLE></SECTION-1></DOCUMENT>")


    def test_amended_report_cover_after_correction_block(self):
        doc = document([("1. 사업의 개요", "<P>개요</P>")], start="2025.01.01", end="2025.12.31")
        doc = doc.replace("<BODY>", '<BODY><CORRECTION><P>정정 사유</P></CORRECTION><SECTION-1 AID="CEO-CERT-COR"><TITLE>확인서</TITLE></SECTION-1>')
        info = dartdoc.cover_info(doc)
        self.assertEqual((info["period_start"], info["period_end"], info["period_months"]), ("2025-01-01", "2025-12-31", 12))
        self.assertEqual(info["term"], 10)
        self.assertTrue(info["is_amendment"])


if __name__ == "__main__":
    unittest.main()

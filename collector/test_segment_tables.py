"""Synthetic disclosures exercise the collector, including review-only fallbacks."""

import unittest

from business import extract_business
from test_business import COVER, NOTE, CURRENT, table


def review(body, industry="20"):
    return extract_business(COVER + NOTE + CURRENT + body, industry, "가상기업")


def amounts(body, industry="20"):
    return {r[4]: r[5] for r in review(body, industry) if r[5] != ""}


MATRIX = table(
    "|기업전체총계|기업전체총계합계", "|영업부문|중요한조정사항",
    "|부문|부문합계|부문|부문합계", "|가|나|가|나",
    "매출액|70|30|100|(6)|(4)|(10)|90", "영업이익|(5)|8|3|||0|3",
)
VERTICAL = table("||영업수익", "부문|가|60", "나|40", "부문합계|100")


class AdditionalTables(unittest.TestCase):
    def test_repeated_adjustments(self):
        rows = review(MATRIX)
        self.assertEqual([r[4] for r in rows], ["가", "가 영업이익", "나", "나 영업이익"])
        self.assertEqual(rows[0][3:9], ["연결 조정 전", "가", 70, "천원", 100, 70])
        self.assertEqual(rows[1][9], "적자 검토")
        self.assertEqual(amounts(MATRIX)["가 영업이익"], -5)

    def test_mismatched_subtotal_elimination_and_total(self):
        for old, new in [(">100<", ">99<"), ("(6)", "(7)"), ("(4)", ""), (">90<", ">91<")]:
            with self.subTest(old=old):
                self.assertFalse(amounts(MATRIX.replace(old, new)))
        self.assertFalse(amounts(MATRIX.replace(">가<", ">나<", 1)))

    def test_sales_survive_unreconciled_profit(self):
        body = MATRIX.replace(">8<", ">9<")
        self.assertEqual(amounts(body), {"가": 70, "나": 30})
        self.assertIn("영업이익 대조 보류", review(body)[0][-1])

    def test_row_orientation_and_descriptions(self):
        for body in [VERTICAL, table("||영업수익|비율|설명", "영업부문|가|60|0.6|서비스",
                                    "나|40|0.4|제품", "영업부문합계|100|1.0|")]:
            self.assertEqual(amounts(body), {"가": 60, "나": 40})
            self.assertFalse(amounts(body.replace(">60<", ">61<")))
            self.assertFalse(amounts(body.replace(">60<", "><")))
            self.assertFalse(amounts(body, "661"))
        self.assertFalse(amounts(VERTICAL + CURRENT + VERTICAL))
        self.assertFalse(amounts(VERTICAL.replace(">나<", ">가<")))

    def test_discount(self):
        xml = table("||||내수|수출|매출액", "부문|가|30|20|50", "나|40|10|50",
                    "매출에누리등|(8)|0|(8)", "제품과용역합계|62|30|92")
        self.assertEqual(review(xml)[0][3:9], ["매출에누리 차감 전", "가", 50, "천원", 100, 50])
        self.assertFalse(amounts(xml.replace(">30<", ">31<", 1)))
        self.assertFalse(amounts(xml.replace(">62<", ">63<")))

    def test_carried_other(self):
        body = table("|부문|부문합계", "|통신사업|기타부문", "|가|나", "매출액|60|35|5|100")
        body = body.replace("<TD>통신사업", '<TD COLSPAN="2">통신사업').replace(
            "<TD>기타부문", '<TD ROWSPAN="2">기타부문')
        self.assertEqual(amounts(body), {"가": 60, "나": 35, "기타부문": 5})
        self.assertFalse(amounts(body.replace('ROWSPAN="2"', 'ROWSPAN="1"')))

    def test_net_instead_of_gross(self):
        body = table("|부문|부문합계", "|영업부문|중요한조정사항", "|가|나|부문계|연결조정사항",
                     "매출액|80|30|110|(10)|100", "순매출액|70|30|100|0|100")
        self.assertEqual(amounts(body), {"가": 70, "나": 30})
        self.assertFalse(amounts(body.replace(">0<", ">10<")))

    def test_intersegment_reconciliation(self):
        body = table("|기업전체총계|기업전체총계합계", "|영업부문", "|가|나",
                     "설명|제품|용역", "총부문수익|80|30|110", "부문간수익|4|6|10",
                     "영업수익|76|24|100")
        self.assertEqual(amounts(body), {"가": 76, "나": 24})
        self.assertFalse(amounts(body.replace(">4<", ">5<")))

    def test_external(self):
        body = table("|기업전체총계|기업전체총계합계", "|영업부문|중요한조정사항",
                     "|가|나", "외부매출액|40|60|0|100", "내부매출액|3|2|(5)|0")
        self.assertEqual(amounts(body), {"가": 40, "나": 60})
        self.assertFalse(amounts(body.replace(">0<", "><", 1)))

    def test_explicit_hold(self):
        body = table("|가|나|부문합계", "매출액|50|51|100")
        self.assertFalse(amounts(body))
        self.assertEqual(review(body)[0][9], "합산값−공시합계 +1")
        self.assertFalse(amounts(MATRIX.replace("중요한조정사항", "중단영업조정")))

    def test_multi_axis_subtotals_not_added_twice(self):
        body = table("|부문|부문합계", "|재화나용역의이전시기|재화나용역의이전시기합계",
                     "매출액|30|50|80|80")
        self.assertFalse(amounts(body))
        self.assertEqual(review(body)[0][9], "표 구조·조정 확인")

    def test_only_one_breakdown_per_report(self):
        combined = MATRIX + CURRENT + VERTICAL
        self.assertEqual(amounts(combined), {"가": 60, "나": 40})
        old = table("|부문|부문합계", "|A|B", "순매출액|50|50|100")
        self.assertEqual(amounts(combined + CURRENT + old), {"A": 50, "B": 50})

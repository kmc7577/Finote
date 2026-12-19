import unittest

import business
import dartdoc
from tests.fixtures import SAMPLE_PRODUCTS, SAMPLE_SALES, document, table, unit


def analyze(sections, sales=None, term=10):
    doc = document(sections, term=term)
    return business.analyze(dartdoc.extract_business(doc), dartdoc.cover_info(doc), sales, "CFS")


def by_table(a, tid):
    return next(b for b in a["breakdowns"] if b["table_id"] == tid)


class Breakdowns(unittest.TestCase):
    def test_segment_with_internal_adjustment_reconciles_to_total(self):
        a = analyze([("2. 주요 제품 및 서비스", SAMPLE_PRODUCTS)], sales=1000)
        b = by_table(a, "s1t1")
        self.assertEqual(b["sum_check"], "합계 일치")  # 600 + 500 − 100 = 1,000
        self.assertEqual(b["scope_check"], "Finote 매출과 일치")
        items = {r["name"]: r for r in b["rows"] if r["role"] == "item"}
        self.assertEqual(items["가전 부문 > TV, 냉장고 등"]["ratio_calc"], 60.0)
        adj = [r for r in b["rows"] if r["role"] == "adjustment"]
        self.assertEqual(adj[0]["amount"], -100)
        self.assertEqual(items["부품 부문 > DRAM, 모바일AP 등"]["amount_eok"], 500)

    def test_region_table_on_separate_basis_is_flagged(self):
        a = analyze([("4. 매출 및 수주상황", SAMPLE_SALES)], sales=1000)
        b = by_table(a, "s1t1")
        self.assertEqual((b["kind"], b["scope"], b["sum_check"]), ("region", "별도", "합계 일치"))
        self.assertTrue(b["scope_check"].startswith("Finote 매출의 일부"))  # 600 ≠ 1,000

    def test_repeated_domestic_export_total_axis_keeps_item_totals_only(self):
        rows = [["사업부문", "품 목", None, "제10기"],
                ["의약품", "가약", "수 출", "10"], [None, None, "내 수", "90"], [None, None, "합 계", "100"],
                [None, "나약", "수 출", "-"], [None, None, "내 수", "50"], [None, None, "합 계", "50"],
                [None, "소계", "합 계", "150"],
                ["기타", "임대매출액", "합 계", "5"],
                ["합 계", None, None, "155"]]
        spans = {(0, 1): (1, 2), (1, 0): (7, 1), (1, 1): (3, 1), (4, 1): (3, 1), (9, 0): (1, 3)}
        a = analyze([("4. 매출 및 수주상황", "<P>1. 매출 실적</P>" + unit("(단위 : 백만원)") + table(rows, spans=spans))], sales=1.55)
        b = by_table(a, "s1t1")
        names = [r["name"] for r in b["rows"] if r["role"] == "item"]
        self.assertEqual(names, ["의약품 > 가약", "의약품 > 나약", "기타 > 임대매출액"])  # 소계 150은 세부 행과 중복이라 제외
        self.assertEqual(b["sum_check"], "합계 일치")
        self.assertEqual(b["scope_check"], "Finote 매출과 일치")

    def test_metric_rows_keep_sales_and_combine_parts(self):
        mfg = table([["구분", None, "2025년(제10기)", None], [None, None, "금액", "비중"],
                     ["차량부문", "매출액", "780", "78.0"], [None, "영업이익", "70", "70.0"],
                     ["기타부문", "매출액", "60", "6.0"], [None, "영업이익", "5", "5.0"]],
                    spans={(0, 0): (2, 2), (0, 2): (1, 2), (2, 0): (2, 1), (4, 0): (2, 1)})
        fin = table([["구분", None, "2025년(제10기)", None], [None, None, "금액", "비중"],
                     ["금융부문", "매출액", "160", "16.0"], [None, "영업이익", "25", "25.0"]],
                    spans={(0, 0): (2, 2), (0, 2): (1, 2), (2, 0): (2, 1)})
        a = analyze([("2. (제조서비스업)주요 제품 및 서비스", unit("(단위 : 억원, %)") + mfg),
                     ("1. (금융업)사업의 개요", unit("(단위 : 억원, %)") + fin)], sales=1000)
        b = by_table(a, "s1t1")
        self.assertEqual([r["name"] for r in b["rows"]], ["차량부문", "기타부문"])
        self.assertEqual(b["metrics"]["차량부문"]["op"], 70)
        comb = next(x for x in a["breakdowns"] if x.get("combined"))
        self.assertEqual(round(comb["sum"]), 1000)
        self.assertEqual([r["ratio_calc"] for r in comb["rows"]], [78.0, 6.0, 16.0])

    def test_combination_refused_when_it_does_not_match_finote(self):
        mfg = table([["구분", None, "금액"], ["차량부문", "매출액", "780"], [None, "영업이익", "70"]], spans={(0, 0): (1, 2), (1, 0): (2, 1)})
        fin = table([["구분", None, "금액"], ["금융부문", "매출액", "160"], [None, "영업이익", "25"]], spans={(0, 0): (1, 2), (1, 0): (2, 1)})
        a = analyze([("2. (제조서비스업)주요 제품 및 서비스", unit("(단위 : 억원)") + mfg),
                     ("1. (금융업)사업의 개요", unit("(단위 : 억원)") + fin)], sales=1200)
        self.assertFalse(any(x.get("combined") for x in a["breakdowns"]))  # 940 ≠ 1,200 → 합치지 않는다

    def test_transposed_segment_note(self):
        rows = [["구 분", "제약업", "의료기기", "연결조정", "합 계"], ["당기:", "당기:", "당기:", "당기:", "당기:"],
                ["총매출액", "900", "120", "(20)", "1,000"], ["영업이익", "50", "10", "(5)", "55"],
                ["전기:", "전기:", "전기:", "전기:", "전기:"], ["총매출액", "800", "100", "(10)", "890"]]
        a = analyze([("1. 사업의 개요", unit("(단위 : 억원)") + table(rows))], sales=1000)
        b = by_table(a, "s1t1")
        self.assertEqual(b["kind"], "segment_matrix")
        self.assertEqual(b["sum_check"], "합계 일치")
        self.assertEqual(b["metrics"]["제약업"]["op"], 50)  # 당기 값(전기 800 아님)

    def test_bank_income_takes_top_level_income_only_and_skips_profit_waterfall(self):
        income = table([["구분", None, None, "제10기"],
                        ["이자부문", "이자수익 (A)", None, "800"], [None, "", "대출채권이자", "700"], [None, "이자비용 (B)", None, "300"],
                        ["수수료부문", "수수료수익 (C)", None, "150"], [None, "수수료비용 (D)", None, "100"],
                        ["기타영업부문", "기타영업수익 (E)", None, "50"], [None, "", "유가증권관련수익", "40"]],
                       spans={(0, 0): (1, 3), (1, 0): (3, 1), (4, 0): (2, 1), (6, 0): (2, 1),
                              (1, 1): (1, 2), (3, 1): (1, 2), (4, 1): (1, 2), (5, 1): (1, 2), (6, 1): (1, 2)})
        waterfall = table([["구분", "제10기"], ["충당금적립전이익(A)", "500"], ["제충당금전입액(B)", "100"], ["법인세비용(C)", "90"],
                           ["당기순이익(A-B-C)", "310"]])
        a = analyze([("2. 영업의 현황", "<P>(1) 영업실적</P>" + unit("(단위 : 억원)") + waterfall
                      + "<P>(3) 부문별 영업수지</P>" + unit("(단위 : 억원)") + income)], sales=1000)
        self.assertEqual([b["table_id"] for b in a["breakdowns"]], ["s1t2"])  # 손익 계산표는 매출 구성이 아님
        b = a["breakdowns"][0]
        self.assertEqual([r["amount"] for r in b["rows"]], [800, 150, 50])
        self.assertEqual(b["scope_check"], "Finote 매출과 일치")

    def test_cross_reference_caption_does_not_set_table_kind(self):
        t = table([["서비스", "주요영업"], ["검색", "검색, 디스플레이 등"], ["커머스", "중개 및 판매"]])
        a = analyze([("1. 사업의 개요", "<P>자세한 내용은 '4. 매출 및 수주상황'을 참고해 주시기 바랍니다.</P>" + t)])
        self.assertNotEqual(a["table_index"][0]["kind"], "orders")


class Candidates(unittest.TestCase):
    def test_products_split_and_filtered(self):
        a = analyze([("2. 주요 제품 및 서비스", SAMPLE_PRODUCTS)], sales=1000)
        names = {p["name"]: p["judgement"] for p in a["products"]}
        for want in ["TV", "냉장고", "DRAM", "모바일AP"]:
            self.assertEqual(names.get(want), "제품·서비스 후보", want)
        self.assertEqual(names.get("가전 부문"), "사업부문 후보")
        self.assertNotIn("부문간 내부거래 제거", names)
        self.assertNotIn("총 계", names)

    def test_entities_and_regions_are_not_products(self):
        rows = [["구분", "매출금액", "%"], ["가상쇼핑㈜", "80", "80.0"], ["(주)가상호텔", "20", "20.0"], ["합 계", "100", "100.0"]]
        a = analyze([("4. 매출 및 수주상황", "<P>■ 거래처별 매출금액 내역</P>" + unit("(단위 : 억원)") + table(rows))], sales=100)
        b = a["breakdowns"][0]
        self.assertEqual(b["kind"], "customer")
        self.assertFalse([p for p in a["products"] if p["judgement"] == "제품·서비스 후보"])

    def test_lease_asset_records(self):
        t = table([["구 분", "가상백화점 본점"], ["위치", "서울"], ["임대차기간", "2020.01.01 ~ 2030.12.31"],
                   ["임대료 및 보증금", "연간임대료 : 12,000백만원 임대차보증금: 1,000백만원"]])
        a = analyze([("2. 주요 제품 및 서비스", "<P>3) 보유 자산 개요</P>" + t)])
        rec = a["kv_records"][0]
        self.assertEqual((rec["name"], rec["annual_rent_eok"]), ("가상백화점 본점", 120.0))
        self.assertEqual(a["products"][0]["judgement"], "임대 자산 후보")

    def test_negated_orders_sentence_is_not_evidence_of_orders_kind(self):
        a = analyze([("4. 매출 및 수주상황", SAMPLE_SALES)], sales=600)
        self.assertNotIn("orders", {t["kind"] for t in a["table_index"]})


    def test_product_list_with_funding_words_in_caption(self):
        t = table([["구분", "내용"], ["가상 해외송금", "여수신 상품 이외의 외화송금 서비스"], ["가상 체크카드", "결제 금액의 0.2% 할인"]])
        a = analyze([("2. 영업의 현황", "<P>(다) 기타 뱅킹서비스</P><P>당사는 여수신 상품 이외에 외화송금 서비스를 제공합니다.</P>"
                      "<P>3) 주요 상품 및 서비스 개요</P>" + t)])
        self.assertNotEqual(a["table_index"][0]["kind"], "funding")
        self.assertEqual({p["name"] for p in a["products"]}, {"가상 해외송금", "가상 체크카드"})


    def test_lease_asset_without_rent_field(self):
        t = table([["구 분", "가상호텔 타워"], ["위치", "서울"], ["주요 임차인", "가상호텔 외"]])
        a = analyze([("2. 주요 제품 및 서비스", "<P>3) 보유 자산 개요</P>" + t)])
        self.assertEqual(a["products"][0]["judgement"], "임대 자산 후보")

    def test_sub_products_in_description_brackets(self):
        t = table([["구분", "내용"], ["가상대출", "(직장인대출,중금리대출) 직장인 대상 상품"], ["가상대출", "(정책대출) 정부 지원 상품"],
                   ["가상예금", "(특판) 반복되지 않는 이름은 세부 상품으로 보지 않음"]])
        a = analyze([("2. 영업의 현황", "<P>주요 상품 및 서비스 개요</P>" + t)])
        names = {p["name"] for p in a["products"]}
        self.assertTrue({"가상대출", "직장인대출", "중금리대출", "정책대출", "가상예금"} <= names)
        self.assertNotIn("특판", names)

    def test_channel_shares_horizontal(self):
        t = table([["경 로", "도매", "소매", "직판"], ["비 중", "15%", "25%", "60%"]])
        a = analyze([("4. 매출 및 수주상황", "<P>(3) 판매경로별 매출액 비중</P>" + t)])
        ch = a["channel_shares"][0]
        self.assertEqual([(x["path"], x["share_pct"]) for x in ch["shares"]], [("도매", 15.0), ("소매", 25.0), ("직판", 60.0)])
        self.assertEqual(ch["sum_check"], "합 100%")


if __name__ == "__main__":
    unittest.main()

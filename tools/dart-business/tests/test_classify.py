"""finote_classify.py: 규칙 문맥 제외, 단서 집계, 검토 제외·승인, 부정 문장, 미확인 차원."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import finote_classify as fc  # noqa: E402

RULES = fc.load_rules(Path(fc.HERE) / "rules.json")


def row(name, amount, ratio, role="item"):
    return {"name": name, "role": role, "amount": amount, "amount_eok": amount, "ratio_calc": ratio}


def doc(rows=(), products=(), sections=(), kind="product", matched=True, kv=(), extra_breakdowns=(), table_index=()):
    b = {"table_id": "s2t1", "kind": kind, "scope": "연결", "heading": "주요 제품", "unit": {"multiplier": 1e8}, "rows": list(rows),
         "scope_check": "Finote 매출과 일치" if matched else "Finote 매출의 일부(50.0%)", "sum_check": "합계 일치"}
    return {"meta": {"code": "900001", "name": "가상전자", "rcept_no": "20260310000001"},
            "breakdowns": ([b] if rows else []) + list(extra_breakdowns), "products": list(products), "sections": list(sections),
            "kv_records": list(kv), "tables": [], "table_index": list(table_index)}


def facts(result, dim):
    return [f for f in result["facts"] if f["dimension"] == dim]


def product(name, context="", judgement="제품·서비스 후보"):
    return {"name": name, "judgement": judgement, "sources": [{"table_id": "s2t1", "row": 1, "column": "주요 제품", "context": context}]}


class Rules(unittest.TestCase):
    def test_tokens(self):
        self.assertEqual(fc.tokens("DX 부문 > TV, 모니터 등"), ["DX 부문", "TV", "모니터"])

    def test_not_with_context(self):
        clues = lambda text, ctx="": {r["clue"] for r, _ in fc.match_rules(text, RULES, ctx)}
        disp = next(r["clue"] for r in RULES["rules"] if r["id"] == "R43")
        self.assertIn(disp, clues("디스플레이"))
        self.assertNotIn(disp, clues("디스플레이", "검색광고, 디스플레이 광고"))  # 광고 상품의 '디스플레이'는 패널이 아니다

    def test_smartphone_component_not_phone(self):
        phone = next(r["clue"] for r in RULES["rules"] if r["id"] == "R02")
        self.assertIn(phone, {r["clue"] for r, _ in fc.match_rules("스마트폰", RULES)})
        self.assertNotIn(phone, {r["clue"] for r, _ in fc.match_rules("스마트폰용 OLED", RULES)})

    def test_lease_word_inside_name_not_interest(self):
        res = fc.classify(doc([row("프리스틱", 60, 60.0), row("물감", 40, 40.0)]), RULES, {}, False)
        self.assertFalse([f for f in facts(res, "revenue_model") if f["value"] == "이자수익"])


class Classify(unittest.TestCase):
    def test_clue_aggregated_once_with_share(self):
        res = fc.classify(doc([row("TV", 30, 30.0), row("모니터", 20, 20.0), row("DRAM", 50, 50.0)]), RULES, {}, False)
        ind = facts(res, "industry")
        names = [f["value"] for f in ind]
        self.assertEqual(len(names), len(set(names)))  # 같은 단서는 한 번만
        tv = next(f for f in ind if "s2t1" in f["basis"] and "'TV'" in f["basis"])
        self.assertEqual(tv["share_pct"], 50.0)  # TV 30 + 모니터 20
        self.assertEqual(tv["status"], "규칙 기반 추론")
        self.assertEqual(tv["review"], "수동 검토 필요")

    def test_no_share_from_partial_or_unbalanced_table(self):
        for d in (doc([row("TV", 30, 30.0), row("DRAM", 70, 70.0)], matched=False), doc([row("TV", 30, 30.0), row("DRAM", 70, 70.0)])):
            if d["breakdowns"][0]["scope_check"] == "Finote 매출과 일치":
                d["breakdowns"][0]["sum_check"] = "합계 불일치(차이 -60)"
            res = fc.classify(d, RULES, {}, False)
            self.assertTrue(all(f["share_pct"] is None for f in facts(res, "industry")))

    def test_generic_top_customer_and_reit_assets(self):
        cust = {"table_id": "s4t1", "kind": "customer", "rows": [row("제품", 48, 48.0), row("상품", 52, 30.0)], "scope_check": ""}
        reit = product("고양 물류센터", judgement="보유 부동산 후보(임대 여부 미확인)")
        res = fc.classify(doc(extra_breakdowns=[cust], products=[reit]), RULES, {}, False)
        self.assertFalse([f for f in facts(res, "customer_type") if f["value"].startswith("최대 거래처")])
        self.assertEqual([f["value"] for f in facts(res, "industry")], ["부동산 보유"])

    def test_partial_scope_has_no_share(self):
        res = fc.classify(doc([row("이자수익", 80, 80.0), row("수수료수익", 20, 20.0)], kind="fin_income", matched=False), RULES, {}, False)
        rm = facts(res, "revenue_model")
        self.assertTrue(rm and all(f["share_pct"] is None for f in rm))  # 일부 범위 표의 비중을 전사 비중으로 쓰지 않는다

    def test_review_exclusion_and_approved_only(self):
        d = doc(products=[product("TV"), product("DRAM")])
        base = {f["value"] for f in facts(fc.classify(d, RULES, {}, False), "industry")}
        excl = {f["value"] for f in facts(fc.classify(d, RULES, {("900001", "TV"): "제외"}, False), "industry")}
        self.assertEqual(len(base) - len(excl), 1)
        only = facts(fc.classify(d, RULES, {("900001", "DRAM"): "승인"}, True), "industry")
        self.assertEqual(len(only), 1)
        none = facts(fc.classify(d, RULES, {}, True), "industry")
        self.assertEqual(none[0]["value"], "미확인")  # 승인한 것이 없으면 미확인

    def test_negated_sentence_ignored(self):
        sec = {"title": "4. 매출 및 수주상황", "key": "sales",
               "text": "당사는 고객사의 주문에 따라 생산하지 않으며 해당사항이 없습니다.\n완성차 업체에 직접 납품하는 구조로 매출의 대부분이 발생합니다."}
        ev = fc.find_sentences({"sections": [sec]}, ("sales",), r"고객사|완성차\s*업체")
        self.assertEqual(len(ev), 1)
        self.assertIn("완성차", ev[0]["sentence"])

    def test_orders_need_table(self):
        sec = {"title": "4. 매출 및 수주상황", "key": "sales", "text": "수주상황은 해당사항이 없습니다."}
        res = fc.classify(doc([row("TV", 60, 60.0), row("DRAM", 40, 40.0)], sections=[sec]), RULES, {}, False)
        self.assertFalse([f for f in facts(res, "revenue_model") if "수주" in f["value"]])
        res2 = fc.classify(doc([row("TV", 60, 60.0), row("DRAM", 40, 40.0)], sections=[sec], table_index=[{"id": "s4t3", "kind": "orders"}]), RULES, {}, False)
        self.assertTrue([f for f in facts(res2, "revenue_model") if "수주" in f["value"]])

    def test_unknown_dimensions_not_filled(self):
        res = fc.classify(doc(), RULES, {}, False)
        self.assertEqual(set(res["unknown_dimensions"]), {fc.DIM_KO[d] for d in fc.DIMENSIONS})
        self.assertTrue(all(f["share_pct"] is None for f in res["facts"]))

    def test_region_table_not_primary(self):
        region = {"table_id": "s4t4", "kind": "region", "scope": "별도", "heading": "", "unit": None,
                  "rows": [row("국내", 30, 30.0), row("미주", 70, 70.0)], "scope_check": "Finote 매출의 일부(71.0%)"}
        res = fc.classify(doc(extra_breakdowns=[region]), RULES, {}, False)
        self.assertIsNone(res["primary_breakdown"])
        ext = next(f for f in facts(res, "external") if f["value"].startswith("해외"))
        self.assertEqual(ext["share_pct"], 70.0)
        self.assertIn("확인 필요", ext["review"])  # 별도 기준이면 전사 비중으로 확정하지 않는다

    def test_rent_from_lease_records(self):
        kv = [{"table_id": "s2t3", "name": "가상몰", "annual_rent_eok": 120.0, "fields": {}},
              {"table_id": "s2t4", "name": "가상마트", "annual_rent_eok": 80.0, "fields": {}}]
        res = fc.classify(doc(kv=kv), RULES, {}, False)
        rent = next(f for f in facts(res, "industry") if f["value"] == "임대")
        self.assertIn("200.0억", rent["basis"])
        self.assertEqual(rent["status"], "공시 기반 계산")


class Precision(unittest.TestCase):
    """파일럿 원문 대조에서 찾은 오탐을 일반 규칙으로 막았는지 확인한다."""

    def test_head_noun_wins_and_leaf_first(self):
        hits = {r["clue"] for r, _ in fc.match_path("의약품 유통체인 > 상품", RULES)}
        self.assertEqual(len(hits), 1)  # 제약·유통 이중 집계 금지
        dist = next(r["clue"] for r in RULES["rules"] if r["id"] == "R51")
        self.assertEqual(hits, {dist})
        pharma = next(r["clue"] for r in RULES["rules"] if r["id"] == "R13")
        self.assertEqual({r["clue"] for r, _ in fc.match_path("의약품 등 > 상품 > 기타", RULES)}, {pharma})  # 하위에 단서가 없으면 상위로

    def test_shares_do_not_exceed_whole(self):
        rows = [row("의약품 등 > 제품", 70, 70.0), row("의약품 유통체인 > 상품", 30, 30.0)]
        res = fc.classify(doc(rows), RULES, {}, False)
        total = sum(f["share_pct"] or 0 for f in facts(res, "industry"))
        self.assertAlmostEqual(total, 100.0)

    def test_patent_is_not_permit(self):
        sec = {"title": "7. 기타 참고사항", "key": "other", "text": "유사 기술ㆍ특허가 난립하는 상황에서 경쟁사 견제의 역할도 하고 있습니다."}
        res = fc.classify(doc(sections=[sec]), RULES, {}, False)
        self.assertFalse([f for f in facts(res, "competition") if f["value"].startswith("인허가")])

    def test_heading_is_not_evidence(self):
        sec = {"title": "7. 기타 참고사항", "key": "other", "text": "마. 관련 법령 또는 정부의 규제 등\n자동차 관련 법령과 환경 규제가 강화되고 있습니다."}
        ev = fc.find_sentences({"sections": [sec]}, ("other",), r"규제")
        self.assertEqual([e["sentence"][:6] for e in ev], ["자동차 관련"])

    def test_low_cycle_exposure_kept_apart(self):
        sec = {"title": "1. 사업의 개요", "key": "overview",
               "text": "제약산업은 수요탄력성이 낮고, 경기흐름의 영향을 덜 받는 특성을 가지고 있습니다.\n일반의약품은 좀더 경기변동에 따른 영향을 받고 있습니다."}
        vals = {f["value"] for f in facts(fc.classify(doc(sections=[sec]), RULES, {}, False), "external")}
        self.assertIn("경기 변동 영향 작음(회사 설명)", vals)
        self.assertIn("경기 변동", vals)

    def test_market_share_unavailable_is_negation(self):
        sec = {"title": "1. 사업의 개요", "key": "overview", "text": "전체 유효시장규모를 파악하기 어려움에 따라 정확한 시장점유율의 산정이 어렵습니다."}
        res = fc.classify(doc(sections=[sec]), RULES, {}, False)
        self.assertFalse([f for f in facts(res, "competition") if f["value"].startswith("점유율")])


    def test_building_permit_and_oil_demand_are_off_topic(self):
        sec = {"title": "7. 기타 참고사항", "key": "other",
               "text": "본사 신축과 관련하여 서울시의 건축허가서를 교부 받았습니다.\n유가 하락에 따른 소비심리 개선으로 대형차 판매가 증가하였습니다."}
        res = fc.classify(doc(sections=[sec]), RULES, {}, False)
        vals = {f["value"] for f in res["facts"]}
        self.assertNotIn("인허가·진입장벽", vals)
        self.assertNotIn("원자재 가격", vals)

    def test_channel_shares_are_reference_not_dimension(self):
        d = doc()
        d["channel_shares"] = [{"table_id": "s4t7", "heading": "판매경로", "sum_check": "합 100%", "status": "공시 확인(경로·비중)",
                                "shares": [{"path": "도매", "share_pct": 40.0}, {"path": "소매", "share_pct": 60.0}]}]
        res = fc.classify(d, RULES, {}, False)
        ch = [f for f in res["facts"] if f["dimension"] == "sales_channel"]
        self.assertEqual([(f["value"], f["share_pct"], f["status"]) for f in ch], [("도매", 40.0, "공시 확인"), ("소매", 60.0, "공시 확인")])


if __name__ == "__main__":
    unittest.main()

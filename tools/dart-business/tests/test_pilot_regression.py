"""실제 6개사 원본(캐시)으로 파서·추출 결과를 고정한다.

원본 ZIP은 저장소에 넣지 않으므로 .cache/documents에 파일이 있을 때만 실행한다.
(python collect.py --codes pilot 로 한 번 받으면 이후 오프라인으로 돈다.)
기대값은 2026-12-18에 원문 표와 직접 대조한 값이다. 파서 규칙을 바꿔 이 값이 바뀌면 원문을 다시 확인한다.
"""
import sys
import types
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))

import collect  # noqa: E402

CACHE = HERE / ".cache"
EXPECT = {
    # 코드: (선택 접수번호, Finote 매출과 일치하는 표 수, {항목: 비중%} 중 확인할 것)
    "005930": ("20260310002820", 3, {"DX 부문 > TV, 모니터, 냉장고, 세탁기, 에어컨,스마트폰, 네트워크시스템, PC 등": 56.34}),
    "005380": ("20260318001394", 1, {"차량부문": 78.19, "기타부문": 5.58, "금융부문": 16.23}),
    "035420": ("20260313001021", 2, {"서치플랫폼": 34.64, "커머스": 30.65, "핀테크": 14.05, "콘텐츠": 15.78, "엔터프라이즈": 4.88}),
    "323410": ("20260318000884", 1, {"이자부문 > 이자수익 (A)": 79.6, "수수료부문 > 수수료수익 (C)": 10.06}),
    "000020": ("20260318001027", 4, {"제약업": 78.2, "의료기기 제조업": 5.69, "의약품 유통체인": 16.03}),
    "330590": ("20260310002810", 0, {}),
}


def have_cache():
    return all((CACHE / "documents" / f"{r}.zip").exists() for r, _, _ in EXPECT.values())


@unittest.skipUnless(have_cache(), "파일럿 원본 캐시 없음(.cache/documents)")
class PilotRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        arc = collect.load_archive()
        cls.rows = {c["code"]: c for c in collect.select(arc["companies"], "pilot")}
        cls.dart = collect.Dart(None, CACHE, 0, True, lambda *a: None)
        cls.out = {}
        for code, c in cls.rows.items():
            cls.out[code] = collect.process(c, cls.dart, {}, types.SimpleNamespace(check_amendments=False), "test")

    def test_all_collected_and_business_section_found(self):
        for code, (st, doc) in self.out.items():
            self.assertEqual(st["download"], "수집 성공", code)
            self.assertEqual(st["business_section"], "본문 추출", code)
            self.assertEqual(doc["meta"]["rcept_no"], EXPECT[code][0])
            self.assertEqual(doc["meta"]["report_type"], "사업보고서", code)

    def test_matched_breakdowns_and_shares(self):
        for code, (st, doc) in self.out.items():
            want_n, shares = EXPECT[code][1], EXPECT[code][2]
            matched = [b for b in doc["breakdowns"] if b.get("scope_check") == "Finote 매출과 일치"]
            self.assertEqual(len(matched), want_n, code)
            got = {r["name"]: r.get("ratio_calc") for b in matched for r in b["rows"] if r["role"] == "item"}
            for name, pct in shares.items():
                self.assertAlmostEqual(got.get(name), pct, places=2, msg=f"{code} {name}")

    def test_hyundai_parts_combined_to_finote_sales(self):
        doc = self.out["005380"][1]
        comb = next(b for b in doc["breakdowns"] if b.get("combined"))
        self.assertAlmostEqual(comb["total_eok"], 1862544.72, places=1)

    def test_reit_six_month_period_flagged(self):
        st, doc = self.out["330590"]
        self.assertEqual(doc["meta"]["period_months"], 6)
        self.assertIn("6개월", st["report_check"])

    def test_missing_value_stays_missing(self):
        doc = self.out["000020"][1]
        seg = next(b for b in doc["breakdowns"] if b["table_id"] == "s1t1")
        fin = next(r for r in seg["rows"] if r["name"] == "기타금융업")
        self.assertIsNone(fin["amount"])  # 원문 '-'를 0으로 채우지 않는다


if __name__ == "__main__":
    unittest.main()

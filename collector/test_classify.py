import json
import unittest
from pathlib import Path

from finote_classify import classify


class Test(unittest.TestCase):
    def test_snapshot(self):
        data = list(map(json.loads, Path("inputs.jsonl").read_text(encoding="utf8").splitlines()))
        out = {r[0]: classify(r) for r in data}
        self.assertEqual(len(out), 2446)
        self.assertEqual(out["005930"][4], "지역 자료")
        self.assertTrue(out["005930"][9].endswith("20260310002820"))
        self.assertNotIn("연간", out["395400"][8])
        self.assertEqual(out["336260"][5], "연료전지")
        self.assertEqual(out["011170"][5], "전지 소재")
        self.assertIn("전지 장비", out["222080"][5])
        self.assertNotIn("메모리", out["093520"][5])
        self.assertEqual(out["000020"][4], "세부 자료 없음")

    def test_exclusion(self):
        r = ["000001", "검증", "264", "20260310002820", "reported-geography", ["스마트폰"]]
        self.assertEqual(classify(r)[5], "")
        self.assertEqual(classify(r, ["가상게임㈜"])[5], "")
        self.assertEqual(classify(r, ["DRAM", "NAND Flash"])[5], "메모리")


if __name__ == "__main__":
    unittest.main()

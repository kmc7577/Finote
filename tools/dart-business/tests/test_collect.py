"""collect.py: 계획 파일, 정정공시 선택, 키 가림, 캐시 재사용, 수집 실패 처리. 네트워크를 쓰지 않는다."""
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import collect  # noqa: E402
from tests.fixtures import SAMPLE_PRODUCTS, SAMPLE_SALES, document, zip_bytes  # noqa: E402

FAKE_KEY = "TESTKEY0123456789"


def fake_archive(path: Path):
    data = {"dart": {"year": 2025, "report": "사업보고서", "extracted": "2026-01-01",
                     "fields": ["code", "name", "market", "ksic", "ecos", "eps", "fs", "rcept", "rows"],
                     "companies": [["900001", "가상전자", "KOSPI", "264", "", None, "CFS", "20260310000001", [[2024, 900, 50, 40], [2025, 1000, 80, 60]]],
                                   ["900002", "가상은행", "KOSDAQ", "641", "", None, "OFS", "20260311000002", [[2024, 300, 30, 20]]]]}}
    path.write_text("const FinoteDartArchive=" + json.dumps(data, ensure_ascii=False) + ";\n", encoding="utf-8")


class FakeDart(collect.Dart):
    """get()만 바꿔 호출 내용을 기록한다."""

    def __init__(self, cache, responses, offline=False):
        super().__init__(FAKE_KEY, cache, 0, offline, lambda *a: None)
        self.responses, self.requested = responses, []

    def get(self, path, timeout=180, **params):
        if self.offline:
            raise RuntimeError("오프라인 모드: 네트워크 호출 안 함")
        self.requested.append((path, params))
        self.calls += 1
        r = self.responses[(path, params.get("rcept_no") or params.get("corp_code"))]
        if isinstance(r, Exception):
            raise r
        return r


def args(check=True):
    return types.SimpleNamespace(check_amendments=check)


GOOD_ZIP = lambda rcept: zip_bytes({f"{rcept}.xml": document([("1. 사업의 개요", "<P>개요</P>"), ("2. 주요 제품 및 서비스", SAMPLE_PRODUCTS),
                                                              ("4. 매출 및 수주상황", SAMPLE_SALES)])})


class ArchiveAndPlan(unittest.TestCase):
    def test_load_select_plan(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "a.js"
            fake_archive(p)
            arc = collect.load_archive(p)
            self.assertEqual(len(arc["companies"]), 2)
            self.assertEqual(arc["companies"][0]["finote_sales_eok"], 1000)
            self.assertIsNone(arc["companies"][1]["finote_sales_eok"])  # 2025 행이 없으면 비워 둔다(0으로 채우지 않음)
            rows = collect.select(arc["companies"], "900002")
            self.assertEqual(rows[0]["name"], "가상은행")
            with self.assertRaises(SystemExit):
                collect.select(arc["companies"], "123456")
            collect.write_plan(arc["companies"], Path(d) / "plan")
            text = (Path(d) / "plan" / "plan.csv").read_text(encoding="utf-8-sig")
            self.assertIn("2026-03-10", text)
            self.assertIn("계획 · 미수집", text)

    def test_plan_cli_uses_no_network(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "a.js"
            fake_archive(p)
            rc = collect.main(["--archive", str(p), "--codes", "all", "--plan", "--out", str(Path(d) / "pl")])
            self.assertEqual(rc, 0)
            self.assertEqual(len((Path(d) / "pl" / "plan.csv").read_text(encoding="utf-8-sig").strip().splitlines()), 3)


class Filing(unittest.TestCase):
    def company(self):
        return {"code": "900001", "name": "가상전자", "market": "KOSPI", "ksic": "264", "ecos": "", "fs": "CFS",
                "rcept": "20260310000001", "year": 2025, "finote_sales_eok": 1000}

    def test_latest_amendment_selected(self):
        items = [{"rcept_no": "20260310000001", "report_nm": "사업보고서 (2025.12)", "rcept_dt": "20260310"},
                 {"rcept_no": "20260420000009", "report_nm": "[기재정정]사업보고서 (2025.12)", "rcept_dt": "20260420"},
                 {"rcept_no": "20260515000003", "report_nm": "분기보고서 (2026.03)", "rcept_dt": "20260515"}]
        with tempfile.TemporaryDirectory() as d:
            dart = FakeDart(Path(d), {("list.json", "C1"): json.dumps({"status": "000", "list": items}).encode()})
            info = collect.resolve_filing(self.company(), dart, {"900001": "C1"}, True)
            self.assertEqual(info["selected_rcept"], "20260420000009")
            self.assertEqual(len(info["amendments"]), 1)  # 분기보고서는 같은 사업연도 사업보고서가 아니다
            self.assertIn("최신 정정본", info["selection"])
            # 같은 날 다시 부르면 목록 캐시를 쓴다
            collect.resolve_filing(self.company(), dart, {"900001": "C1"}, True)
            self.assertEqual(len(dart.requested), 1)

    def test_no_corp_code_keeps_finote_rcept(self):
        with tempfile.TemporaryDirectory() as d:
            info = collect.resolve_filing(self.company(), FakeDart(Path(d), {}), {}, True)
            self.assertEqual(info["selected_rcept"], "20260310000001")
            self.assertIn("고유번호 없음", info["selection"])

    def test_process_end_to_end_and_cache(self):
        c = self.company()
        with tempfile.TemporaryDirectory() as d:
            dart = FakeDart(Path(d), {("document.xml", c["rcept"]): GOOD_ZIP(c["rcept"])})
            st, doc = collect.process(c, dart, {}, args(False), "2026-12-18T00:00:00+09:00")
            self.assertEqual(st["download"], "수집 성공")
            self.assertEqual(st["report_check"], "정상")
            self.assertEqual(st["cache"], "새로 받음")
            self.assertEqual(doc["meta"]["rcept_no"], c["rcept"])
            for k in ("collector_version", "parser_version", "extractor_version", "url", "collected_at", "verification"):
                self.assertTrue(doc["meta"][k], k)
            self.assertGreaterEqual(st["matched_breakdowns"], 1)  # 총계 1,000억 = Finote 매출
            st2, _ = collect.process(c, dart, {}, args(False), "x")
            self.assertEqual(st2["cache"], "재사용")
            self.assertEqual(len(dart.requested), 1)  # 두 번째는 다시 받지 않는다
            out = Path(d) / "o"
            out.mkdir()
            collect.summarize([doc], out)
            for f in ("sections.csv", "revenue_breakdowns.csv", "product_candidates.csv", "evidence.csv", "kv_records.csv"):
                self.assertTrue((out / f).exists(), f)

    def test_no_sales_items_reported_as_not_provided(self):
        c = self.company()
        blob = zip_bytes({f"{c['rcept']}.xml": document([("1. 사업의 개요", "<P>개요</P>"),
                                                         ("2. 주요 제품 및 서비스", "<P>- 당사는 부동산투자회사로 해당사항 없습니다.</P>"),
                                                         ("4. 매출 및 수주상황", "<P>- 해당사항 없습니다.</P>")])})
        with tempfile.TemporaryDirectory() as d:
            st, _ = collect.process(c, FakeDart(Path(d), {("document.xml", c["rcept"]): blob}), {}, args(False), "x")
            self.assertEqual(st["revenue_status"], "공시 미제공(주요 제품·매출 항목이 '해당사항 없음')")

    def test_period_mismatch_flagged(self):
        c = {**self.company(), "rcept": "20260310000002"}
        blob = zip_bytes({f"{c['rcept']}.xml": document([("2. 주요 제품 및 서비스", SAMPLE_PRODUCTS)], start="2025년 07월 01일")})
        with tempfile.TemporaryDirectory() as d:
            st, doc = collect.process(c, FakeDart(Path(d), {("document.xml", c["rcept"]): blob}), {}, args(False), "x")
            self.assertIn("사업연도 6개월", st["report_check"])
            self.assertEqual(doc["meta"]["period_months"], 6)

    def test_api_error_not_cached_and_reported(self):
        c = self.company()
        err = '<?xml version="1.0" encoding="UTF-8"?><result><status>014</status><message>파일이 존재하지 않습니다.</message></result>'.encode()
        with tempfile.TemporaryDirectory() as d:
            dart = FakeDart(Path(d), {("document.xml", c["rcept"]): err})
            st, doc = collect.process(c, dart, {}, args(False), "x")
            self.assertIsNone(doc)
            self.assertEqual(st["download"], "수집 실패(api-014)")
            self.assertFalse((Path(d) / "documents" / f"{c['rcept']}.zip").exists())

    def test_offline_without_cache_fails_cleanly(self):
        c = self.company()
        with tempfile.TemporaryDirectory() as d:
            st, doc = collect.process(c, FakeDart(Path(d), {}, offline=True), {}, args(False), "x")
            self.assertIsNone(doc)
            self.assertEqual(st["download"], "수집 실패")
            self.assertIn("오프라인", st["error"])


    def test_attachment_only_amendment_not_used_for_body(self):
        items = [{"rcept_no": "20260310000001", "report_nm": "사업보고서 (2025.12)"},
                 {"rcept_no": "20260319000002", "report_nm": "[첨부정정]사업보고서 (2025.12)"}]
        with tempfile.TemporaryDirectory() as d:
            dart = FakeDart(Path(d), {("list.json", "C1"): json.dumps({"status": "000", "list": items}).encode()})
            info = collect.resolve_filing(self.company(), dart, {"900001": "C1"}, True)
            self.assertEqual(info["selected_rcept"], "20260310000001")
            self.assertEqual(len(info["amendments"]), 1)  # 기록은 남긴다

    def test_missing_amendment_body_falls_back(self):
        c = self.company()
        items = [{"rcept_no": c["rcept"], "report_nm": "사업보고서 (2025.12)"},
                 {"rcept_no": "20260420000009", "report_nm": "[기재정정]사업보고서 (2025.12)"}]
        err = '<result><status>014</status><message>파일이 존재하지 않습니다.</message></result>'.encode()
        with tempfile.TemporaryDirectory() as d:
            dart = FakeDart(Path(d), {("list.json", "C1"): json.dumps({"status": "000", "list": items}).encode(),
                                      ("document.xml", "20260420000009"): err, ("document.xml", c["rcept"]): GOOD_ZIP(c["rcept"])})
            st, doc = collect.process(c, dart, {"900001": "C1"}, args(True), "x")
            self.assertEqual(st["download"], "수집 성공")
            self.assertEqual(doc["meta"]["rcept_no"], c["rcept"])
            self.assertIn("본문 없음(014)", doc["meta"]["selection"])


class KeySafety(unittest.TestCase):
    def test_key_masked_in_errors(self):
        with tempfile.TemporaryDirectory() as d:
            dart = collect.Dart(FAKE_KEY, Path(d), 0, False, lambda *a: None)
            self.assertNotIn(FAKE_KEY, dart.mask(f"https://x/api?crtfc_key={FAKE_KEY}&a=1"))

    def test_missing_key_refuses_network(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "a.js"
            fake_archive(p)
            import os
            saved = os.environ.pop("DART_API_KEY", None)
            try:
                rc = collect.main(["--archive", str(p), "--codes", "900001", "--out", str(Path(d) / "o"), "--cache", str(Path(d) / "c")])
            finally:
                if saved is not None:
                    os.environ["DART_API_KEY"] = saved
            self.assertEqual(rc, 2)

    def test_key_not_in_source(self):
        here = Path(collect.__file__).parent
        for f in here.glob("*.py"):
            text = f.read_text(encoding="utf-8")
            self.assertNotRegex(text, r"crtfc_key=[0-9a-f]{40}", f.name)


class Resume(unittest.TestCase):
    def test_batches_accumulate_in_same_folder(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            p = d / "a.js"
            fake_archive(p)
            cache = d / "c"
            for code, rcept in [("900001", "20260310000001"), ("900002", "20260311000002")]:
                (cache / "documents").mkdir(parents=True, exist_ok=True)
                (cache / "documents" / f"{rcept}.zip").write_bytes(GOOD_ZIP(rcept))
            base = ["--archive", str(p), "--codes", "all", "--out", str(d / "o"), "--cache", str(cache), "--offline", "--no-amend-check"]
            self.assertEqual(collect.main(base + ["--limit", "1"]), 0)
            self.assertEqual(collect.main(base + ["--offset", "1", "--limit", "1"]), 0)
            status = (d / "o" / "status.csv").read_text(encoding="utf-8-sig")
            self.assertIn("900001", status)
            self.assertIn("900002", status)
            sections = (d / "o" / "sections.csv").read_text(encoding="utf-8-sig")
            self.assertIn("900001", sections)
            self.assertIn("900002", sections)


if __name__ == "__main__":
    unittest.main()

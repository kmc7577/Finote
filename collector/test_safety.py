import csv
import io
import json
import os
import tempfile
import unittest
import zipfile
from http.client import IncompleteRead
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError

import bulk
import collect
from test_collect import XML, R, archive


def document(text):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        z.writestr(R + ".xml", text)
    return data.getvalue()


class Recovery(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.args = SimpleNamespace(
            cache=root / "cache",
            out=root / "out",
            input=Path("inputs.jsonl"),
            codes="000020",
            limit=2,
            max_requests=3,
            delay=0,
            offline=False,
            plan=False,
            workers=1,
        )
        key = patch.dict(os.environ, DART_API_KEY="X" * 40)
        key.start()
        self.addCleanup(key.stop)
        self.candidates = self.args.out / "candidates.csv"
        self.args.approve = self.args.out / "reviewed.csv"

    def rows(self, path):
        with path.open(encoding="utf-8-sig", newline="") as stream:
            return list(csv.reader(stream))

    def progress(self):
        return json.loads((self.args.out / "progress.json").read_text())

    def collect(self, data):
        with patch("collect.fetch", return_value=data):
            return collect.run(self.args)

    @patch("collect.time.sleep")
    @patch("collect.request.build_opener")
    def test_partial_timeout_and_recovery(self, opener, sleep):
        client = opener.return_value
        read = client.open.return_value.__enter__.return_value.read
        read.side_effect = [IncompleteRead(b"PK"), TimeoutError(), archive()]
        self.assertEqual(collect.run(self.args), 0)
        self.assertEqual(self.progress()["http_requests"], 3)
        self.assertGreater(client.open.call_args.kwargs["timeout"], 50)
        self.assertEqual([x.args[0] for x in sleep.call_args_list], [2, 4])

    @patch("collect.time.sleep")
    @patch("collect.request.build_opener")
    def test_invalid_zip_quota_and_resume(self, opener, sleep):
        read = opener.return_value.open.return_value.__enter__.return_value.read
        read.side_effect = [b"PKtruncated", b"PKtruncated", archive()]
        self.args.max_requests = 2
        self.assertEqual(collect.run(self.args), 2)
        self.assertEqual(self.progress()["stop"], "request_budget")
        self.assertEqual(self.progress()["http_requests"], 2)
        self.assertFalse((self.args.cache / (R + ".zip")).exists())
        self.assertEqual(collect.run(self.args), 0)
        self.assertEqual(self.progress()["http_requests"], 1)

    @patch("collect.request.build_opener")
    def test_throttle_stops_without_logging_url(self, opener):
        opener.return_value.open.side_effect = HTTPError(
            "https://invalid/?secret", 429, "secret", {}, None
        )
        self.assertEqual(collect.run(self.args), 2)
        self.assertEqual(self.progress()["stop"], "http_429")
        self.assertNotIn("secret", str(self.progress()))
        self.assertEqual(self.progress()["http_requests"], 1)

    def test_report_identity(self):
        for title, state in [
            ("", "title_missing"),
            ("<DOCUMENT-NAME>분기보고서</DOCUMENT-NAME>", "wrong_report"),
        ]:
            text = XML.replace("<DOCUMENT-NAME>사업보고서</DOCUMENT-NAME>", title)
            with self.assertRaisesRegex(bulk.Bad, state):
                collect.read_zip(document(text), R)

    def test_pending_failure_and_no_candidates_are_different(self):
        self.args.offline = True
        self.assertEqual(collect.run(self.args), 2)

        def status():
            row = self.rows(self.args.out / "status.csv")[1]
            return row[3], row[6]

        self.assertEqual(status(), ("pending", ""))
        raw = self.args.cache / (R + ".zip")
        bulk.atomic(raw, document(XML.replace("사업의 내용", "다른 장")))
        self.assertEqual(collect.run(self.args), 2)
        self.assertEqual(status(), ("section_missing", ""))
        bulk.atomic(raw, document(XML.replace("품 목", "기타 제목")))
        self.assertEqual(collect.run(self.args), 0)
        self.assertEqual(status(), ("no_candidates", "0"))

    def test_direct_review_protected_and_fabricated_row_rejected(self):
        self.assertEqual(self.collect(archive()), 0)
        rows = self.rows(self.candidates)
        rows[1][-1] = "승인"
        collect.write_csv(self.candidates, rows)
        with self.assertRaisesRegex(bulk.Stop, "검토 기록 보호"):
            collect.run(self.args)
        self.assertEqual(self.rows(self.candidates), rows)
        collect.approve(SimpleNamespace(**{**vars(self.args), "approve": self.candidates}))
        rows[1][2] = "없는 상품"
        collect.write_csv(self.args.approve, rows)
        with self.assertRaisesRegex(bulk.Bad, "unverified_candidate"):
            collect.approve(self.args)
        self.assertEqual(self.rows(self.args.out / "products.csv")[1], ["000020", R, "DRAM"])

    def test_changed_source_after_review(self):
        self.collect(archive())
        rows = self.rows(self.candidates)
        rows[1][-1] = "승인"
        collect.write_csv(self.args.approve, rows)
        bulk.atomic(self.args.cache / (R + ".zip"), archive("cp949"))
        with self.assertRaisesRegex(bulk.Bad, "stale_review"):
            collect.approve(self.args)

    def test_invalid_input(self):
        path = Path(self.args.out.parent, "invalid.jsonl")
        for row in ["", "null", "[]", '{"code": "123"}', '["005930", "기업", 1, "20260310002820"]']:
            path.write_text(row)
            with self.assertRaisesRegex(bulk.Bad, "invalid_manifest"):
                collect.select(path, "all")

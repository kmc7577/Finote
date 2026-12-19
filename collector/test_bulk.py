import argparse
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import bulk
import collect
from benchmark import fixture


class BulkTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.a = argparse.Namespace(
            input=Path("inputs.jsonl"),
            codes="pilot",
            cache=root / "cache",
            out=root / "out",
            delay=0,
            offline=False,
            plan=False,
            limit=2,
            workers=1,
            continuous=False,
            retry_failed=False,
            reparse=False,
        )
        self.rows = collect.select(self.a.input, self.a.codes)
        env = patch.dict(os.environ, DART_API_KEY="X" * 40)
        env.start()
        self.addCleanup(env.stop)

    def stats(self):
        return json.loads((self.a.out / "progress.json").read_text(encoding="utf8"))

    def test_resumption_and_output_recovery(self):
        with patch("collect.fetch", side_effect=fixture) as network:
            for i in range(3):
                self.assertEqual(collect.run(self.a), 2 if i < 2 else 0)
                self.assertEqual(self.stats()["parsed"], 2)
                self.assertEqual(self.stats()["pending"], 4 - 2 * i)
            path = self.a.out / "candidates.csv"
            original = path.read_bytes()
            path.unlink()
            self.assertEqual(collect.run(self.a), 0)
            self.assertEqual(self.stats()["parsed"], 0)
            self.assertEqual(path.read_bytes(), original)
            (self.a.cache / (self.rows[0][3] + ".json")).unlink()
            collect.run(self.a)
            self.assertEqual(self.stats()["parsed"], 1)
            self.assertEqual(network.call_count, 6)

    def test_changed_input_and_manual_refresh(self):
        self.a.continuous = True
        with patch("collect.fetch", side_effect=fixture) as network:
            self.assertEqual(collect.run(self.a), 0)
            r = self.rows[0][3]
            bulk.atomic(self.a.cache / (r + ".zip"), fixture(r, ""))
            self.assertEqual(collect.run(self.a), 0)
            self.assertEqual(self.stats()["parsed"], 1)
            self.a.reparse = True
            collect.run(self.a)
            self.assertEqual(self.stats()["parsed"], 6)
            self.assertEqual(network.call_count, 6)

    def test_missing_file_does_not_block_following_batches(self):
        self.a.limit = 1
        with patch("collect.fetch", side_effect=bulk.Bad("dart_014")):
            collect.run(self.a)
        with patch("collect.fetch", side_effect=fixture) as network:
            collect.run(self.a)
            self.assertEqual(network.call_args.args[0], self.rows[1][3])
            self.a.continuous = True
            self.assertEqual(collect.run(self.a), 2)
            self.assertEqual(self.stats()["failed"], 1)
            self.a.retry_failed = True
            self.assertEqual(collect.run(self.a), 0)
            self.assertEqual(network.call_count, 6)

    def test_quota_stop_and_resume(self):
        self.a.continuous = True
        with patch(
            "collect.fetch", side_effect=[fixture(self.rows[0][3], ""), bulk.Stop("dart_020")]
        ) as network:
            self.assertEqual(collect.run(self.a), 2)
            self.assertEqual(network.call_count, 2)
            self.assertEqual(self.stats()["stop"], "dart_020")
            self.assertEqual(self.stats()["pending"], 5)
        with patch("collect.fetch", side_effect=fixture) as network:
            self.assertEqual(collect.run(self.a), 0)
            self.assertEqual(network.call_count, 5)

    def test_interrupt(self):
        with patch("collect.fetch", side_effect=[fixture(self.rows[0][3], ""), KeyboardInterrupt()]):
            with self.assertRaises(KeyboardInterrupt):
                collect.run(self.a)
        self.assertEqual(self.stats()["completed"], 1)
        self.a.continuous = True
        with patch("collect.fetch", side_effect=fixture) as network:
            self.assertEqual(collect.run(self.a), 0)
            self.assertEqual(network.call_count, 5)

    def test_retry_damaged_file(self):
        self.a.codes = self.rows[0][0]
        self.a.cache.mkdir()
        bad = self.a.cache / (self.rows[0][3] + ".zip")
        bad.write_bytes(b"broken")
        with patch("collect.fetch", side_effect=fixture) as network:
            self.assertEqual(collect.run(self.a), 2)
            self.a.retry_failed = True
            self.assertEqual(collect.run(self.a), 0)
            self.assertTrue(zipfile.is_zipfile(bad))
            self.assertEqual(network.call_count, 1)

    def test_lock_and_budget(self):
        self.a.max_requests = 1
        with (
            bulk.session(self.a),
            patch("collect.request.build_opener") as op,
            patch("collect.time.sleep"),
        ):
            with self.assertRaisesRegex(bulk.Stop, "busy"):
                with bulk.session(self.a):
                    pass
            op.return_value.open.side_effect = OSError()
            with self.assertRaisesRegex(bulk.Stop, "request_budget"):
                collect.fetch(self.rows[0][3], "X" * 40)
            self.assertEqual(op.return_value.open.call_count, 1)

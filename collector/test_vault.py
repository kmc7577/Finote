"""Offline guardrails. Set FINOTE_TEST_DSN to an empty disposable database for integration tests."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import bulk
import collect
import vault
from benchmark import fixture


class Guardrails(unittest.TestCase):
    def test_session_pooler_only(self):
        good = "postgresql://finote_collector.ref:p%40ss@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres"
        self.assertEqual(vault.postgres_options(good)["password"], "p@ss")
        for url in [
            good.replace("finote_collector", "postgres"),
            good + "?sslmode=disable",
            good.replace(".com:", ".com.example.org:"),
            good.replace("5432", "6543"),
        ]:
            with self.assertRaises(bulk.Stop):
                vault.postgres_options(url)

    def test_metadata_revision(self):
        row = ["000001", "issuer", "123", "20260101000001"]
        self.assertNotEqual(vault.version(row), vault.version([row[0], row[1], "456", row[3]]))


@unittest.skipUnless(os.getenv("FINOTE_TEST_DSN"), "needs a disposable PostgreSQL database and moto")
class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg

        cls.db = psycopg.connect(os.environ["FINOTE_TEST_DSN"], autocommit=True)
        cls.addClassCleanup(cls.db.close)
        # Never run schema setup against a hosted or existing application database.
        if not cls.db.info.host.startswith("/") or cls.db.info.dbname != "finote_vault_test":
            raise ValueError("use a disposable local Unix socket test database")
        sql = vault.ROOT.parent / "supabase/migrations/202612190001_collector.sql"
        cls.db.execute(sql.read_text())

    def setUp(self):
        import boto3
        from moto import mock_aws

        self.db.execute("reset role")
        self.db.execute(
            "truncate finote_archive.attempts, finote_archive.extractions, finote_archive.filings"
        )
        self.db.execute("set role finote_collector")
        mock = mock_aws()
        mock.start()
        self.addCleanup(mock.stop)
        self.client = boto3.client("s3", region_name="us-east-1")
        self.client.create_bucket(Bucket="finote-test")
        self.objects = vault.Objects(self.client, "finote-test")
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.args = SimpleNamespace(
            input=vault.ROOT / "inputs.jsonl",
            codes="005930",
            action="sync",
            cache=root / "cache",
            out=root / "output",
            limit=1,
            max_requests=3,
            delay=0,
            retry_failed=False,
        )
        self.row = collect.select(self.args.input, self.args.codes)[0]
        self.receipt = self.row[3]
        self.raw = fixture(self.receipt, "")
        fake = patch("vault.download", return_value=self.raw)
        self.get = fake.start()
        self.addCleanup(fake.stop)

    def execute_action(self, action="sync"):
        self.args.action = action
        return vault.run(self.args, self.db, self.objects)

    def test_restore_and_skip_on_clean_runner(self):
        self.assertEqual(self.execute_action("check"), 0)
        self.assertEqual(self.execute_action(), 0)
        self.args.cache = self.args.out.parent / "empty"
        self.assertEqual(self.execute_action(), 0)
        self.assertEqual(self.execute_action("restore"), 0)
        self.get.assert_called_once()
        self.assertEqual((self.args.cache / (self.receipt + ".zip")).read_bytes(), self.raw)
        doc = json.loads((self.args.cache / (self.receipt + ".json")).read_bytes())
        self.assertEqual(doc["candidates"][0][2], "DRAM")
        self.args.offline = True
        self.args.plan = False
        self.assertEqual(collect.run(self.args), 0)
        self.assertIn("DRAM", (self.args.out / "candidates.csv").read_text())

    def test_raw_survives_interrupted_json_write(self):
        original = self.objects.put

        def interrupted(receipt, ext, data):
            result = original(receipt, ext, data)
            if ext == "json":
                raise OSError("lost connection after object upload")
            return result

        with patch.object(self.objects, "put", side_effect=interrupted):
            self.assertEqual(self.execute_action(), 2)
        self.assertIsNone(vault.lookup(self.db, self.receipt, vault.version(self.row))[2])
        self.args.cache = self.args.out.parent / "another"
        self.assertEqual(self.execute_action(), 0)
        self.get.assert_called_once()
        self.assertEqual(self.client.list_objects_v2(Bucket="finote-test")["KeyCount"], 2)

    def test_reparse_without_dart(self):
        self.execute_action()
        self.args.cache = self.args.out.parent / "next"
        with patch("vault.version", return_value="2" * 64):
            self.assertEqual(self.execute_action(), 0)
        self.get.assert_called_once()
        self.assertEqual(
            self.db.execute("select count(*) from finote_archive.extractions").fetchone()[0], 2
        )

    def test_corrupt_object_rejected(self):
        self.execute_action()
        key = vault.object_key(self.receipt, vault.digest(self.raw), "zip")
        self.client.put_object(Bucket="finote-test", Key=key, Body=b"corrupted")
        self.args.cache = self.args.out.parent / "new"
        with self.assertRaisesRegex(bulk.Stop, "object_integrity_error"):
            self.execute_action("restore")
        self.assertFalse((self.args.cache / (self.receipt + ".zip")).exists())

    def test_no_delete_or_update(self):
        import psycopg

        for sql in [
            "delete from finote_archive.filings",
            "update finote_archive.attempts set requests=1",
        ]:
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):
                self.db.execute(sql)

    def test_permanent_failure_does_not_block_next_batch(self):
        self.args.codes = "005930,000020"
        self.get.side_effect = [bulk.Bad("dart_014"), fixture("20260318001027", "")]
        self.assertEqual(self.execute_action(), 2)
        self.assertEqual(self.execute_action(), 2)
        self.assertEqual(self.get.call_args.args[0], "20260318001027")
        self.args.retry_failed = True
        self.get.side_effect = None
        self.assertEqual(self.execute_action(), 0)
        self.assertEqual(self.get.call_count, 3)

    def test_mismatched_local_file_preserved(self):
        self.execute_action()
        path = self.args.cache / (self.receipt + ".zip")
        path.write_bytes(b"manual backup")
        with self.assertRaisesRegex(bulk.Stop, "local_zip_conflict"):
            self.execute_action("restore")
        self.assertEqual(path.read_bytes(), b"manual backup")

    def test_throttled_request_resumable(self):
        def quota(receipt):
            bulk.before_request()
            raise bulk.Stop("dart_020")

        self.get.side_effect = quota
        self.assertEqual(self.execute_action(), 2)
        self.assertEqual(
            self.db.execute(
                "select state,requests,needs_review from finote_archive.attempts"
            ).fetchone(),
            ("dart_020", 1, False),
        )
        self.get.side_effect = None
        self.assertEqual(self.execute_action(), 0)

    def test_connection_check_rejects_privileged_role(self):
        self.db.execute("reset role")
        with self.assertRaisesRegex(bulk.Stop, "unexpected_database_privileges"):
            self.execute_action("check")

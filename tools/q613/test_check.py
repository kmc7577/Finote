from hashlib import sha256
import unittest

import httpx
from tools.q613.check import SITE, check, targets


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.catalog = {str(i): {"digest": "b"*16} for i in range(100000, 100200)}
        self.digest = sha256(b"ok").hexdigest()
        self.files = {name: self.digest for name in (
            "index.html", "analyze/index.html", "privacy/index.html", "sources/index.html",
            "engine/overview/005930.json", "engine/overview/271560.json", "engine/projection-core.js",
            "engine/report-fonts.json", "_worker.js", "_routes.json")}
        for code in self.catalog:
            for path in (f"studies/{code}-bbbbbbbbbbbbbbbb.json", f"insights/{code}.json", f"company/{code}.js"):
                self.files["engine/" + path] = self.digest

    def test_public_only(self):
        paths = dict(targets(self.catalog, self.files))
        self.assertEqual(len(paths), 608)
        self.assertEqual(paths["/analyze/"], self.digest)
        self.assertIn("/", paths)
        self.assertNotIn("/_worker.js", paths)
        self.assertNotIn("/_routes.json", paths)

    def test_missing_stale_or_unsafe(self):
        for name in ("../secret", "/api/admin/summary", "analyze/index.html?test", ".env"):
            with self.assertRaises(ValueError):
                list(targets(self.catalog, {**self.files, name: self.digest}))
        self.catalog["100042"]["digest"] = "a"*16
        with self.assertRaisesRegex(ValueError, "100042"):
            list(targets(self.catalog, self.files))
        self.catalog.pop("100042")
        with self.assertRaisesRegex(ValueError, "count"):
            list(targets(self.catalog, self.files))

    def test_bytes_redirects_and_retries(self):
        for codes, content, expected in [
            ([200], b"ok", None), ([503, 200], b"ok", None), ([200], b"stale", "digest"),
            ([302], b"ok", "302"), ([404], b"ok", "404"), ([503]*3, b"ok", "503"),
        ]:
            def handle(req):
                self.assertEqual(str(req.url), SITE + "/analyze/")
                self.assertEqual(req.method, "GET")
                return httpx.Response(codes.pop(0), content=content)
            with httpx.Client(transport=httpx.MockTransport(handle)) as client:
                failure = check(client, ("/analyze/", self.digest), lambda _: None)
            self.assertEqual(failure and failure["error"], expected)
            self.assertEqual(codes, [])

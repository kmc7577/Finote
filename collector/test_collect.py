import csv
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import collect as c

R = "20260318001027"
XML = """<DOCUMENT><DOCUMENT-NAME>사업보고서</DOCUMENT-NAME>
<SECTION-1><TITLE ATOC="Y">II. 사업의 내용</TITLE><TITLE>1. 사업의 개요</TITLE><P>시험 데이터</P>
<TITLE>2. 주요 제품 및 서비스</TITLE>
<TABLE><TR><TH>품 목</TH><TH>매출</TH></TR><TR><TD>DRAM</TD><TD>30</TD></TR>
<TR><TD>DRAM</TD><TD>40</TD></TR><TR><TD>합계</TD><TD>70</TD></TR>
<TR><TD>=SUM(A1)</TD><TD>70</TD></TR></TABLE>
<TITLE>3. 원재료 및 생산설비</TITLE><P>모의 원재료</P></SECTION-1>
<SECTION-1><TITLE>III. 재무에 관한 사항</TITLE><P>제외할텍스트</P></SECTION-1></DOCUMENT>"""


def archive(enc="utf8"):
    f = c.io.BytesIO()
    with c.zipfile.ZipFile(f, "w") as z:
        z.writestr("notes.xml", "첨부")
        z.writestr(R + ".xml", XML.encode(enc))
    return f.getvalue()


class Test(unittest.TestCase):
    def test_input(self):
        self.assertEqual(len(c.select(Path("inputs.jsonl"), "all")), 2446)
        self.assertEqual(len(c.select(Path("inputs.jsonl"), "pilot")), 6)

    def test_xml(self):
        for enc in ["utf8", "cp949"]:
            parts, items = c.extract(c.read_zip(archive(enc), R))
            self.assertNotIn("제외할텍스트", str(parts))
            self.assertIn("설비", parts)
            self.assertEqual(list(items), ["DRAM"])

    def test_wrong(self):
        with self.assertRaises(c.Bad):
            c.read_zip(archive(), "20261231009999")
        with self.assertRaises(c.Bad):
            c.extract("<SECTION-1>내용</SECTION-1>")

    def test_limit(self):
        with patch("collect.request.build_opener") as op:
            op.return_value.open.return_value.__enter__.return_value.read.return_value = (
                b"<result><status>020</status></result>"
            )
            with self.assertRaisesRegex(c.Stop, "dart_020"):
                c.fetch(R, "Z" * 40)

    def test_run(self):
        with tempfile.TemporaryDirectory() as temp:
            d = Path(temp)
            a = c.argparse.Namespace(
                out=d,
                cache=d,
                input=Path("inputs.jsonl"),
                codes="000020",
                offline=False,
                plan=False,
                limit=6,
                delay=1,
            )
            with (
                patch.dict(c.os.environ, DART_API_KEY="Z" * 40),
                patch("collect.fetch", return_value=archive()) as get,
            ):
                self.assertEqual(c.run(a), 0)
                self.assertEqual(c.run(a), 0)
                get.assert_called_once()
            a.approve = d / "candidates.csv"
            c.approve(a)
            self.assertEqual(len((d / "products.csv").read_text(encoding="utf-8-sig").splitlines()), 1)
            with a.approve.open(encoding="utf-8-sig", newline="") as f:
                rows = list(csv.reader(f))
            rows[1][-1] = "승인"
            c.write_csv(a.approve, rows)
            c.approve(a)
            subprocess.run(
                [
                    sys.executable,
                    "finote_classify.py",
                    "--snapshot",
                    "inputs.jsonl",
                    "--products",
                    str(d / "products.csv"),
                    "--out",
                    str(d),
                ],
                check=True,
            )
            self.assertEqual(c.json.loads((d / "rows.json").read_text(encoding="utf8"))[0][5], "메모리")

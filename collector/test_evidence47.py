import json
import tempfile
import unittest
from pathlib import Path

import evidence47 as e


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        self.xml = ("<TITLE>II. 사업의 내용</TITLE><TITLE>판매</TITLE>"
                    "<P>기존 고객사가 전기차용 소재를 구매하고 있습니다. 수요는 1.5% 감소했습니다.</P>"
                    "<P>단위: 천USD</P><TABLE><TR><TD>품목</TD><TD>금액</TD></TR>"
                    "<TR><TD>항공유</TD><TD>1,200</TD></TR>"
                    "<TR><TD>차감</TD><TD>(150)</TD></TR></TABLE>")

    def test_discovery_without_revenue(self):
        result = e.discover(self.xml, ["소재"])
        self.assertEqual(result["고객·용도"]["leads"][0][1], "P1.1")
        self.assertEqual(result["수요 하방"]["leads"][0][1], "P1.2")
        self.assertFalse(result["수요 상방"]["leads"])

    def test_rows_and_sentences(self):
        q, t = e.extract(self.xml, [(1,"감소"),(1,"수요")], [(1,1,[2,3],"천USD","법인")])
        self.assertEqual(list(q), ["P1.2"])
        self.assertEqual(q["P1.2"][-1], "수요는 1.5% 감소했습니다.")
        refs = ["1.2.2", "1.3.2"]
        self.assertEqual(e.check_sums(t, [("합",refs,1050)])[0][-1], 1050)
        with self.assertRaises(ValueError):
            e.check_sums(t, [("합",refs,1200)])

    def test_wrong_currency(self):
        with self.assertRaisesRegex(ValueError, "unit"):
            e.extract(self.xml, [(1,"감소")], [(1,1,[2],"백만원","법인")])

    def test_missing_anchor(self):
        with self.assertRaisesRegex(ValueError, "missing"):
            e.extract(self.xml, [(1,"증가")], [(1,1,[2],"천USD","법인")])

    def test_delivery(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            code = "005930"
            data = e.encode(dict(code=code,receipt=e.PILOT[code][0]))
            item = dict(file=code+".json",sha256=e.digest(data),receipt=e.PILOT[code][0])
            path = folder / item["file"]
            with self.assertRaises(FileNotFoundError):
                e.read_packet(folder, code, item)
            path.write_bytes(data)
            self.assertEqual(e.read_packet(folder, code, item), data)
            for wrong in (dict(file="../005930.json"), dict(receipt="0"), dict(sha256="0")):
                with self.assertRaises(ValueError):
                    e.read_packet(folder, code, {**item, **wrong})
            data = e.encode({**json.loads(data), "code":"000660"})
            path.write_bytes(data)
            with self.assertRaises(ValueError):
                e.read_packet(folder, code, {**item,"sha256":e.digest(data)})

    def test_profiles(self):
        self.assertEqual(len(e.PILOT), 10)
        self.assertEqual(len({p[0] for p in e.PILOT.values()}), 10)
        for receipt, sentences, tables, *_ in e.PILOT.values():
            self.assertRegex(receipt, r"^\d{14}$")
            for p, anchor in sentences:
                self.assertTrue(p and anchor)
            self.assertEqual(len(tables), len({t[0] for t in tables}))

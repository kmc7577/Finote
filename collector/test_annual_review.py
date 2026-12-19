import unittest
from collect import extract


def report(rows, industry=''):
    xml = ('<SECTION-1><TITLE>II. 사업의 내용</TITLE>'
           '<TITLE>2. 주요 제품</TITLE><TABLE>' + rows +
           '</TABLE></SECTION-1><P>다음 장</P>')
    return extract(xml, industry)


class AnnualReview(unittest.TestCase):
    def test_rowspan(self):
        rows = ('<TR><TH>구분</TH><TH>품목</TH></TR>'
                '<TR><TD ROWSPAN="2">제품</TD><TD>승용</TD></TR>'
                '<TR><TD>RV</TD></TR>')
        parts, found = report(rows)
        self.assertEqual(list(found), ['승용', 'RV'])
        self.assertEqual(found['RV'][2], 3)
        self.assertNotIn('다음 장', str(parts))

    def test_orders(self):
        _, found = report('<TR><TH>품목</TH><TH>수주일자</TH><TH>수주잔고</TH></TR>'
                          '<TR><TD>철도A</TD><TD>2025</TD><TD>100</TD></TR>')
        self.assertFalse(found)

    def test_duplicate_and_elimination(self):
        _, found = report('<TR><TH>품목</TH></TR><TR><TD>OLED 패널</TD></TR>'
                          '<TR><TD>OLED패널</TD></TR><TR><TD>부문간 내부거래 제거 등</TD></TR>')
        self.assertEqual(list(found), ['OLED 패널'])

    def test_bank_scope(self):
        rows = ('<TR><TD>구분</TD><TD>내용</TD></TR>'
                '<TR><TD>입출금통장</TD><TD>예금 상품</TD></TR>')
        self.assertFalse(report(rows)[1])
        self.assertIn('입출금통장', report(rows, '64121')[1])
        self.assertFalse(report(rows.replace('예금 상품','일반 정보'), '64121')[1])

    def test_asset_scope(self):
        rows = ('<TR><TD>구 분</TD><TD>타워 A</TD></TR>'
                '<TR><TD>위치</TD><TD>서울</TD></TR>'
                '<TR><TD>주요 임차인</TD><TD>임차사</TD></TR>')
        self.assertFalse(report(rows)[1])
        self.assertEqual(report(rows, '681')[1]['타워 A'][2], 1)
        self.assertFalse(report(rows.replace('위치','기타'), '681')[1])

    def test_literal_text(self):
        self.assertIn('<Manufacturing Excellence>', str(report('<TR><TD><Manufacturing Excellence></TD></TR>')[0]))

    def test_repeated_section_order(self):
        order = []
        xml = ('<SECTION-1><TITLE>II. 사업의 내용</TITLE><P>제조</P>'
               '<TITLE>주요 제품</TITLE><P>장비</P>'
               '<TITLE>사업의 개요</TITLE><P>금융</P></SECTION-1>')
        sections, _ = extract(xml, order=order)
        self.assertEqual(order, [['개요',0],['제품',0],['개요',1]])
        self.assertEqual(sections['개요'], '제조\n금융')

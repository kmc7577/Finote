import unittest

from business import amount, extract_business

COVER = "<P>사업연도 2025년 01월 01일부터 2025년 12월 31일까지</P>"
NOTE = "<TITLE>III. 재무에 관한 사항</TITLE><TITLE>3. 연결재무제표 주석</TITLE>"
CURRENT = "<P>당기 (단위: 천원)</P>"


def table(*rows):
    return "<TABLE>" + "".join(
        "<TR>" + "".join(f"<TD>{c}</TD>" for c in row.split("|")) + "</TR>"
        for row in rows
    ) + "</TABLE>"


def metrics(xml, industry="60"):
    return {r[4]: r[5:10] for r in extract_business(COVER + xml, industry, "가상항공") if r[5] != ""}


class AnnualBusiness(unittest.TestCase):
    def test_segments(self):
        xml = NOTE + CURRENT + table("부문|부문합계", "영화|음악|기타", "순매출액|60|20|120|200")
        data = metrics(xml)
        self.assertEqual(data["영화"], [60, "천원", 200, 30, "최우선"])
        self.assertEqual(data["음악"][-1], "주요")
        self.assertEqual(metrics(xml, "661")["음악"][2:4], ["", ""])
        for bad in (xml.replace("당기", "전기"), xml.replace("당기", "당기4분기"),
                    xml.replace("연결", ""), xml.replace("200", "210"), xml.replace("120", "-")):
            self.assertFalse(metrics(bad))
        self.assertEqual(extract_business(COVER.replace("01월", "07월") + xml, "", ""), [])

    def test_adjusted(self):
        xml = NOTE + CURRENT + table(
            "A부문|B부문|연결조정|총계", "총매출액|80|20|(10)|90", "영업손익|(3)|7|0|4"
        )
        data = metrics(xml)
        self.assertEqual(data["A부문"][2:4], [100, 80])
        self.assertEqual(data["A부문 영업이익"][-1], "적자 검토")
        self.assertNotIn("연결조정", data)

    def test_vertical(self):
        xml = NOTE + CURRENT + table(
            "영업수익|영업이익", "보고부문|통신|70|5", "부동산|30|0", "부문합계|100|5"
        )
        self.assertEqual(metrics(xml)["부동산 영업이익"][0], 0)
        self.assertFalse(metrics(xml.replace("100</TD><TD>5", "100</TD><TD>4")))

    def test_brokerage(self):
        xml = NOTE + "<P>순수수료손익에 대한 공시</P>" + CURRENT + table(
            "공시금액", "수탁수수료수익|1,025", "총수수료비용|(235)", "순수수료손익|790"
        )
        self.assertEqual(metrics(xml, "661")["총수수료비용"][0], -235)
        self.assertFalse(metrics(xml, "511"))
        self.assertFalse(metrics(xml.replace("당기", "전기"), "661"))
        self.assertIsNone(amount("1,25"))

    def test_telecom(self):
        xml = ("<TITLE>IV. 이사의 경영진단</TITLE>"
               "<P>2025년 초고속인터넷 사업은 5억원 증가한 1조 2,000억원을 기록했다.</P>")
        self.assertEqual(metrics(xml, "61")["초고속인터넷사업"][0], 12000)
        for bad in ("2024년", "2025년 3분기", "2025년 전망"):
            self.assertFalse(metrics(xml.replace("2025년", bad), "61"))

    def test_airlines(self):
        xml = "<TITLE>II. 사업의 내용</TITLE>" + table(
            "(단위:억원)", "2025년|2024년|2023년", "매출액|비율",
            "가상항공|항공운송|화물|35|10%|31|9%|30|10%",
            "다른항공|항공운송|화물|50|10%|30|9%|20|10%"
        )
        self.assertEqual(metrics(xml, "511")["화물"][0], 35)
        self.assertFalse(metrics(xml.replace("2025년", "2025년4분기"), "511"))
        block = "<P>여객-백만인km, 화물-백만톤km</P>" + table(
            "2025년|2024년|2023년", "수송|금액", "1.여객|100|2|90|3|80|4"
        )
        rows = extract_business(COVER + xml + "<P>㈜가상항공</P>" + block
                                + "<P>주요종속회사 ㈜다른항공</P>" + block, "511", "가상항공")
        self.assertEqual([r[5] for r in rows if r[4] == "여객 수송"], [100])

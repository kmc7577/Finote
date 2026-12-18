"""가상 공시 XML과 ZIP을 만드는 테스트 도우미. 실제 회사 자료를 쓰지 않는다."""
import io
import zipfile


def table(rows, border="1", spans=None):
    """rows: 셀 문자열 목록. spans: {(r, c): (rowspan, colspan)} — 병합 셀을 만든다(덮이는 칸은 rows에서 None)."""
    spans = spans or {}
    out = [f'<TABLE BORDER="{border}" ACLASS="NORMAL"><TBODY>']
    for r_i, r in enumerate(rows):
        out.append("<TR>")
        for c_i, v in enumerate(r):
            if v is None:
                continue
            rs, cs = spans.get((r_i, c_i), (1, 1))
            attr = (f' ROWSPAN="{rs}"' if rs > 1 else "") + (f' COLSPAN="{cs}"' if cs > 1 else "")
            tag = "TH" if r_i == 0 else "TD"
            out.append(f"<{tag}{attr}>{v}</{tag}>")
        out.append("</TR>")
    out.append("</TBODY></TABLE>")
    return "".join(out)


def unit(text):
    return f'<TABLE BORDER="0"><TBODY><TR><TD ALIGN="RIGHT">{text}</TD></TR></TBODY></TABLE>'


def document(sections, name="사업보고서", company="가상전자주식회사", term=10, start="2025년 01월 01일", end="2025년 12월 31일", extra_sec1=""):
    """sections: [(제목, 본문 XML)]. 'II. 사업의 내용' 아래 SECTION-2로 넣는다."""
    subs = "".join(f'<SECTION-2 ACLASS="MANDATORY">\n<TITLE ATOC="Y">{t}</TITLE>\n{body}\n</SECTION-2>' for t, body in sections)
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n<DOCUMENT>\n'
        f'<DOCUMENT-NAME ACODE="11011">{name}</DOCUMENT-NAME>\n'
        f'<COMPANY-NAME AREGCIK="00000001">{company}</COMPANY-NAME>\n'
        f'<BODY><COVER><COVER-TITLE>사 업 보 고 서</COVER-TITLE><P>(제 {term} 기)</P>'
        f'<P>사업연도 {start} 부터 {end} 까지</P></COVER>\n'
        '<SECTION-1 ACLASS="MANDATORY"><TITLE ATOC="Y">I. 회사의 개요</TITLE><P>개요</P></SECTION-1>\n'
        f'<SECTION-1 ACLASS="MANDATORY"><TITLE ATOC="Y">II. 사업의 내용</TITLE>\n{subs}\n</SECTION-1>\n'
        f'{extra_sec1}'
        '<SECTION-1 ACLASS="MANDATORY"><TITLE ATOC="Y">III. 재무에 관한 사항</TITLE><P>재무</P></SECTION-1>\n'
        '</BODY></DOCUMENT>'
    )


def zip_bytes(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data if isinstance(data, bytes) else data.encode("utf-8"))
    return buf.getvalue()


SAMPLE_PRODUCTS = (
    "<P>가. 주요 제품 매출</P>" + unit("(단위 : 억원, %)")
    + table([["부 문", "주요 제품", "매출액", "비중"],
             ["가전 부문", "TV, 냉장고 등", "600", "60.0%"],
             ["부품 부문", "DRAM, 모바일AP 등", "500", "50.0%"],
             ["기타", "부문간 내부거래 제거 등", "△100", "△10.0%"],
             ["총 계", None, "1,000", "100.0%"]], spans={(4, 0): (1, 2)})
)

SAMPLE_SALES = (
    "<P>(1) 주요 지역별 매출 현황</P>" + unit("(단위 : 억원)")
    + table([["구 분", None, "제10기", "제9기"],
             ["내수", "국내", "200", "180"],
             ["수출", "미주", "300", "250"],
             [None, "유럽", "100", "90"],
             ["계", None, "600", "520"]], spans={(0, 0): (1, 2), (2, 0): (2, 1), (4, 0): (1, 2)})
    + "<P>※ 별도 기준의 내수ㆍ수출 매출 현황입니다.</P>"
    + "<P>나. 판매경로 등 당사 제품은 대리점을 거쳐 소비자에게 판매됩니다.</P>"
    + "<P>- 당사는 수주상황과 관련하여 해당사항이 없습니다.</P>"
)

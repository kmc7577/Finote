"""Conservative Chapter II fallbacks for review, retaining original cell locations."""
import re
from decimal import Decimal

from segment_tables import amount, evidence


def key(s):
    return "".join(s.split())


def fallback_cells(tables, industry):
    """Yield table, row, column and label. Never use a customer or project list."""
    for i, (topic, rows) in enumerate(tables):
        h = list(map(key, rows[0]))
        if industry.startswith("681") and len(rows) == 1 and len(h) == 1:
            if re.fullmatch(r"\[[^\[\]]{2,40}개요\]", h[0]) and i + 1 < len(tables):
                labels = {key(r[0]) for r in tables[i+1][1] if r}
                if {"소재지", "연면적", "주요임차인"} <= labels:
                    yield i, 0, 0, "임대자산 개요"
            continue
        if len(rows) < 2 or len(h) < 2 or topic not in ("개요", "제품", "매출"):
            continue
        if set(h) & {"수주일자", "발주처", "공사명", "현장명", "계약일", "수주총액"}:
            continue
        cols = []
        if industry.startswith("681") and h[:2] == ["건물명", "소재지"]:
            cols = [0]
        elif industry.startswith("66") and {"구분", "영업수익", "영업이익", "당기순이익"} <= set(h):
            cols = [h.index("구분")]
        elif industry.startswith(("64", "66")) and h[0] == "영업종류":
            for j, row in enumerate(rows[1:], 1):
                for k, cell in enumerate(row[:2]):
                    if key(cell) in {"순이자손익", "순수수료손익", "금융상품관련손익", "관리보수",
                                     "조합성과보수", "[펀드운용]", "[고유계정]"}:
                        yield i, j, k, rows[0][0]
            continue
        elif industry.startswith("64") and h == ["사업부문", "회사명", "주요사업내용"]:
            cols = [0]
        elif h[:2] == ["사업부문", "주요사업내역"] and "매출액" in map(key, rows[1]):
            cols = [0]
        elif {"구분", "분류기준", "주요재화및용역", "매출비중"} <= set(h):
            cols = [h.index("구분")]
        elif h[:2] == ["사업부문", "매출유형"] and len(h) > 2:
            if h[2].startswith("품목") and any(len(r) > 2 and key(r[2]) in {"내수", "수출"} for r in rows):
                cols = [0, 1]
            elif "매출액" in h and "구체적용도" in h:
                cols = [0]
        elif h[:2] == ["매출유형", "제품군"] or h[0] == "대상품목별":
            cols = [1 if h[0] == "매출유형" else 0]
        elif topic == "제품" and h[:2] == ["매출유형", "구분"]:
            sub = list(map(key, rows[1]))
            if "매출액" in sub or {"수량", "금액", "비중"} <= set(sub):
                cols = [0, 1]
        elif h == ["사업부문", "", "금액", "비율"]:
            cols = [0, 1]
        elif industry.startswith(("41", "42")) and h[:2] == ["구분", "공사종류"]:
            cols = [1]
        if not cols:
            continue
        for j, row in enumerate(rows[1:], 1):
            if len(row) != len(h):
                continue
            for k in cols:
                value = key(row[k])
                if not value or re.search("조정|제거|합계|소계|비중|비율|공사계|총계", value):
                    continue
                if value in {"금액", "수량", "구분", "매출유형", "매출", "토지", "건물"}:
                    continue
                if h[k] == "공사종류" and (len(row) < 3 or not amount(key(row[2]))):
                    continue
                yield i, j, k, rows[0][k] or rows[0][0]


UNIT = re.compile(r"단위[:：](천원|백만원|억원|원)(?:[,/]?%)?[)\]]?$")
TOTAL = {"합계", "총계", "매출합계", "매출액합계", "계", "매출총계"}
LABELS = {"사업부문", "부문", "구분", "품목", "제품명", "상품명", "품목(제품별)", "제품군", "매출유형", "대상품목별",
          "사업부", "품목명", "주요제품", "사업구분", "제품및서비스", "제품", "주요품목"}


def current(text, year, term):
    text = re.sub(r"(?<=년)(?:연간|당기)|(?<=기)당기$", "", text)
    text = re.sub(r"^(제\d+기)(20\d\d년)$", r"\1(\2)", text)
    years = set(re.findall(r"20\d{2}", text))
    terms = set(re.findall(r"제(\d+)기", text))
    if (years and years != {year}) or (terms and terms != {term}):
        return False
    if not years and not terms:
        return False
    if re.search(r"분기|반기|예상|누적|전망|말|계획", text):
        return False
    return bool(re.fullmatch(
        r"(?:제\d+기|20\d\d년(?:도)?)(?:\((?:당기|제\d+기|20\d\d년|20\d\d\.01\.01~20\d\d\.12\.31)\))?",
        text,
    ))


SCALE = {"원": 1, "천원": 1000, "백만원": 1000000, "억원": 100000000}


def matching_statements(year, total, unit, statements):
    # Half a displayed unit, expressed in won. Do not infer accounting scope
    # from matching totals alone.
    return [r[4] for r in statements if r[0] == year and
            2 * abs(total * SCALE[unit] - r[6] * SCALE[r[7]]) < SCALE[unit]]


def sales_table(rows, before, year, term, statements=()):
    unit = UNIT.search(before)
    if not unit or len(rows) < 3 or re.search("분기|반기|수주잔고|예상|전망", before[-50:]):
        return []
    h, sub = [list(map(key, r)) for r in rows[:2]]
    if len(sub) != len(h) or not set(h) & LABELS:
        return []
    if re.search("고객|거래처|매출처|수주|지역|국가|계약일|발주|판매경로|공사명|임차인|분기|반기", "".join(h)):
        return []
    cols = [j for j, x in enumerate(h) if current(x, year, term)]
    implicit = False
    if len(cols) == 1:
        col = cols[0]
        start = 2
        if h[col + 1:col + 2] != [""] or not re.fullmatch(r"(?:매출액?|금액)(?:\(\*\d+\))?", sub[col]):
            return []
    elif not cols:
        cols = [j for j, x in enumerate(h) if re.fullmatch(
            rf"(?:(?:{year}년|당기)?매출액|매출액\({year}년도?\))", x)]
        if len(cols) != 1 or any(re.search("제[0-9]+기|20[0-9]{2}", x) for j, x in enumerate(h) if j != cols[0]):
            return []
        col = cols[0]
        start, sub = 1, h
        implicit = h[col] == "매출액"
        if implicit and (any(y != year for y in re.findall("20[0-9]{2}", before[-40:]))
                         or any(t != term for t in re.findall(r"제(\d+)기", before[-40:]))
                         or "전기" in before[-40:]):
            return []
    else:
        return []
    if not col or col + 1 >= len(h) or not re.fullmatch(r"\(?(?:매출)?(?:비율|비중|%)(?:\(%\)|%)?\)?", sub[col+1]):
        return []
    positions = [j for j in range(col) if h[j] in LABELS and h[j] != "구분"]
    # A generic 구분 can identify a subsidiary instead of a product.
    if "제품설명" in h:
        positions.insert(0, h.index("제품설명"))
    if "구분" in h[:col]:
        positions.insert(0 if "제품설명" in h else len(positions), h.index("구분"))
    if not positions:
        return []
    items = []
    for no, r in enumerate(rows[start:], start+1):
        if len(r) != len(h):
            return []
        names = [key(x) for x in r[:col] if key(x)]
        v = amount(key(r[col]))
        if v is None or v < 0:
            return []
        if any(x in TOTAL for x in names):
            if any(len(tail) > 1 and key(tail[0]) != "업종코드" for tail in rows[no:]):
                return []
            if (len(items) < 2 or not v or sum(x[1] for x in items) != v
                    or not re.fullmatch(r"100(?:\.0+)?%?", key(r[col+1]))):
                return []
            matches = matching_statements(year, v, unit[1], statements)
            if implicit and not matches:
                return []
            label_col = next((j for j in reversed(positions)
                              if len({key(x[0][j]) for x in items}) == len(items)
                              and all(key(x[0][j]) for x in items)), None)
            if label_col is None:
                return []
            out = []
            for row, value, ratio, idx in items:
                label = row[label_col]
                if ("㈜" in label or "주식회사" in label or len(label) > 90 or not re.search("[가-힣a-zA-Z]", label)
                        or key(label) in {"내수", "수출", "국내", "해외", "제품", "상품", "용역"}):
                    return []
                decimals = len(ratio.partition(".")[2])
                if abs(Decimal(value)*100/v - Decimal(ratio)) > Decimal("0.5") * Decimal(10)**-decimals:
                    return []
                clue = f"{h[col]} · {idx}행 {sub[col]} · 합계 {no}행"
                if matches:
                    clue += " · III장 총액 일치 " + ", ".join(matches)
                scope = "II장 매출표" if not implicit else "II장 기간 추정"
                entry = evidence(scope, label, value, unit[1], clue, v)
                entry[6] = "기간·범위 확인" if implicit else "연결·별도 확인"
                out.append(entry)
            return out
        if any(re.search("조정|제거|소계|에누리|내부거래|중단영업", x) for x in names):
            return []
        ratio = key(r[col+1]).removesuffix("%")
        if not re.fullmatch(r"[0-9]{1,3}(?:\.[0-9]{1,6})?", ratio):
            return []
        items.append((r, v, ratio, no))
    return []

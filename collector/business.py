"""Read-only business evidence for annual report review. Never an approval input."""

import re
from html import unescape

from segment_tables import SALES, PROFIT, amount, evidence, span, additional, hold_reason

COLUMNS = [
    "결산연도", "출처", "위치", "범위", "항목", "값", "단위", "분모", "비중(%)", "검토", "원문 단서"
]
BLOCK = re.compile(r"<(TITLE|TABLE|P)(?=[\s>])[^>]*>(.*?)</\1>", re.S | re.I)
ROW = re.compile(r"<TR\b[^>]*>(.*?)</TR>", re.S | re.I)
CELL = re.compile(r"<T[HED]\b[^>]*>(.*?)</T[HED]>", re.S | re.I)
PERIOD = re.compile(r"사업연도(20\d\d)(?:년0?1월0?1일부터\1년12월31일|\.01\.01부터\1\.12\.31)까지")
UNIT = re.compile(r"당기\(단위[:：](백만원|천원|억원|원)\)$")


def plain(s):
    return "".join(unescape(re.sub("<[^>]*>", "", s)).split())


def segments(rows, unit, financial, spans):
    for i, row in enumerate(rows):
        if not i or not row or row[0] not in SALES or len(row) < 4:
            continue
        headers = "".join("".join(r) for r in rows[:i])
        if ("부문" not in headers or re.search("지역|분기|반기", headers)
                or not re.search("합계|총계", headers)):
            return
        labels = [x for x in rows[i - 1] if x]
        values = [amount(x) for x in row[1:]]
        if None in values:
            return
        if (i >= 2 and i - 2 < len(spans) and rows[i - 2][-2:] == ["보고부문", "기타부문"]
                and spans[i - 2][-2:] == [(len(labels), 1), (1, 2)]):
            labels.append("기타부문")
        scope = "연결 부문표"
        profit = None
        if labels and re.search("합계|총계", labels[-1]):
            labels.pop()
        if len(labels) > 2 and labels[-1] in {"연결조정", "내부거래조정"}:
            # Single adjustment column. Reconcile against the consolidated total
            # but use the subtotal before adjustments for segment weights.
            labels.pop()
            if len(values) != len(labels) + 2 or sum(values[:-1]) != values[-1]:
                return
            values = values[:-2] + [sum(values[:-2])]
            scope = "연결 조정 전"
            if i + 1 < len(rows) and rows[i + 1] and rows[i + 1][0] in PROFIT:
                p = [amount(x) for x in rows[i + 1][1:]]
                if len(p) == len(labels) + 2 and None not in p and sum(p[:-1]) == p[-1]:
                    profit = p[:-2]
        elif re.search("조정|제거", headers):
            return
        if (len(labels) != len(values) - 1 or len(set(labels)) != len(labels)
                or any(re.search("합계|소계|총계|조정|제거", x) for x in labels)
                or min(values) < 0 or not values[-1] or sum(values[:-1]) != values[-1]):
            return
        for j, label in enumerate(labels):
            yield evidence(scope, label, values[j], unit, row[0] + " · " + label,
                           None if financial else values[-1], "금융업 별도 검토")
            if profit is not None:
                yield evidence(scope, label + " 영업이익", profit[j], unit, rows[i + 1][0],
                               review="적자 검토" if profit[j] < 0 else "손익 검토")
        return


def vertical(rows, unit):
    # Segment revenues before eliminations (never divide by consolidated revenue).
    heads = [x for x in rows[0] if x]
    if len(heads) < 2 or heads[0] not in SALES or heads[1] not in PROFIT:
        return
    parts = []
    for row in rows[1:]:
        if len(row) < len(heads) + 1:
            return
        name = row[-len(heads) - 1]
        sales, profit = map(amount, row[-len(heads):][:2])
        if not name or None in (sales, profit) or sales < 0:
            return
        if name in ("부문합계", "소계"):
            if (sales and len(parts) >= 2 and sum(r[1] for r in parts) == sales
                    and sum(r[2] for r in parts) == profit):
                for label, v, p in parts:
                    yield evidence("연결 조정 전", label, v, unit, heads[0] + " · " + label, sales)
                    yield evidence("연결 조정 전", label + " 영업이익", p, unit, heads[1],
                                   review="적자 검토" if p < 0 else "손익 검토")
            return
        if re.search("조정|제거|합계|총계", name) or any(name == r[0] for r in parts):
            return
        parts.append((name, sales, profit))


def finance(rows, unit, caption):
    labels = {
        "순수수료손익": {"수탁수수료수익", "수탁수수료", "총수수료수익", "총수수료비용", "순수수료손익"},
        "순이자손익": {"이자수익(비용)", "순이자이익", "순이자손익"},
    }
    for key, names in labels.items():
        if key in caption and "공시금액" in rows[0]:
            for row in rows[1:]:
                if len(row) >= 2 and row[-2] in names and amount(row[-1]) is not None:
                    label = "순이자손익" if key == "순이자손익" else row[-2]
                    yield evidence("연결", label, amount(row[-1]), unit, row[-2] + row[-1],
                                   review="총액·세부·순액 중복 주의")
    if "자산과부채합계" in rows[0]:
        for row in rows:
            if len(row) == 4 and row[0] == "당기손익-공정가치측정금융상품관련손익":
                a, b, total = map(amount, row[1:])
                if None not in (a, b, total) and a + b == total:
                    yield evidence("연결", row[0], total, unit, row[-1], review="운용손익 일부")


def telecom(paragraph, year):
    if year + "년" not in paragraph or re.search(r"분기|반기|전망|목표", paragraph):
        return
    if set(re.findall("20[0-9]{2}년", paragraph)) != {year + "년"}:
        return
    for match in re.finditer(
        r"(무선사업|유선사업|초고속인터넷사업|미디어사업|기업서비스)(?:매출)?[은는]"
        r"[^。!?]{0,100}?(?<![\d,])([\d,]+)조([\d,]+)억원을기록", paragraph
    ):
        label, high, low = match.groups()
        a, b = amount(high), amount(low)
        if (None not in (a, b) and b < 10000
                and not re.search(r"(?:이익|비용|20\d\d년|\.(?!\d))", match[0])):
            yield evidence("경영진단 서술", label, a * 10000 + b, "억원", match[0],
                           review="연결·별도 확인 후 사용")


def airline(rows, year, company, context, parent):
    header = "".join("".join(r) for r in rows[:3])
    if "분기" in header or "반기" in header or re.findall(r"20\d\d년", header) != [
        f"{int(year) - offset}년" for offset in range(3)
    ]:
        return
    if "(단위:억원)" in header and "매출액비율" in header:
        active = False
        for row in rows:
            if len(row) < 7:
                continue
            if len(row) > 7:
                active = row[0] == company
            if not active:
                continue
            label, raw, ratio = row[-7:-4]
            if label == "합계":
                break
            if re.fullmatch(r"(여객|화물)(노선)?(\((국내|국제)\))?", label) and amount(raw) is not None:
                yield evidence(company + " 개별", label, amount(raw), "억원", label + raw + ratio,
                               review="개별 매출 · 연결 합산 금지")
    if parent and "수송금액" in header and "여객-백만인km,화물-백만톤km" in context:
        for row in rows[2:]:
            if len(row) >= 7 and re.fullmatch(r"\d+\.(여객|화물)", row[-7]):
                label, raw = row[-7:-5]
                if amount(raw) is not None:
                    unit = "백만인km" if "여객" in label else "백만톤km"
                    yield evidence(company + " 개별", label.split(".")[-1] + " 수송", amount(raw), unit,
                                   context[-70:], review="수송량 · 매출과 구분")


def note_values(rows, raw_rows, unit, context, content, industry):
    """Return baseline evidence plus a provisional breakdown to resolve across tables."""
    baseline = list(finance(rows, unit, context)) if industry.startswith("66") else []
    if "부문" not in content[:160] or "지역" in content[:120]:
        return baseline, []
    financial = industry.startswith(("64", "65", "66", "681"))
    spans = [
        [span(attrs) for attrs in re.findall(r"<T[HED]\b([^>]*)>", r, re.I)]
        for r in raw_rows[:10]
    ]
    found = list(segments(rows, unit, financial, spans))
    if not found and not financial and "보고부문" in content:
        found.extend(vertical(rows, unit))
    if found:
        return baseline + found, []
    if len(rows) < 2 or not any(x in SALES for row in rows for x in row):
        return baseline, []
    baseline.append(evidence("연결 주석", "부문표 확인", "", unit,
                             context[-55:] + " · " + content[:115], review=hold_reason(rows)))
    return baseline, [] if financial else additional(rows, spans, unit)


def statement_amount(rows, title, context, year, number):
    """Only the first, current annual column. Keep separate and consolidated apart."""
    caption = re.search(r"손익계산서제(\d+)기" + year + r"\.01\.01부터" + year + r"\.12\.31까지", context)
    unit = re.search(r"\(단위[:：](백만원|천원|억원|원)\)$", context)
    if not caption or not unit or len(rows) < 2 or len(rows[0]) < 2:
        return
    head, row = rows[:2]
    if head[0] or head[1] != f"제{caption[1]}기" or len(row) != len(head):
        return
    if not re.fullmatch(r"(?:매출|매출액|수익\(매출액\)|영업수익|고객과의계약에서생기는수익)(?:\(주[0-9,]+\))?", row[0]):
        return
    value = amount(row[1])
    if value is not None:
        return [year, "연결" if "연결" in title else "별도·개별", head[1], title,
                f"표 {number}", row[0], value, unit[1]]


def cover_period(xml):
    # Some amendments contain large correction tables before the report cover.
    cover = plain(xml[:500000])
    period = PERIOD.search(cover)
    if not period and len(xml) > 500000:
        cover = plain(xml[:1000000])
        period = PERIOD.search(cover)
    if period:
        terms = re.findall(r"제(\d+)기", cover[:period.start()])
        return period[1], terms[-1] if terms else None


def extract_business(xml, industry, name, statements=None):
    """Use the report cover for the period, not the filing date of amendments."""
    period = cover_period(xml)
    if not period:
        return []
    year = period[0]
    chapter = title = context = ""
    parent = False
    table = paragraph = 0
    result = []
    options = []
    for block in BLOCK.finditer(xml):
        kind, body = block[1].upper(), block[2]
        if kind == "TITLE":
            title = plain(body)
            top = re.match(r"^([IVXⅠ-Ⅹ]+)[.．]", title)
            if top:
                chapter = top[1].replace("Ⅱ", "II").replace("Ⅲ", "III").replace("Ⅳ", "IV")
            parent = False
            context = ""
            continue
        table += kind == "TABLE"
        paragraph += kind == "P"
        notes = chapter == "III" and ("연결재무제표주석" in title or title.endswith("(연결)"))
        air = chapter == "II" and industry.startswith("51")
        mobile = chapter == "IV" and industry.startswith("61")
        statement = (statements is not None and chapter == "III"
                     and re.fullmatch(r"[24]-\d+\.(?:연결)?(?:포괄)?손익계산서", title))
        if not (notes or air or mobile or statement) or re.search("분기|반기", title):
            continue
        location = f"표 {table}" if kind == "TABLE" else f"문단 {paragraph}"
        prefix = [year, chapter + " " + title, location]
        content = plain(body)
        found = []
        if air and kind == "P":
            if "종속회사" in content or "㈜" in content or "(주)" in content:
                parent = "종속회사" not in content and any(
                    marker in content for marker in ("㈜" + plain(name), plain(name) + "㈜",
                                                      "(주)" + plain(name), plain(name) + "(주)")
                )
        if mobile and kind == "P":
            found.extend(telecom(content, year))
        if kind == "TABLE":
            if statement and "단위" in context:
                raw = ROW.findall(body)
                fact = statement_amount([[plain(c) for c in CELL.findall(r)] for r in raw[:2]],
                                        title, context, year, table)
                if fact:
                    statements.append(fact)
            unit = UNIT.search(context)
            if air or (notes and unit and not re.search("분기|반기", context + content[:100])):
                raw_rows = ROW.findall(body)
                rows = [[plain(c) for c in CELL.findall(r)] for r in raw_rows]
                if rows and air:
                    found.extend(airline(rows, year, plain(name), context, parent))
                elif rows and unit:
                    found, extra = note_values(rows, raw_rows, unit[1], context, content, industry)
                    if extra:
                        options.append([prefix + row for row in extra])
        result.extend(prefix + row for row in found)
        context = (context + content)[-300 if statement else -115:]
    # Prefer a single direct breakdown to pre-elimination figures. Never
    # stack several axes or replace a previously reconciled v4.3 series.
    if not any(r[7] for r in result):
        direct = [g for g in options if g[0][3] != "연결 조정 전"]
        choices = direct or options
        if len(choices) == 1:
            selected = choices[0]
            result = [r for r in result if r[2] != selected[0][2] or r[4] != "부문표 확인"]
            result.extend(selected)
    return result

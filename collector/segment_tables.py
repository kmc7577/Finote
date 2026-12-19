"""Strict support for additional annual segment tables. No issuer-specific overrides."""

import re

SALES = {"순매출액", "총매출액", "고객과의계약에서생기는수익", "매출액", "수익(매출액)", "외부고객으로부터의수익", "영업수익", "외부매출액"}
PROFIT = {"영업이익", "영업이익(손실)", "영업손익"}


def span(attrs):
    def size(key):
        m = re.search(key + r'="([0-9]{1,3})"', attrs, re.I)
        return int(m[1]) if m else 1
    return size("colspan"), size("rowspan")


def amount(s):
    if re.fullmatch(r"\([0-9,]+\)", s):
        s = "-" + s[1:-1]
    if re.fullmatch(r"-?(?:\d{1,3}(?:,\d{3})+|\d{1,20})", s) and len(s) <= 27:
        return int(s.replace(",", ""))


def evidence(scope, label, value, unit, clue, total=None, review="별도 검토"):
    share = ""
    if total and 0 <= value <= total:
        share = round(100 * value / total, 2)
        if re.fullmatch(r"기타(부문)?|공통(부문및기타)?", label):
            review = "세부 구성 검토"
        elif value * 10 >= total * 3:
            review = "최우선"
        else:
            review = "주요" if value * 10 >= total else "손익·성장성 검토"
    return [scope, label, value, unit, total or "", share, review, clue[:180]]


def valid_names(names):
    return (names and len(names) == len(set(names)) and
            all(0 < len(n) <= 60 and not re.search(
                "합계|총계|소계|부문계$|조정|제거|중단영업|분기|반기|매출에누리", n
            ) and amount(n) is None for n in names))


def series(scope, names, values, total, unit, source, profits=None):
    if (not valid_names(names) or len(names) != len(values) or None in values
            or min(values) < 0 or not total or sum(values) != total):
        return []
    result = []
    for j, (label, value) in enumerate(zip(names, values)):
        result.append(evidence(scope, label, value, unit, source + " · " + label, total))
        if profits is not None:
            p = profits[j]
            result.append(evidence(scope, label + " 영업이익", p, unit, "영업손익 · " + label,
                                   review="적자 검토" if p < 0 else "손익 검토"))
    return result


def by_row(rows, unit):
    # One metric per row. Optional ratio and service description follow the amount.
    head = [c for c in rows[0] if c]
    if not head or head[0] not in {"영업수익", "매출액"} or len(rows) < 4:
        return []
    width = len(head) + 1
    if (len(head) > 1 and head[1] != "비율") or not rows[1] or rows[1][0] not in {"영업부문", "부문"}:
        return []
    body = [rows[1][1:], *rows[2:]]
    if any(len(r) != width for r in body) or body[-1][0] not in {"영업부문합계", "부문합계"}:
        return []
    vals = [amount(r[1]) for r in body]
    return series("연결 부문표", [r[0] for r in body[:-1]], vals[:-1], vals[-1], unit, head[0])


def products(rows, unit):
    # Domestic + export must agree for every product and for the discount bridge.
    if rows[0][-3:] != ["내수", "수출", "매출액"] or len(rows) < 4:
        return []
    if any(len(r) < 4 for r in rows[1:]) or rows[-1][-4] != "제품과용역합계":
        return []
    vals = [[amount(x) for x in r[-3:]] for r in rows[1:]]
    if any(None in v or v[0] + v[1] != v[2] for v in vals):
        return []
    if any(sum(col[:-1]) != col[-1] for col in zip(*vals)):
        return []
    names = [r[-4] for r in rows[1:-1]]
    sales = [v[2] for v in vals[:-1]]
    if names[-1] in {"매출에누리", "매출에누리등"} and sales[-1] <= 0:
        return series("매출에누리 차감 전", names[:-1], sales[:-1], sum(sales[:-1]), unit,
                      f"내수+수출 · 에누리 {sales[-1]:,} 반영 후 {vals[-1][2]:,}")
    return series("연결 품목표", names, sales, vals[-1][2], unit, "내수+수출")


def header_names(rows, spans, i):
    # The final header can omit a trailing 'other' cell carried over by ROWSPAN.
    names = [x for x in rows[i] if x]
    if i == 0 or i >= len(spans):
        return names
    above = [(s, wh) for s, wh in zip(rows[i - 1], spans[i - 1]) if s]
    if not above or len(above) % 2:
        return names
    groups = []
    for (_, (width, height)), (other, wh) in zip(above[::2], above[1::2]):
        if other not in {"기타", "기타부문"}:
            return [] if groups else names
        if wh != (1, 2) or height != 1 or not 1 <= width <= len(names):
            return []
        groups.extend(names[:width])
        groups.append(other)
        names = names[width:]
    return [] if names else groups


def reconcile_axis(n, row, has_total):
    # Revenue and elimination columns use the same ordered segment names.
    if len(row) != 2 * n + 3 + int(has_total):
        return []
    values = [amount(x) for x in row[1:]]
    gross, subtotal = values[:n], values[n]
    adjustments, delta = values[n + 1:2 * n + 1], values[2 * n + 1]
    if None in gross or sum(gross) != subtotal or delta is None:
        return []
    if has_total and subtotal + delta != values[-1]:
        return []
    if all(x == "" for x in row[n + 2:2 * n + 2]):
        if not has_total:
            return []
    elif None in adjustments or sum(adjustments) != delta:
        return []
    return gross, subtotal, delta


def repeated_axis(names, row, unit, has_total, profit):
    n = len(names) // 2
    if not n or names[:n] != names[n:]:
        return []
    sales = reconcile_axis(n, row, has_total)
    if not sales:
        return []
    gross, subtotal, delta = sales
    clue = f"{row[0]} · 조정 {delta:,} · 조정 후 {subtotal + delta:,}"
    checked = None
    if profit:
        p = reconcile_axis(n, profit, has_total)
        if p:
            checked = p[0]
        else:
            clue += " · 영업이익 대조 보류"
    return series("연결 조정 전", names[:n], gross, subtotal, unit, clue, checked)


def horizontal(rows, spans, unit):
    # Stop at the first body row, even if descriptions precede numeric facts.
    start = next((i for i, r in enumerate(rows) if r and r[0]), 0)
    if not start or start > len(spans):
        return []
    head = [x for r in rows[:start] for x in r if x]
    names = header_names(rows, spans, start - 1)
    if not names or not any("부문" in x for x in head) or any(
        re.search("분기|반기|지역|중단영업|이전시기", x) for x in head
    ):
        return []
    facts = [r for r in rows[start:] if r and r[0] in SALES and len(r) > 2
             and any(amount(x) is not None for x in r[1:])]
    if not facts:
        return []
    row = facts[0]
    values = [amount(x) for x in row[1:]]
    profits = [r for r in rows if r and r[0] in PROFIT and len(r) == len(row)]
    profit = profits[0] if len(profits) == 1 else []
    if head.count("부문합계") == 2 and any("조정" in x for x in head):
        return repeated_axis(names, row, unit, "기업전체총계합계" in head, profit)
    if names[-2:] == ["부문계", "연결조정사항"] and "부문합계" in head:
        net = [r for r in facts if r[0] == "순매출액"]
        if len(net) != 1:
            return []
        values = [amount(x) for x in net[0][1:]]
        if len(values) != len(names) + 1 or values[-2] != 0 or values[-3] != values[-1]:
            return []
        p = [amount(x) for x in profit[1:]]
        checked = None
        if len(p) == len(values) and None not in p and p[-2] == 0 and sum(p[:-3]) == p[-3] == p[-1]:
            checked = p[:-3]
        return series("연결 순매출", names[:-2], values[:-3], values[-1], unit, "순매출액", checked)
    if "기업전체총계합계" in head and "중요한조정사항" in head:
        if row[0] == "외부매출액" and len(values) == len(names) + 2 and values[-2] == 0:
            return series("연결 외부매출", names, values[:-2], values[-1], unit, row[0])
        return []
    if any("조정" in x or "제거" in x for x in head):
        return []
    if "기업전체총계합계" in head and "영업부문" in head:
        # Validate gross minus intersegment against each net amount, including total.
        gross = [r for r in rows if r and r[0] == "총부문수익"]
        inter = [r for r in rows if r and r[0] == "부문간수익"]
        if (len(gross) != 1 or len(inter) != 1 or len(gross[0]) != len(row)
                or len(inter[0]) != len(row) or row[0] != "영업수익"):
            return []
        for a, b, net in zip(gross[0][1:], inter[0][1:], values):
            if amount(a) is None or amount(b) is None or amount(a) - amount(b) != net:
                return []
    elif "부문합계" not in head or not {"기타", "기타부문"}.intersection(names):
        return []
    p = [amount(x) for x in profit[1:]]
    checked = p[:-1] if p and None not in p and sum(p[:-1]) == p[-1] else None
    return series("연결 부문표", names, values[:-1], values[-1], unit, row[0], checked)


def additional(rows, spans, unit):
    if any(re.search("지역|분기|반기|이전시기|중단영업", x) for x in rows[0]):
        return []
    return by_row(rows, unit) or products(rows, unit) or horizontal(rows, spans, unit)


def hold_reason(rows):
    """Only show a difference for explicitly additive layouts."""
    head = [x for r in rows[:10] if r and not r[0] for x in r if x]
    if "중단영업" in head:
        return "중단영업 구분 확인"
    simple = (len(rows[0]) >= 4 and rows[0][-1] == "부문합계"
              and not rows[0][0] and all(rows[0][1:]))
    single_adjustment = ("부문간제거한금액" in head and "기업전체총계합계" in head
                         and head.count("부문합계") == 1 and "기타부문" in head)
    for row in rows:
        if not row or row[0] not in SALES or len(row) < 4:
            continue
        if ((simple and len(row) == len(rows[0]))
                or (single_adjustment and "이전시기" not in "".join(head))):
            values = [amount(x) for x in row[1:]]
            if None not in values:
                delta = sum(values[:-1]) - values[-1]
                if delta:
                    return f"합산값−공시합계 {delta:+,}"
    return "표 구조·조정 확인"

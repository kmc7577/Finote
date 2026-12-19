"""사업의 내용 표·문장에서 매출 구성, 제품 후보, 원문 근거를 뽑는다.

모든 결과에 근거 위치(표 ID, 행 번호, 열 머리)와 상태를 붙인다.
- '공시 확인': 원문 셀·문장을 그대로 옮긴 값
- '공시 기반 계산': 원문 숫자로 계산한 값(비중 재계산, 합계 대조, 억 원 환산)
- '규칙 기반 추론': 표 종류·후보 판정처럼 이 프로그램의 규칙이 정한 값
"""
from __future__ import annotations

import re

from dartdoc import UNIT_WORDS, parse_number

EXTRACTOR_VERSION = "business-1.5.0"

S = lambda x: re.sub(r"\s+", "", x or "")  # noqa: E731  비교용 공백 제거

TOTAL_RE = re.compile(r"^(?:(?:연결|별도)?(?:기준)?(?:합계|총계|계)|매출합계|매출계|총합계|수익합계|영업수익합계|수익총계|합|Total|TOTAL|총매출|매출총계|전체)$")
PNL_RE = re.compile(r"(이익|비용|손실|충당금|법인세|상각비|급여|전입|환입|순손익)")
SUBTOTAL_RE = re.compile(r"^(소계|소계\(.*\)|Subtotal|단순합계|단순합산)$")
ADJUST_RE = re.compile(r"(내부거래|연결조정|연결제거|조정|제거|상계)")
RATIO_HEAD = re.compile(r"(비중|비율|구성비|점유율|^%$|\(%\))")
BALANCE_ITEM = re.compile(r"(자산|부채|자본)$|금융자산|현금성|예치금|대여금|대출채권|콜론")
MARKET_HEAD = re.compile(r"시장\s*(의\s*)?(규모|현황)|업권별|업계\s*현황|경쟁\s*(상황|현황)|동종\s*업계")
NONMONEY_HEAD = re.compile(r"(수량|단가|가격|대수|생산|가동|능력|인원|명|건수|면적|㎡|평|수탁고|수탁액|잔고|잔액)")  # 잔고·수탁고는 매출이 아니다
METRIC_RE = {
    "sales": re.compile(r"^(매출액|순매출액|외부매출액|외부고객매출|영업수익|매출|수익)$"),
    "gross_sales": re.compile(r"^(총매출액|총매출)$"),
    "internal": re.compile(r"^(내부매출액|내부매출|부문간매출|부문간내부매출)$"),
    "op": re.compile(r"^(영업이익|영업손익|영업이익\(손실\)|부문이익|부문손익)$"),
    "assets": re.compile(r"^(총자산|자산총액|자산총계|자산|부문자산)$"),
}
REGION_WORDS = re.compile(r"^(국내|내수|수출|해외|미주|북미|남미|미국|중국|일본|유럽|아시아|아시아ㆍ아프리카|아시아·아프리카|중동|아프리카|"
                          r"기타국가|기타지역|본사소재지국가|중남미|북중미|중남미|동남아|서남아|유라시아|오세아니아|인도|베트남|대한민국|한국|기타해외)$")
ENTITY_RE = re.compile(r"(㈜|\(주\)|주식회사|유한회사|\bCo\b\.?|Ltd|Inc\.?|Corp\.?|LLC|GmbH|S\.A\.|공사$|[a-z]Co$)")
FIN_INCOME_RE = re.compile(r"^(이자수익|수수료수익|기타영업수익|신탁업무운용수익|보험료수익|보험수익|임대수익|배당수익|리스료수익|할부금융수익|카드수익|유가증권관련수익|외환거래이익)")
DASH = {"", "-", "–", "−", "―"}

# 표 종류 판정. 순서가 우선순위다. (캡션·머리·첫 열에서 찾는다)
KIND_RULES = [
    ("price", r"가격\s*변동|판매\s*가격|가격\s*추이|평균\s*판매\s*가격|단가"),
    ("capacity", r"생산\s*능력|생산\s*실적|가동\s*률|가동\s*율|생산\s*량"),
    ("materials", r"원재료|매입\s*액|매입처|매입\s*유형"),
    ("orders", r"수주\s*(상황|잔고|현황|총액)"),
    ("capex", r"시설\s*투자|투자\s*현황|설비의\s*신설|CapEx|유형자산|물적\s*재산"),
    ("market_share", r"점유율"),
    ("rnd", r"연구\s*개발"),
    ("channel", r"판매\s*경로|판매\s*방법|판매\s*조건|대금\s*회수"),
    ("funding", r"평\s*균\s*잔\s*액|자금\s*조달|예수금|대출금|여신|수신"),
    ("ratios", r"수익성\s*지표|ROA|ROE|NIM|BIS|자기자본비율|연체율"),
    ("fin_income", r"영업\s*수지|이자\s*부문|수수료\s*부문"),
    ("customer", r"거래처별|고객별|매출처별|주요\s*매출처|주요\s*고객"),
    ("region", r"지역별|국가별|내수\s*[ㆍ·및/]\s*수출|수출\s*[ㆍ·및/]\s*내수"),
    ("sales_type", r"매출\s*유형별"),
    ("segment_matrix", r"부문별\s*정보|보고부문별"),
    ("product", r"제품별|품목별|주요\s*제품|품\s*목|상품별"),
    ("segment", r"부문별|사업부문|서비스별|사업별|영업\s*종류|부문"),
]
REVENUE_HINT = re.compile(r"매출|영업\s*수익|영업\s*현황|영업\s*실적|수익|실적|영업\s*종류|주요\s*제품")
REVENUE_KINDS = {"product", "segment", "segment_matrix", "region", "customer", "sales_type", "fin_income"}


def label_cols(rows: list[list[str]], start: int) -> int:
    """왼쪽부터 숫자가 아닌 열의 수. 데이터 행 다수가 문자면 라벨 열로 본다."""
    data = rows[start:]
    if not data:
        return 0
    width = len(rows[0])
    k = 0
    for c in range(width):
        nums = sum(1 for r in data if parse_number(r[c]) is not None)
        texts = sum(1 for r in data if r[c] not in DASH and parse_number(r[c]) is None)
        if nums > 0 and nums >= texts:
            break
        k += 1
    return k


def header_rows(rows: list[list[str]]) -> int:
    """첫 숫자 행 앞까지를 머리 행으로 본다(최대 4행)."""
    for i, r in enumerate(rows[:6]):
        if sum(1 for c in r[1:] if parse_number(c) is not None and not re.fullmatch(r"(19|20)\d{2}", c.strip())) >= 1:
            return min(i, 4)
    return min(1, len(rows))


def near_caption(t: dict) -> str:
    """표 바로 위 문장만 쓴다. '…을 참고하시기 바랍니다' 같은 다른 항목 안내는 뺀다."""
    parts = [p for p in (t.get("caption") or "").split(" / ") if p and not re.search(r"참고|참조", p)]
    return parts[-1] if parts else ""


def table_kind(t: dict, labels_text: str, head_text: str) -> str:
    hay = " ".join([t.get("heading", ""), near_caption(t), head_text])
    product_heading = PRODUCT_CAPTION.search(t.get("heading", "") + " " + head_text)
    for kind, pat in KIND_RULES:
        if re.search(pat, hay):
            if kind == "funding" and product_heading:
                continue  # '주요 상품 및 서비스' 표의 설명문에 '여수신'이 있어도 자금 표가 아니다
            if kind == "segment" and re.search(r"지역", hay):
                return "region"
            return kind
    first = [S(x) for x in labels_text.split("\n") if x]
    if first and sum(bool(REGION_WORDS.match(x)) for x in first) >= max(2, len(first) // 2):
        return "region"
    if first and sum(bool(ENTITY_RE.search(x)) for x in first) >= max(2, len(first) // 2):
        return "customer"
    if any(FIN_INCOME_RE.match(x) for x in first):
        return "fin_income"
    return "other"


def scope_of(t: dict) -> str:
    hay = " ".join([t.get("heading", ""), t.get("caption", ""), " ".join(t.get("notes", []))] + [" ".join(r) for r in t["rows"][:2]])
    if re.search(r"별도\s*(기준|재무)", hay):
        return "별도"
    if re.search(r"연결\s*(기준|재무)|\b연결\b", hay) or "연결" in hay:
        return "연결"
    return "미표기"


def period_match(head: str, term: int | None, year: int | None) -> int:
    """머리글이 당기(이번 사업연도)를 가리키는 정도. 클수록 당기다."""
    h = S(head)
    score = 0
    if term and re.search(rf"제{term}기|{term}기", h):
        score += 3
    if year and str(year) in h:
        score += 2
    if re.search(r"당기|당\)기|\(당\)", h):
        score += 2
    if re.search(r"전기|전\)기|\(전\)|전전기", h):
        score -= 3
    if term and re.search(rf"제{term - 1}기|제{term - 2}기", h) and not re.search(rf"제{term}기", h):
        score -= 3
    return score


def pick_columns(heads: list[str], value_cols: list[int], term, year):
    """(당기 금액 열, 같은 기간 비중 열)을 고른다."""
    money = [c for c in value_cols if not RATIO_HEAD.search(heads[c]) and not NONMONEY_HEAD.search(heads[c])]
    if not money:
        return None, None
    best = max(money, key=lambda c: (period_match(heads[c], term, year), -c))
    ratio = None
    cands = [c for c in value_cols if RATIO_HEAD.search(heads[c])]
    if cands:
        near = [c for c in cands if c > best]
        ratio = min(near) if near else None
        if ratio is not None and any(m for m in money if best < m < ratio):
            ratio = None
    return best, ratio


def normalize_name(parts: list[str]) -> str:
    out = []
    for p in parts:
        p = re.sub(r"^\s*[-–ㆍ·•]\s*", "", p).strip()
        if not p or p in DASH or TOTAL_RE.match(S(p)) or SUBTOTAL_RE.match(S(p)):
            continue
        if out and S(out[-1]) == S(p):
            continue
        out.append(p)
    return " > ".join(out)


def is_total(x: str) -> bool:
    return bool(TOTAL_RE.match(S(x)) or SUBTOTAL_RE.match(S(x)))


def model_table(t: dict, term=None, year=None) -> dict:
    """표를 머리·라벨·값 열로 나눈 공통 모델."""
    rows = t["rows"]
    h = header_rows(rows)
    k = label_cols(rows, h) if rows else 0
    width = len(rows[0]) if rows else 0
    heads = [" ".join(dict.fromkeys(rows[i][c] for i in range(h) if rows[i][c])) for c in range(width)]
    value_cols = [c for c in range(k, width)]
    labels_text = "\n".join(r[0] for r in rows[h:]) if k else ""
    head_text = " ".join(heads)
    kind = table_kind(t, labels_text + "\n" + "\n".join(r[k - 1] for r in rows[h:] if k), head_text)
    return {"h": h, "k": k, "heads": heads, "value_cols": value_cols, "kind": kind}


# ---------------------------------------------------------------- 매출 구성


def _rows_with_values(rows, h, k, col):
    out = []
    for i in range(h, len(rows)):
        r = rows[i]
        n = parse_number(r[col]) if col is not None and col < len(r) else None
        out.append((i, r[:k], n["value"] if n else None, r[col] if col is not None else ""))
    return out


def _split_axes(items, k):
    """'내수/수출/합계'처럼 같은 값이 여러 묶음에서 반복되는 하위 축을 찾는다."""
    axes = []
    for c in range(1, k):
        vals = [S(it[1][c]) for it in items]
        has_total = any(TOTAL_RE.match(v) for v in vals)
        others = {v for v in vals if v and not TOTAL_RE.match(v) and not SUBTOTAL_RE.match(v)}
        if has_total and 1 <= len(others) <= 5:
            groups = {}
            for it in items:
                key = tuple(S(x) for x in it[1][:c])
                groups.setdefault(key, set()).add(S(it[1][c]))
            repeated = sum(1 for g in groups.values() if g & others and any(TOTAL_RE.match(v) for v in g))
            if repeated >= 2:
                axes.append(c)
    return axes


def dedupe_merged_amounts(leaves: list[dict], adjustments: list[dict], total: float, tol: float) -> float | None:
    """세로 병합(ROWSPAN)된 금액 칸이 하위 행마다 복사된 경우를 한 행으로 합친다.

    같은 상위 구분에서 연속한 행의 금액이 같고, 한 번씩만 세면 합계와 맞을 때만 합친다. 맞지 않으면 손대지 않는다.
    """
    groups, cur = [], []
    for r in leaves:
        if cur and r["amount"] == cur[-1]["amount"] and r["name"].split(" > ")[0] == cur[-1]["name"].split(" > ")[0]:
            cur.append(r)
        else:
            if cur:
                groups.append(cur)
            cur = [r]
    if cur:
        groups.append(cur)
    if all(len(g) == 1 for g in groups):
        return None
    s = sum(g[0]["amount"] for g in groups) + sum(a["amount"] for a in adjustments)
    if abs(s - total) > tol:
        return None
    for g in groups:
        if len(g) == 1:
            continue
        parts = [r["name"].split(" > ") for r in g]
        common = []
        for xs in zip(*parts):
            if len(set(xs)) > 1:
                break
            common.append(xs[0])
        keep = g[0]
        keep["sub_items"] = [" > ".join(p[len(common):]) for p in parts]
        keep["name"] = " > ".join(common) or keep["name"]
        keep["labels"] = common or keep.get("labels")
        for r in g[1:]:
            r["role"] = "merged_duplicate"
    return s


def breakdown_from_table(t: dict, m: dict, term, year) -> dict | None:
    rows, h, k = t["rows"], m["h"], m["k"]
    if k == 0 or len(rows) - h < 2:
        return None
    col, rcol = pick_columns(m["heads"], m["value_cols"], term, year)
    if col is None:
        return None
    items = [it for it in _rows_with_values(rows, h, k, col)]
    # 지표가 행으로 나뉜 표(차량부문 | 매출액 / 영업이익 / 총자산)
    metric_col = None
    for c in range(k):
        vals = {S(it[1][c]) for it in items}
        if sum(1 for v in vals if any(p.match(v) for p in METRIC_RE.values())) >= 2:
            metric_col = c
            break
    metrics_by_name: dict[str, dict] = {}
    if metric_col is not None:
        sel = []
        for it in items:
            mname = next((name for name, p in METRIC_RE.items() if p.match(S(it[1][metric_col]))), None)
            if mname is None:
                continue
            key = normalize_name([x for j, x in enumerate(it[1]) if j != metric_col])
            metrics_by_name.setdefault(key, {})[mname] = it[2]
            if mname == "sales":
                sel.append((it[0], [x for j, x in enumerate(it[1]) if j != metric_col], it[2], it[3]))
        items = sel
        k = k - 1
    axes = _split_axes(items, k) if metric_col is None else []
    if axes:
        items = [it for it in items if all(TOTAL_RE.match(S(it[1][c])) for c in axes)]
    if m["kind"] == "fin_income" and any(re.search(r"비용|손실", S(x)) for it in items for x in it[1]):
        # 수익과 비용이 섞인 영업수지 표: 가장 바깥 수준의 '…수익' 행만 매출로 본다
        depth = lambda it: min((j for j, x in enumerate(it[1]) if FIN_INCOME_RE.match(S(x))), default=None)  # noqa: E731
        ds = [d for d in map(depth, items) if d is not None]
        items = [it for it in items if ds and depth(it) == min(ds)]
    out_rows, total, adjustments = [], None, []
    for i, labels, val, raw in items:
        nonempty = [x for x in labels if x and x not in DASH]
        name = normalize_name(labels)
        role = "item"
        if nonempty and all(is_total(x) for x in nonempty):
            role = "total"
        elif any(TOTAL_RE.match(S(x)) for x in nonempty[:-1]) and not ADJUST_RE.search(nonempty[-1]):
            role = "total-split"  # '합계 | 내수', '합계 | 수출': 합계를 지역 등으로 나눈 행은 항목이 아니다
        elif any(SUBTOTAL_RE.match(S(x)) for x in labels):
            role = "subtotal"
        elif ADJUST_RE.search(" ".join(labels)):
            role = "adjustment"
        if not name and role == "item":
            name = normalize_name([x for x in labels if x not in DASH]) or "(이름 없음)"
        ratio = None
        if rcol is not None:
            rn = parse_number(rows[i][rcol])
            ratio = rn["value"] if rn else None
        out_rows.append({"row": i, "labels": labels, "name": name, "role": role, "amount": val, "amount_raw": raw, "ratio_reported": ratio})
    # 소계: 같은 묶음에 세부 행이 있으면 빼고, 없으면 항목으로 쓴다
    for r in out_rows:
        if r["role"] != "subtotal":
            continue
        pos = next(j for j, x in enumerate(r["labels"]) if SUBTOTAL_RE.match(S(x)))
        key = tuple(S(x) for x in r["labels"][:pos])
        siblings = [o for o in out_rows if o is not r and o["role"] == "item" and tuple(S(x) for x in o["labels"][:pos]) == key]
        r["role"] = "subtotal-dropped" if siblings else "item"
        if r["role"] == "item":
            r["name"] = normalize_name(r["labels"][:pos]) or r["name"]
    totals = [r for r in out_rows if r["role"] == "total" and r["amount"] is not None]
    if totals:
        total = totals[-1]["amount"]
    leaves = [r for r in out_rows if r["role"] == "item" and r["amount"] is not None]
    adjustments = [r for r in out_rows if r["role"] == "adjustment" and r["amount"] is not None]
    if total is None and len(leaves) >= 3:  # 첫 행이 나머지의 합이면 합계 행(예: '영업수익')
        for r in leaves:
            rest = sum(x["amount"] for x in leaves if x is not r) + sum(a["amount"] for a in adjustments)
            if r["amount"] and abs(rest - r["amount"]) <= max(len(leaves), abs(r["amount"]) * 5e-4):
                r["role"] = "total"
                total = r["amount"]
                leaves = [x for x in leaves if x is not r]
                break
    if len(leaves) < 2 and not (len(leaves) == 1 and (total or metric_col is not None)):
        return None
    if m["kind"] != "fin_income" and sum(1 for r in leaves if PNL_RE.search(r["name"])) >= max(2, len(leaves) / 2):
        return None  # 손익 계산 과정(충당금·법인세 등)은 매출 구성이 아니다
    s = sum(r["amount"] for r in leaves) + sum(a["amount"] for a in adjustments)
    tol = max(len(leaves) + len(adjustments), abs(total or 0) * 5e-4)
    merged_note = ""
    if total is not None and abs(s - total) > tol:
        s2 = dedupe_merged_amounts(leaves, adjustments, total, tol)
        if s2 is not None:
            leaves = [r for r in leaves if r["role"] == "item"]
            s, merged_note = s2, "(병합 셀 금액 중복 제거)"
    if total is None:
        check = "합계 행 없음"
    elif abs(s - total) <= tol:
        check = "합계 일치" + merged_note
    else:
        check = f"합계 불일치(차이 {total - s:,.0f})"
    base = total if total else s
    for r in out_rows:
        if r["role"] == "item" and r["amount"] is not None and base:
            r["ratio_calc"] = round(100 * r["amount"] / base, 2)
    return {
        "table_id": t["id"], "section": t["section_title"], "part": t["part"], "heading": t["heading"], "caption": t["caption"],
        "kind": m["kind"], "scope": scope_of(t), "unit": t["unit"] or head_unit(m["heads"][col]), "column": m["heads"][col], "ratio_column": m["heads"][rcol] if rcol is not None else None,
        "rows": [r for r in out_rows if r["role"] in ("item", "adjustment", "total")],
        "metrics": metrics_by_name or None, "sum_check": check, "total": total, "sum": s, "notes": t["notes"],
    }


def self_consistent_head(names: list[str], marks: list[list[str]]) -> bool:
    """지표 이름이 다양한 금융사 부문 표(영업수익·이자수익·비이자수익…)도 받기 위한 구조 검사.

    첫 행이 매출 지표이고, 열 머리에 합계 열이 있으며, 부문 열(조정 포함)의 합이 합계 열과 0.5% 안에서 맞아야 한다.
    """
    first = S(marks[0][0])
    if not any(METRIC_RE[k].match(first) for k in ("sales", "gross_sales")):
        return False
    tot_c = [c for c in range(1, len(names)) if is_total(names[c])]
    if len(tot_c) != 1 or len(names) < 4:
        return False
    vals = [(parse_number(marks[0][c]) or {}).get("value") for c in range(1, len(names)) if c != tot_c[0]]
    total = (parse_number(marks[0][tot_c[0]]) or {}).get("value")
    if total in (None, 0) or any(v is None for v in vals):
        return False
    return abs(sum(vals) - total) <= 0.005 * abs(total)


def transposed_segments(t: dict, term, year) -> dict | None:
    """부문이 열, 지표가 행인 영업부문 표(동화약품 '영업부문의 부문별 정보' 형태)."""
    rows = t["rows"]
    if len(rows) < 3:
        return None
    head_i = next((i for i, r in enumerate(rows[:3]) if sum(1 for c in r[1:] if c and parse_number(c) is None) >= 2), None)
    if head_i is None:
        return None
    names = rows[head_i]
    block = []
    started = False
    for r in rows[head_i + 1:]:
        lab = S(r[0])
        if re.match(r"^(당기|당기말|\(당기\))[:：]?$", lab):
            started = True
            continue
        if re.match(r"^(전기|전기말|\(전기\))[:：]?$", lab):
            if started or block:
                break
            continue
        block.append(r)
    marks = [r for r in block if S(r[0])]
    if not marks:
        return None
    if sum(1 for r in marks if any(p.match(S(r[0])) for p in METRIC_RE.values())) < 0.6 * len(marks) and not self_consistent_head(names, marks):
        return None
    metrics = {}
    for r in block:
        mname = next((n for n, p in METRIC_RE.items() if p.match(S(r[0]))), None)
        if mname and mname not in metrics:
            metrics[mname] = r
    if "sales" not in metrics and "gross_sales" not in metrics:
        return None
    sales_row = metrics.get("sales") or metrics.get("gross_sales")
    out_rows, total = [], None
    for c in range(1, len(names)):
        n = parse_number(sales_row[c])
        role = "total" if is_total(names[c]) else "adjustment" if ADJUST_RE.search(names[c]) else "item"
        mv = {k: (parse_number(r[c]) or {}).get("value") for k, r in metrics.items()}
        if role == "total":
            total = n["value"] if n else None
        out_rows.append({"row": rows.index(sales_row), "labels": [names[c]], "name": names[c], "role": role,
                         "amount": n["value"] if n else None, "amount_raw": sales_row[c], "ratio_reported": None, "metrics": mv})
    leaves = [r for r in out_rows if r["role"] == "item" and r["amount"] is not None]
    adj = [r for r in out_rows if r["role"] == "adjustment" and r["amount"] is not None]
    s = sum(r["amount"] for r in leaves) + sum(r["amount"] for r in adj)
    check = "합계 행 없음" if total is None else ("합계 일치" if abs(s - total) <= max(len(leaves) + len(adj), abs(total) * 5e-4) else f"합계 불일치(차이 {total - s:,.0f})")
    for r in leaves:
        if total:
            r["ratio_calc"] = round(100 * r["amount"] / total, 2)
    return {"table_id": t["id"], "section": t["section_title"], "part": t["part"], "heading": t["heading"], "caption": t["caption"],
            "kind": "segment_matrix", "scope": scope_of(t), "unit": t["unit"], "column": "당기", "ratio_column": None,
            "rows": [r for r in out_rows if r["role"] != "subtotal"], "metrics": {r["name"]: r["metrics"] for r in out_rows},
            "sum_check": check, "total": total, "sum": s, "notes": t["notes"]}


def combine_parts(breakdowns: list[dict], finote_sales_eok) -> dict | None:
    """제조·금융처럼 나뉜 부문 표(각각 '매출액' 행과 비중)를 하나로 합친다.

    각 부문의 외부 매출이 한 번씩만 들어가고, 합계가 Finote 연결 매출과 1% 안에서 맞을 때만 만든다.
    """
    parts = {}
    for b in breakdowns:
        if b.get("metrics") and b["part"] and b["kind"] in ("segment", "product", "segment_matrix") and b["unit"] and b["unit"].get("multiplier"):
            parts.setdefault(b["part"], b)
    if len(parts) < 2 or not finote_sales_eok:
        return None
    rows, seen = [], set()
    for part, b in parts.items():
        for r in b["rows"]:
            if r["role"] == "item" and r["amount"] is not None and S(r["name"]) not in seen:
                seen.add(S(r["name"]))
                rows.append({**r, "name": r["name"], "part": part, "source_table": b["table_id"], "amount_eok": to_eok(r["amount"], b["unit"])})
    total = sum(r["amount_eok"] for r in rows)
    if not total or abs(total / finote_sales_eok - 1) > 0.01:
        return None
    for r in rows:
        r["ratio_calc"] = round(100 * r["amount_eok"] / total, 2)
    return {"table_id": "+".join(b["table_id"] for b in parts.values()), "section": "부문 표 결합", "part": "+".join(parts), "heading": "",
            "caption": "", "kind": "segment", "scope": "연결", "unit": {"raw": "억원", "money": "억원", "multiplier": 1e8},
            "column": "당기 매출액", "ratio_column": None, "rows": rows, "metrics": None, "sum_check": "Finote 매출과 대조",
            "total": None, "sum": total, "notes": [], "total_eok": total, "vs_finote_sales": round(total / finote_sales_eok, 4),
            "scope_check": "Finote 매출과 일치", "combined": True,
            "status": "공시 확인(부문별 금액) · 공시 기반 계산(여러 표 결합·비중)"}


HEAD_UNIT_RE = re.compile(r"[\(（]\s*(십억원|백만원|천만원|억원|조원|천원|원)\s*[\)）]")


def head_unit(head: str) -> dict | None:
    """표 위에 단위가 없을 때 열 제목의 '매출액(천원)' 같은 단위를 쓴다."""
    m = HEAD_UNIT_RE.search(head or "")
    if not m:
        return None
    mult = dict(UNIT_WORDS)[m.group(1)]
    return {"raw": f"{m.group(1)}(열 제목)", "money": m.group(1), "multiplier": mult}


def to_eok(v, unit):
    if v is None or not unit or not unit.get("multiplier"):
        return None
    return v * unit["multiplier"] / 1e8


# ---------------------------------------------------------------- 제품·서비스 후보

PRODUCT_CAPTION = re.compile(r"주요\s*(상품|서비스|제품)|취급\s*업무|상품\s*및\s*서비스")
PRODUCT_HEAD = re.compile(r"(주요\s*제품|주요제품|주요\s*상품|품\s*목|주요\s*영업|주요\s*서비스|주요\s*취급\s*업무|제품\s*명|서비스|용\s*도|상품명)")
SPLIT_RE = re.compile(r"\s*(?:,|，|、|/|ㆍ(?=\S{2,})|\s및\s)\s*")
NOT_PRODUCT = re.compile(r"^(등|기타|외|기타\s*매출|기타부문|매출유형|연결|별도|당기|전기|부문간\s*내부거래\s*제거\s*등|해당\s*없음|-|합\s*계|소\s*계|계|제품|상품|용역|제ㆍ상품.*|"
                         r"내\s*수|수\s*출|매출액|영업이익|총\s*자산|비중|금액|구\s*분)$")


# 표 머리·재무제표 계정·수량 셀·산식이 이름 칸에 들어온 경우
NOISE_NAME = re.compile(r"^(주요제품|주요품목|연결후금액|단순합계|조정|총부채|총자산|매출에누리|판매비와관리비|온실가스배출량|에너지사용량)$"
                        r"|(자산|부채|자본)$|금융자산|현금성|^\d[\d,.]*(개|명|건|백만|억|천|%)|[×=]"
                        r"|합계$|^총매출액$|^\(\*\)|지점수|인원|건수|월평균|월초보험료")
ENUM_PREFIX = re.compile(r"^\s*(?:[IVX]+|[Ⅰ-Ⅻ]|\d{1,2})\.\s*")  # 'Ⅰ. 신탁이익', '1. 예치금이자'의 번호


def split_products(text: str) -> list[str]:
    out = []
    for p in SPLIT_RE.split(text):
        p = re.sub(r"\s*(등|외|外)\s*$", "", p.strip()).strip(" .·ㆍ")
        if 1 < len(p) <= 40 and not NOT_PRODUCT.match(S(p)) and not TOTAL_RE.match(S(p)) and parse_number(p) is None \
                and not re.match(r"^제?\d+기$", S(p)):
            out.append(p)
    return out


def product_candidates(tables: list[dict], models: dict, breakdowns: list[dict]) -> list[dict]:
    cands: dict[str, dict] = {}

    def add(name, kind, t, row, col_head, role, context=""):
        name = ENUM_PREFIX.sub("", name).strip()
        name = re.sub(r"\s*\(\d{4}\.\d{1,2}\)|\s*\(?주\s*\d+\)$", "", name).strip()  # 출시 시점 '(2018.11)', 각주 '(주1)'
        if name.count("(") != name.count(")"):
            return  # 괄호가 잘린 문장 조각

        key = S(name).lower()
        if not key or NOISE_NAME.search(S(name)) or len(name) > 40:
            return
        c = cands.setdefault(key, {"name": name, "roles": [], "sources": [], "entity_like": bool(ENTITY_RE.search(name)),
                                   "region_like": bool(REGION_WORDS.match(S(name)))})
        if role not in c["roles"]:
            c["roles"].append(role)
        src = {"table_id": t["id"], "row": row, "column": col_head, "kind": kind, "section": t["section_title"], "context": context[:200]}
        if src not in c["sources"] and len(c["sources"]) < 6:
            c["sources"].append(src)

    by_id = {t["id"]: t for t in tables}
    for rec in kv_records(tables):
        if rec.get("annual_rent_eok") is not None or rec.get("leased"):
            add(rec["name"], "lease_asset", by_id[rec["table_id"]], 0, "구분", "임대 자산", rec.get("annual_rent_raw", "") or "임차인·임대차 항목")
        elif rec.get("property") and by_id[rec["table_id"]]["section_key"] in ("overview", "products", "operations"):
            # 위치·면적만 있는 표: 보유 부동산이지만 임대 여부는 표에서 확인되지 않는다.
            add(rec["name"], "property", by_id[rec["table_id"]], 0, "구분", "보유 부동산", "위치·면적 항목")
    for b in breakdowns:
        if b["kind"] in ("region", "customer", "sales_type", "fin_income") or b.get("combined"):
            continue
        t = by_id[b["table_id"]]
        for r in b["rows"]:
            if r["role"] != "item":
                continue
            # 병합 셀로 합친 행은 하위 행 이름(sub_items)마다 제품을 찾는다
            paths = [" > ".join(x for x in (r["name"], sub) if x) for sub in r["sub_items"]] if r.get("sub_items") else [r["name"]]
            for path in paths:
                parts = path.split(" > ")
                for leaf in split_products(parts[-1]):
                    add(leaf, b["kind"], t, r["row"], b["column"], "매출 구성 항목", path)
                if len(parts) >= 2 and len(parts[0]) <= 20:  # 상위 구분(사업부문 이름)
                    for top in split_products(parts[0]):
                        add(top, b["kind"], t, r["row"], b["column"], "상위 구분", path)
    for t in tables:
        if t["section_key"] not in ("overview", "products", "sales", "operations"):
            continue
        m = models[t["id"]]
        if m["kind"] in ("price", "capacity", "materials", "orders", "capex", "rnd", "channel", "funding", "ratios", "market_share"):
            continue
        cap_products = bool(PRODUCT_CAPTION.search(t["heading"] + " " + t["caption"]))
        for c, head in enumerate(m["heads"]):
            col0_names = c == 0 and cap_products and re.fullmatch(r"구\s*분", head or "")
            if not col0_names and (not PRODUCT_HEAD.search(head) or RATIO_HEAD.search(head)):
                continue
            for i in range(m["h"], len(t["rows"])):
                cell = t["rows"][i][c]
                if parse_number(cell) is not None or len(cell) > 300:
                    continue
                if any(is_total(x) for x in t["rows"][i][: m["k"] or 1]) or ADJUST_RE.search(" ".join(t["rows"][i][: m["k"] or 1])):
                    continue
                ctx = " | ".join(dict.fromkeys(x for x in t["rows"][i] if x and parse_number(x) is None))
                for p in split_products(cell):
                    add(p, m["kind"], t, i, head, "주요 제품·서비스 열", ctx)
                if col0_names and len(t["rows"][i]) > 1 and sum(r[0] == cell for r in t["rows"][m["h"]:]) > 1:
                    sub = re.match(r"^\s*\(([^()]{2,60})\)", t["rows"][i][1])  # '신용대출 | (중신용대출,중신용플러스대출) …'
                    if sub:
                        for p in split_products(sub.group(1)):
                            add(p, m["kind"], t, i, m["heads"][1], "세부 상품(설명 열 괄호)", ctx)
    out = []
    for c in cands.values():
        if "임대 자산" in c["roles"]:
            c["judgement"] = "임대 자산 후보"
        elif "보유 부동산" in c["roles"]:
            c["judgement"] = "보유 부동산 후보(임대 여부 미확인)"
        elif c["entity_like"]:
            c["judgement"] = "법인명으로 보임: 제품 아님"
        elif c["region_like"]:
            c["judgement"] = "지역명: 제품 아님"
        elif re.search(r"(부문|사업부|사업|업|비즈니스)$", S(c["name"])):
            c["judgement"] = "사업부문 후보"
        else:
            c["judgement"] = "제품·서비스 후보"
        c["status"] = "공시 확인(이름) · 규칙 기반 추론(역할)"
        out.append(c)
    return out


# ---------------------------------------------------------------- 판매경로 비중


def channel_shares(tables: list[dict], kinds: dict) -> list[dict]:
    """판매경로 표에서 '경로 | 비중(%)'을 꺼낸다. 가로(머리 행 + 비중 행)와 세로(경로 열 + 비중 열) 모두."""
    out = []
    for t in tables:
        if kinds.get(t["id"]) != "channel" or len(t["rows"]) < 2:
            continue
        rows = t["rows"]
        pct = lambda x: (parse_number(x) or {}).get("value") if re.search(r"%|^\s*[0-9.]+\s*$", x or "") else None
        found = []
        for i, r in enumerate(rows[1:], 1):  # 가로: 첫 칸이 '비중'
            if re.search(r"비\s*중|비\s*율", r[0]) and all(pct(x) is not None for x in r[1:] if x.strip() not in ("", "-")):
                found = [(rows[0][c], pct(x)) for c, x in enumerate(r) if c and pct(x) is not None]
                break
        if not found:  # 세로: 머리 행에 '비중' 열
            col = next((c for c, h in enumerate(rows[0]) if re.search(r"비\s*중|비\s*율", h)), None)
            if col:
                found = [(r[0], pct(r[col])) for r in rows[1:] if pct(r[col]) is not None and not is_total(r[0])]
        found = [(k, v) for k, v in found if not is_total(k)]
        if len(found) >= 2:
            tot = sum(v for _, v in found)
            ok = abs(tot - 100) <= 1
            segment_names = all(re.search(r"(부문|사업부)$", S(k)) for k, _ in found)
            dup = len({S(k) for k, _ in found}) < len(found)
            status = ("수동 검토 필요(비중 합이 100%가 아님)" if not ok else
                      "수동 검토 필요(경로 이름 중복: 하위 구분 확인)" if dup else
                      "수동 검토 필요(경로 대신 사업부문 이름)" if segment_names else "공시 확인(경로·비중)")
            out.append({"table_id": t["id"], "heading": t["heading"], "shares": [{"path": S(k), "share_pct": v} for k, v in found],
                        "sum_pct": round(tot, 2), "sum_check": "합 100%" if ok else f"합 {tot:.1f}%", "status": status})
    return out


# ---------------------------------------------------------------- 키-값 표(리츠 자산 등)


GENERIC_KV_NAME = re.compile(r"^(내\s*용|항\s*목|비\s*고|세부\s*내용|현\s*황)$")


def kv_records(tables: list[dict]) -> list[dict]:
    recs = []
    for t in tables:
        rows = t["rows"]
        if not rows or len(rows[0]) != 2 or len(rows) < 3:
            continue
        if not re.match(r"^(구\s*분|자산명|부동산명|명\s*칭|대상\s*자산)$", rows[0][0].strip()):
            continue
        name = rows[0][1].strip()
        if GENERIC_KV_NAME.match(name):
            # '구분 | 내용' 표는 자산 이름이 제목에 있다(예: '1) SK서린빌딩').
            name = re.sub(r"^\s*(\(?\d+[\).]|[①-⑳]|[가-하]\.)\s*", "", t["heading"]).strip()
            if len(name) < 2 or GENERIC_KV_NAME.match(name):
                continue
        rec = {"table_id": t["id"], "name": name, "fields": {r[0].strip(): r[1].strip() for r in rows[1:]}}
        keys = " ".join(rec["fields"])
        if re.search(r"위\s*치|소재지", keys) and re.search(r"면적|용\s*도|준공", keys):
            rec["property"] = True
        for key, val in rec["fields"].items():
            m = re.search(r"연간\s*임대료\s*[:：]?\s*([0-9,\.]+)\s*(백만원|천원|억원|원)", val)
            if m:
                mult = {"원": 1, "천원": 1e3, "백만원": 1e6, "억원": 1e8}[m.group(2)]
                rec["annual_rent_eok"] = float(m.group(1).replace(",", "")) * mult / 1e8
                rec["annual_rent_raw"] = m.group(0)
            if re.search(r"임대차\s*기간", key):
                rec["lease_term"] = val
            if re.search(r"임차인|임대차\s*(기간|계약)|임대료", key):
                rec["leased"] = True
        recs.append(rec)
    return recs


# ---------------------------------------------------------------- 문장 근거

DIMENSIONS = {
    "business": (r"주요\s*사업|사업을\s*영위|영위하고|제조\s*및\s*판매|생산\s*[ㆍ·및]?\s*판매|서비스를\s*제공|주된\s*사업|사업부문", ("overview", "products")),
    "customer": (r"고객|매출처|거래처|소비자|광고주|가맹점|회원|임차인|발주처|정부|방위사업청|B2B|B2C|완성차|OEM", ("sales", "overview", "operations")),
    "channel": (r"판매\s*경로|판매\s*방법|대리점|유통망|온라인|직접\s*판매|딜러|도매|소매|직판", ("sales", "operations")),
    "revenue_model": (r"수수료|광고|구독|임대료|이자|라이선스|로열티|중개|위탁\s*생산|수주|용역", ("overview", "products", "sales", "operations")),
    "cost_assets": (r"원재료|매입처|가동률|생산\s*능력|설비|공장|원가|인건비", ("materials", "facilities")),
    "orders": (r"수주\s*잔고|수주\s*총액|신규\s*수주|계약\s*체결", ("sales",)),
    "external_risk": (r"환율|금리|원자재|가격\s*변동|규제|관세|경기|지정학|유가", ("risk", "other", "overview")),
    "competition": (r"경쟁|점유율|시장\s*지위|진입\s*장벽|특허|브랜드|기술력", ("other", "overview")),
    "rnd_growth": (r"연구\s*개발|신제품|신사업|신규\s*사업|성장|출시|전략", ("contracts_rnd", "other")),
}


def sentences(text: str) -> list[str]:
    text = re.sub(r"\[표 [^\]]+\]\n(?:.*\|.*\n?)*", "\n", text)
    parts = re.split(r"(?<=[다음요함])\.\s+|\n", text)
    return [p.strip() for p in parts if 25 <= len(p.strip()) <= 320 and " | " not in p]


def evidence(sections: list[dict], per_dim: int = 6) -> list[dict]:
    out = []
    for dim, (pat, prefer) in DIMENSIONS.items():
        found = []
        order = sorted(sections, key=lambda s: (s["key"] not in prefer, s["index"]))
        for s in order:
            for sent in sentences(s["text"]):
                m = re.search(pat, sent)
                if m:
                    found.append({"dimension": dim, "keyword": m.group(0), "sentence": sent if sent.endswith(".") else sent + ".",
                                  "section": s["title"], "section_key": s["key"], "status": "공시 원문 · 선택은 규칙 기반 추론"})
                if len(found) >= per_dim:
                    break
            if len(found) >= per_dim:
                break
        out.extend(found)
    return out


# ---------------------------------------------------------------- 종합


OTHER_REVENUE_HEAD = re.compile(r"매출(액)?\s*(및|과)\s*비중|부문별\s*(주요\s*)?(재무\s*정보|매출)|사업부문별\s*매출|매출\s*현황")


def analyze(parsed: dict, cover: dict, finote_sales_eok: float | None, fs_scope: str | None) -> dict:
    tables = parsed["tables"]
    year = int(cover["period_end"][:4]) if cover.get("period_end") else None
    term = cover.get("term")
    models = {t["id"]: model_table(t, term, year) for t in tables}
    breakdowns = []
    for t in tables:
        if t["section_key"] not in ("overview", "products", "sales", "operations"):
            # 지주회사 등은 자회사 부문 매출을 '기타 참고사항'에 둔다. 제목이 매출 표임을 분명히 밝힐 때만 읽는다.
            if not (t["section_key"] == "other" and OTHER_REVENUE_HEAD.search(t["heading"] + " " + near_caption(t))):
                continue
        if MARKET_HEAD.search(t["heading"]):
            continue  # 업계 전체·경쟁사 표의 행(은행·증권, 경쟁사명)은 이 회사의 매출 구성이 아니다
        m = models[t["id"]]
        labels = " ".join(c for r in t["rows"][m["h"]:] for c in r[: max(m["k"], 1)])
        hay = " ".join([t["heading"], near_caption(t), " ".join(m["heads"]), labels])
        if m["kind"] not in REVENUE_KINDS and not (m["kind"] == "other" and REVENUE_HINT.search(hay)):
            continue
        b = transposed_segments(t, term, year)
        if b is None:
            b = breakdown_from_table(t, m, term, year)
        if b is None:
            continue
        items = [r for r in b["rows"] if r["role"] == "item" and r.get("amount_raw")]
        if sum(bool(BALANCE_ITEM.search(S(r["name"]))) for r in items) >= 2:
            continue  # 자산·부채 구성표(현금, 금융자산 …)는 매출 구성이 아니다
        if items and all("%" in r["amount_raw"] for r in items):
            continue  # 지분율·비중 열을 금액으로 읽은 경우(예: 자회사 지분율 표)
        if b["kind"] == "other":
            b["kind"] = "segment"
        tot = b["total"] if b["total"] is not None else b["sum"]
        b["total_eok"] = to_eok(tot, b["unit"])
        if b["total_eok"] is not None and finote_sales_eok:
            r = b["total_eok"] / finote_sales_eok
            b["vs_finote_sales"] = round(r, 4)
            b["scope_check"] = ("Finote 매출과 일치" if abs(r - 1) <= 0.01 else
                                "Finote 매출보다 큼(내부거래 포함 가능)" if r > 1.01 else "Finote 매출의 일부(부분 범위 또는 다른 기준)")
        else:
            b["vs_finote_sales"] = None
            b["scope_check"] = "비교 불가(단위·금액 미확인)"
        for r in b["rows"]:
            r["amount_eok"] = to_eok(r["amount"], b["unit"])
        b["status"] = "공시 확인(금액) · 공시 기반 계산(합계·비중·억 원 환산) · 규칙 기반 추론(표 종류)"
        breakdowns.append(b)
    combined = combine_parts(breakdowns, finote_sales_eok)
    if combined:
        breakdowns.append(combined)
    table_index = [{"id": t["id"], "section": t["section_title"], "heading": t["heading"], "kind": models[t["id"]]["kind"],
                    "unit": (t["unit"] or {}).get("raw"), "rows": len(t["rows"]), "cols": len(t["rows"][0]) if t["rows"] else 0} for t in tables]
    return {
        "breakdowns": breakdowns,
        "products": product_candidates(tables, models, breakdowns),
        "kv_records": kv_records(tables),
        "channel_shares": channel_shares(tables, {x["id"]: x["kind"] for x in table_index}),
        "evidence": evidence(parsed["sections"]),
        "table_index": table_index,
        "fs_scope": fs_scope,
        "finote_sales_eok": finote_sales_eok,
    }

"""Reproducible, offline extraction of DART product prices and sales quantities."""
import argparse
import csv
import json
import re
import sys
from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "q4data"))
from dart_tables import CELL_TAGS, Table, expand_rows, cell_fact, clean, compact, prior_year, read_archive, section_tables
from series import relative_samsung

# Reviewed positions in the FY ending in 2025. Section-local table indices
# include layout tables. An empty default requires an explicit per-cell unit.
PRICE_TABLES = {
    "원": """
    000020.2 000080.4 000100.4 000890.4 001060.4 002350.4 002390.4 003230.5
    004370.4 005180.4 005720.4 006280.4 009070.4 009070.6 009470.4 011320.4
    012330.4 013720.3 013720.4 021650.4 030200.1 032640.8 048870.4 051900.4
    051910.7 058820.4 069960.6 075180.3 094170.4 101360.4 102950.4 111380.4
    128940.4 183190.2 183190.3 185750.4 192820.4 192820.8 192820.12 192820.16
    192820.20 192820.24 200780.4 218410.4 222040.6 273640.4 311320.5 317870.4
    342870.10 376290.5 448280.13 475430.4 479960.5
    """,
    "천원": "000270.4 003160.4 005380.4 011210.4 028260.5 028260.7 032850.4 044380.4 050110.4 092200.4 189690.4",
    "백만원": "031980.4 474650.5",
    "원/kg": "004430.4 012280.4 014680.6 025820.4 063160.5 079980.3 263770.2 271560.4 445180.5",
    "원/톤": "003670.2 015890.4 023000.3 048470.4 198440.2",
    "원/MT": "010130.13 010130.17 010130.27 125020.4",
    "원/EA": "032750.4",
    "원/개": "078520.4 090430.4 098660.4",
    "원/명": "272450.4",
    "원/kWh": "015760.4 032640.12",
    "원/㎡": "115570.2",
    "천원/톤": "005160.2 011780.15",
    "천원/MT": "009460.2 011780.17 011780.20",
    "천원/kg": "357550.17",
    "USD": "051910.5",
    "USD/MT": "010130.9",
    "USD/W": "322000.4",
    "VND/MT": "010130.21",
    "": """
    002960.4 003490.2 003490.3 003490.4 003490.5 003490.6 005490.3 006400.3
    006910.3 010130.4 011200.2 011780.24 011780.25 014830.10 015890.6 015890.8
    015890.10 026910.5 028260.3 034020.4 036580.4 051910.3 079430.3 079430.4
    079430.5 088910.3 099220.3 108670.3
    """,
}
PRICES = {key: unit for unit, keys in PRICE_TABLES.items() for key in keys.split()}
# Sales tables sometimes give only "수량". Preserve that heading without
# inventing a physical unit, even when the product name suggests one.
QUANTITIES = {
    "023000.2": ("톤", "백만원"), "033100.2": ("수량", "천원"),
    "323350.1": ("수량", "백만원"), "342870.2": ("개", "천원"),
    "357550.4": ("kg", "천원"), "419540.2": ("수량", "백만원"),
    "420570.2": ("kg", "천원"), "448280.2": ("수량", "천원"),
    "474650.2": ("개", "백만원"), "479960.2": ("수량", "백만원"),
}
SPECIAL = {
    "005490.9": ("포스코엠텍", "톤", "포스코엠텍"),
    "015760.4": ("전력판매량", "억kWh", "한국전력공사"),
    "272450.3": ("진에어", "천명", "진에어 국내선"),
    "272450.5": ("진에어", "천명", "진에어 국제선"),
}
REVIEW = {
    "000990.5": "가격 범위", "003490.7": "통화·단위 확인 필요",
    "011780.23": "분기와 연간 혼재", "012860.16": "가격 단위 확인 필요",
    "023160.4": "표와 행 단위 불일치", "032640.6": "요금 범위",
    "032640.9": "상한 요금", "032640.10": "상한 요금",
    "034220.4": "분기 가격", "034220.5": "분기 가격",
    "048770.2": "통화·단위 확인 필요", "059210.4": "품목별 단위 확인 필요",
    "079430.6": "구매·판매 구분 확인 필요", "104480.2": "가격 범위",
    "298050.4": "가격 범위",
}
SCOPE = {
    "010130.4": "고려아연", "010130.9": "Sun Metals Corporation", "010130.13": "케이지트레이딩",
    "010130.17": "스틸싸이클", "010130.21": "Zinc Oxide Corporation Vietnam", "010130.27": "켐코",
    "003490.2": "대한항공", "003490.3": "아시아나항공", "003490.4": "진에어",
    "003490.5": "에어부산", "003490.6": "에어서울",
    "011780.17": "금호피앤비화학", "011780.20": "금호폴리켐",
    "011780.24": "금호리조트", "011780.25": "Weihai 골프장",
    "051910.5": "LG에너지솔루션", "051910.7": "팜한농", "183190.2": "아세아시멘트",
    "183190.3": "한라시멘트", "271560.4": "오리온 국내 내수",
    "192820.4": "코스맥스", "192820.8": "COSMAX China", "192820.12": "COSMAX Guangzhou",
    "192820.16": "COSMAX USA", "192820.20": "PT COSMAX Indonesia",
    "192820.24": "코스맥스 광저우 법인 (표24)", "317870.4": "연결", "420570.2": "연결",
}
PRICE, QUANTITY = "selling_price", "sold_quantity"
NUMBER = r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"
HEADS = ("주요제품", "매출및수주", "기타참고")


def role(table):
    return next((s for s in HEADS if s in compact(table.section)), "")


def periods(filing, table):
    """Use explicit years or ordinal fiscal labels, retaining source headers."""
    for i, row in enumerate(table.grid[:2]):
        labels = [compact(c[0]) for c in row]
        if any(re.search("분기|반기", s) for s in labels):
            return i, {}
        years, terms = {}, {}
        for c, s in enumerate(labels):
            if m := re.search(r"(?<!\d)(20\d\d)(?!\d)", s):
                years[c] = int(m[1]) + int(s.startswith("FY") and filing.period_start.month != 1)
            elif m := re.search(r"^([0-9]{2})\.\d+\.\d+기준", s):
                years[c] = 2000 + int(m[1])
            elif s == "당기":
                years[c] = filing.period_end.year
            elif m := re.search(r"제?(\d+)(?:\(전*당?\))?기", s):
                terms[c] = int(m[1])
        if terms:
            last = max(terms.values()) + bool(years and "당기" in labels)
            if sorted(set(terms.values())) != list(range(min(terms.values()), max(terms.values())+1)):
                return i, {}
            years.update({c: filing.period_end.year + term - last for c, term in terms.items()})
        if len(set(years.values())) < 2:
            continue
        if max(years.values()) != filing.period_end.year:
            return i, {}
        output = {}
        for c, year in years.items():
            start, end = filing.period_start, filing.period_end
            for _ in range(end.year - year):
                start, end = prior_year(start), prior_year(end)
            output[c] = start, end, "FY"
        return i, output
    return None, {}


def parse_cell(raw, unit):
    """Read a single level, keeping package size in its unit, never midpoint ranges."""
    s = compact(raw)
    if m := re.fullmatch(r"("+NUMBER+r")\((\d+[gG](?:\*\d+)+)\)", s):
        s, unit = m[1], unit + "/" + m[2].lower()
    s = re.sub(r"\((?:USD|EUR|\$|€)"+NUMBER+r"\)$", "", s)
    m = re.fullmatch(r"(USD|CNY|RMB|\$)?("+NUMBER+r")(백만원|천원|원|천|\$)?(/(?:[A-Za-z가-힣0-9㎡㎥]+))?", s)
    if not m:
        return None, unit
    currency = m[1] or m[3]
    if currency:
        unit = {"$": "USD", "천": "천원"}.get(currency, currency)
    if m[4]:
        unit += m[4]
    return Decimal(m[2].replace(",", "")), unit


def price_unit(key, labels, cells, unit):
    if key == "002960.4":
        return {"윤활유": "원/L", "그리스": "원/kg"}.get(labels[0], "")
    if key == "026910.5":
        return {"봉강": "천원/톤", "모터스": "천원/대"}.get(labels[0], "")
    if key == "036580.4":
        return "원/톤" if "사료" in labels[0] else "원/kg" if "돈육" in labels[0] else ""
    if key == "034020.4":
        return compact(cells[-1][0]).partition("단위:")[2]
    if key.startswith("183190.") and (m := re.search(r"\((톤|㎥)\)", labels[0])):
        return "원/" + m[1]
    if not unit:
        if m := re.search(r"((?:원|USD|천원)?/[A-Za-z가-힣0-9]+)", "|".join(reversed(labels))):
            return (m[1] if not m[1].startswith("/") else "원" + m[1])
    return unit


def extract(filing, table, *, reviewed_index=None):
    """Yield observations for one reviewed table. Historical positions require explicit review."""
    if filing.term != "FY" or (filing.period_end.year != 2025 and reviewed_index is None):
        return
    key = f"{filing.code}.{reviewed_index or table.index}"
    heading = role(table)
    price = heading == HEADS[0] and key in PRICES
    paired = heading == HEADS[1] and key in QUANTITIES
    special = heading == HEADS[2] and key in SPECIAL
    if not (price or paired or special):
        return
    i, cols = periods(filing, table)
    if not cols:
        return
    grid = table.grid
    if paired and not re.search("매출실적|매출의개요", compact(table.caption)):
        return
    if price and re.search("매입|원재료|원자재", compact(table.caption)[-45:]):
        return
    for r in range(i+1, len(grid)):
        cells = grid[r]
        labels = list(dict.fromkeys(compact(s) for s, _ in cells[:min(cols)] if compact(s) not in ("", "-")))
        if not labels or (special and not labels[0].startswith(SPECIAL[key][0])):
            continue
        for c, period in cols.items():
            if c >= len(cells):
                continue
            product = " / ".join(labels)
            scope = SCOPE.get(key, "공시 표 범위")
            part = compact(grid[i+1][c][0]) if c < len(grid[i+1]) else ""
            if price:
                if key == "032640.8":
                    if not part.startswith("요금("):
                        continue
                    product += " / " + compact(cells[c-1][0])
                unit = price_unit(key, labels, cells, PRICES[key])
                basis = "공시 제품 가격 · 동일 사양 또는 실수취액 여부 별도 확인"
                if key == "000270.4" or key == "005380.4" and "차량부문" in labels:
                    basis = "품목별 단순평균 · 해외는 대표 시장 환산 가격 · 구성 변화 포함 가능"
                if key == "271560.4":
                    basis = "브랜드별 순매출액 ÷ 중량 · 구성 및 할인 포함"
                if key == "032640.12":
                    basis = "충전 요금표 · 기준일은 period_header 참조"
            elif paired:
                if part not in ("중량", "수량"):
                    continue
                unit = QUANTITIES[key][0]
                basis = "매출실적 " + part + (" · 물리 단위 미표시" if unit == "수량" else "")
            else:
                if key != "015760.4" and part not in ("매출수량", "탑승객"):
                    continue
                _, unit, scope = SPECIAL[key]
                basis = "판매량" if unit != "천명" else "탑승객 · 유상 구분 미표시"
            raw, col = cells[c]
            value, unit = parse_cell(raw, unit)
            # A carried or spanning cell cannot be cited as this row's own figure.
            if value is None or not unit or col < 1 or col > len(table.rows[r]) or table.rows[r][col-1] != raw:
                continue
            if any(c2 != c and c2 < len(cells) and cells[c2] == cells[c] for c2 in cols):
                continue
            fact = cell_fact(filing, table, product, PRICE if price else QUANTITY, unit,
                             value, r, c, scope=scope, evidence_kind="reported_level", period=period,
                             raw_unit=unit, basis=basis)
            fact["period_header"] = grid[i][c][0]
            # Skip mixed totals and model-level revenue merged across several rows.
            if paired and key != "419540.2" and not re.search("합계|소계|총계", product) and c+1 < len(cells):
                revenue, rc = cells[c+1]
                rev, ru = parse_cell(revenue, QUANTITIES[key][1])
                if (rev is not None and rc <= len(table.rows[r]) and table.rows[r][rc-1] == revenue
                        and compact(grid[i+1][c+1][0]) == "금액" and cols.get(c+1) == period):
                    fact.update(revenue=rev, revenue_unit=ru, revenue_column=rc, original_revenue=revenue)
            yield fact


def paragraph_fact(filing, title, index, product, metric, unit, value, raw, year, basis):
    t = Table(clean(title), title.get("ATOCID", ""), f"P{index}", basis,
              ((raw,),), (((raw, 1),),))
    return cell_fact(filing, t, product, metric, unit, value, 0, 0,
                     scope="공시 문단 범위", evidence_kind="reported_narrative",
                     period=(date(year, 1, 1), date(year, 12, 31), "FY"), raw_unit=unit,
                     basis=basis, comparator=date(year-1, 12, 31) if metric == "price_change" else None)


def price_changes(filing, title):
    if filing.code == "005930":
        yield from relative_samsung(filing, title, clean(title))
        return
    patterns = {
        "009150": r"(MLCC|반도체패키지기판|카메라모듈)의평균판매가격[은도]전년대비([.\d]+)%(상승|하락)",
        "011150": r"(어묵)의평균판매가격은전년보다약([.\d]+)%(상승|하락)",
        "213500": r"(산업용지|인쇄용지및특수지)부문은[^.]+?약([.\d]+)%(?:판매가가)?(상승|하락)",
        "008250": r"(합판|마루|원목|증기)의평균판매가격은2024년은2023년대비([.\d]+)%(상승|하락)하였고,2025년은2024년대비([.\d]+)%(상승|하락)",
    }
    if filing.code not in patterns:
        return
    for i, p in enumerate(title.getparent().xpath("./P"), 1):
        for m in re.finditer(patterns[filing.code], compact(clean(p))):
            for offset in range(0, len(m.groups())-1, 2):
                year = 2024 + offset//2 if filing.code == "008250" else 2025
                change = Decimal(m[2+offset]) * (-1 if m[3+offset] == "하락" else 1)
                yield paragraph_fact(filing, title, i, m[1], "price_change", "percent",
                                     change, m[0], year, "공시 판매가격 전년 대비 증감률 · 구성 변화 포함 가능")


def management(filing, title):
    """Additional named disclosures in the management review, excluding targets."""
    code = filing.code
    if code in ("000270", "005380"):
        p = compact(clean(title.getparent().xpath(".//P")[5]))
        pattern = r"글로벌로(\d+)만대를판매" if code == "005380" else r"증가한(\d+)만(\d+)천대를판매"
        if (m := re.search(pattern, p)) and "2025년" in p:
            value = int(m[1]) if code == "005380" else 10*int(m[1])+int(m[2])
            yield paragraph_fact(filing, title, 6, "글로벌 판매" if code == "005380" else "글로벌 현지 판매",
                                 QUANTITY, "만대" if code == "005380" else "천대", value, m[0], 2025,
                                 "경영진단 본문 반올림 판매 대수 · 연결 매출대수와 구분")
    specs = {
        "000270": [(5, QUANTITY, "천대", {"연결매출대수(천대)"}, "기아 연결")],
        "015760": [(8, QUANTITY, "GWh", {"판매량*"}, "한국전력공사 검침 기준 · 양수동력 제외"),
                   (8, PRICE, "원/kWh", {"평균판매단가"}, "한국전력공사 경영진단 전기판매")],
        "005490": [(87, QUANTITY, "톤", {"인고트", "펠레트", "미니펠레트"}, "포스코엠텍 철강부원료"),
                   (89, PRICE, "원/kg", {"인고트", "펠레트", "미니펠레트"}, "포스코엠텍 철강부원료")],
    }
    for index, metric, unit, allowed, scope in specs.get(code, ()):
        node = title.getparent().xpath(".//TABLE")[index-1]
        elements = node.xpath("./THEAD/TR|./TBODY/TR|./TR")
        rows = tuple(tuple(clean(c) for c in row if c.tag in CELL_TAGS) for row in elements)
        t = Table(clean(title), title.get("ATOCID", ""), index, scope, rows, expand_rows(elements))
        _, cols = periods(filing, t)
        for r, row in enumerate(t.grid[1:], 1):
            product = compact(row[min(cols)-1][0])
            if product not in allowed:
                continue
            for c, period in cols.items():
                raw = compact(row[c][0]).removesuffix(unit)
                if not re.fullmatch(NUMBER, raw):
                    continue
                fact = cell_fact(filing, t, product, metric, unit, Decimal(raw.replace(",", "")),
                                 r, c, scope=scope, evidence_kind="reported_level", period=period,
                                 raw_unit=unit, basis="경영진단 " + ("평균판매단가" if metric == PRICE else "판매 실적"))
                fact["period_header"] = t.grid[0][c][0]
                yield fact


def collect(issuer, archives, candidates):
    code, receipt = issuer["code"], issuer["receipt"]
    path = next(p for d in archives if (p := d / (receipt + ".zip")).is_file())
    filing, doc = read_archive(path, code, receipt)
    if filing.term != "FY" or filing.period_end.year != 2025:
        raise ValueError(f"unexpected filing {code} {receipt}")
    facts, review = [], []
    count = matched = 0
    for title in doc.xpath(".//SECTION-1/TITLE"):
        if "경영진단" in compact(clean(title)):
            facts.extend(management(filing, title))
    for title in doc.xpath(".//SECTION-2/TITLE"):
        heading = clean(title)
        if not any(s in compact(heading) for s in HEADS):
            continue
        if "주요제품" in compact(heading):
            facts.extend(price_changes(filing, title))
        for table in section_tables(title, heading):
            count += 1
            rows = list(extract(filing, table))
            facts.extend(rows)
            key = f"{code}.{table.index}"
            if (receipt, heading, str(table.index)) in candidates:
                matched += 1
            if role(table) == HEADS[0] and key in REVIEW:
                review.append(dict(code=code, receipt=receipt, section=heading, table=table.index,
                                   reason=REVIEW[key], source_url="https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+receipt))
    counts = Counter((f["metric"], f["section"], f["table"], f["row"], f["unit"]) for f in facts)
    for fact in facts:
        fact["name"] = issuer["name"]
        fact["extraction_version"] = "q54-1"
        fact["caption"] = compact(fact["caption"])[-65:]
    status = dict(code=code, name=issuer["name"], receipt=receipt, filed_date=filing.filed_date,
                  price_series=sum(k[0] == PRICE and v >= 2 for k,v in counts.items()),
                  quantity_series=sum(k[0] == QUANTITY and v >= 2 for k,v in counts.items()),
                  price_changes=sum(v for k,v in counts.items() if k[0] == "price_change"),
                  price_cells=sum(v for k,v in counts.items() if k[0] == PRICE),
                  quantity_cells=sum(v for k,v in counts.items() if k[0] == QUANTITY),
                  revenue_pairs=sum("revenue" in f for f in facts),
                  scanned_tables=count, candidate_prices=matched, held_tables=len(review),
                  revision=filing.revision, archive_sha256=filing.archive_sha256,
                  source_url="https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+receipt)
    return facts, status, review


def write(path, rows):
    columns = list(dict.fromkeys(key for row in rows for key in row))
    with path.open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--catalog", type=Path, default=Path("landing/q31"))
    ap.add_argument("--archive", action="append", required=True, type=Path)
    ap.add_argument("--candidates", type=Path)
    ap.add_argument("--out", required=True, type=Path)
    args = ap.parse_args()
    if args.out.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        ap.error("use a private output directory outside the repository")
    candidates = set()
    if args.candidates:
        with args.candidates.open(encoding="utf-8-sig", newline="") as fp:
            candidates = {(r["receipt"], r["section"], r["table"])
                          for r in csv.DictReader(fp) if "selling_price" in r["kinds"]}
    facts, statuses, reviews = [], [], []
    for p in sorted(args.catalog.glob("??????.json")):
        issuer = json.loads(p.read_text(encoding="utf-8"))
        if issuer["code"] != p.stem or not re.fullmatch(r"\d{14}", issuer["receipt"]):
            raise ValueError(p.name)
        rows, status, review = collect(issuer, args.archive, candidates)
        facts.extend(rows)
        statuses.append(status)
        reviews.extend(review)
    if len(statuses) != 200 or len({r["receipt"] for r in statuses}) != len(statuses):
        raise ValueError("expected 200 distinct filings")
    args.out.mkdir(parents=True, exist_ok=True)
    write(args.out / "facts.csv", facts)
    write(args.out / "status.csv", statuses)
    write(args.out / "review.csv", reviews)
    print(len(statuses), Counter(f["metric"] for f in facts), len(reviews))


if __name__ == "__main__":
    main()

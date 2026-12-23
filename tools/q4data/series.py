"""Issuer-reviewed series and conservative candidate discovery."""
from decimal import Decimal
import re

from dart_tables import (
    MONEY, Table, amount, annual_columns, cell_fact, clean, compact, prior_year,
    report_period, section_tables, selected_sections,
)

ORION_PRICES = {"포카칩", "초코파이", "예감", "고소미"}
SAMSUNG_PRODUCTS = ("TV, 모니터 등", "스마트폰 등", "메모리", "디스플레이 패널", "연결 합계")
SAMSUNG_BUSINESSES = ("DX", "DS", "SDC", "Harman")
AS_REPORTED = "reported_issuer_average_mix_inclusive"
CFS_EXTERNAL = "CFS:external"
RAW_DISTANCE = "reported_revenue_transport_distance"
MONEY_RE = r"(십억원|백만원|천원|억원|원)"
UNIT_PRICE_PRODUCTS = {
    "003670": ("KRW/t", {"내화물", "생석회"}),
    "023000": ("KRW/t", {"스프링제품", "소재가공제품"}),
    "198440": ("KRW/t", {"시멘트"}),
    "263770": ("KRW/kg", {"스테인리스강관"}),
    "079980": ("KRW/kg", {"단섬유(SF)", "장섬유(FY,산업자재소재)"}),
}


def note_facts(filing, table):
    flat = [cell for row in table.rows for cell in row]
    period = report_period(filing, table.caption)
    unit = re.search(r"단위\s*:\s*" + MONEY_RE, table.caption)
    if not (period and unit):
        return
    if filing.code == "005930" and "주요 제품별 매출액에 대한 기술" in flat:
        yield from samsung_product(filing, table, period, unit[1])
    if filing.code == "005930" and "보고부문에 대한 기술" in flat:
        yield from samsung_segments(filing, table, period, unit[1])
    if filing.code == "271560" and "외부 고객과의 계약에서 생기는 수익" in flat and "제과, 보고부문" in flat:
        yield from orion_segment(filing, table, period, unit[1])
    if filing.code == "035420" and "네이버 플랫폼" in flat and "글로벌 도전" in flat:
        yield from naver_segments(filing, table, period, unit[1])
    if "비용의 성격별 분류" in table.caption:
        yield from cost_facts(filing, table, period, unit[1])


def with_number(filing, table, product, metric, row, col, raw_unit, period, scope, kind, basis):
    if len(table.grid[row]) <= col:
        return None
    raw = table.grid[row][col][0]
    value = amount(raw)
    if value is None:
        return None
    scale = MONEY.get(raw_unit, 1)
    return cell_fact(filing, table, product, metric, "KRW" if raw_unit in MONEY else raw_unit,
                     value * scale, row, col, scope=scope, evidence_kind=kind, raw_unit=raw_unit,
                     period=period, basis=basis)


def samsung_product(filing, table, period, unit):
    for row, values in enumerate(table.rows):
        if not values or values[0] != "매출액":
            continue
        comparative = len(values) == 11
        if len(values) != 6 and not comparative:
            return
        columns = range(2, 11, 2) if comparative else range(1, 6)
        for product, col in zip(SAMSUNG_PRODUCTS, columns):
            yield with_number(filing, table, product, "revenue", row, col, unit, period,
                              CFS_EXTERNAL, "reported_product_revenue", "제품과 용역")


def samsung_segments(filing, table, period, unit):
    measures = {"매출액": "revenue", "영업이익": "operating_income", "감가상각비": "depreciation",
                "무형자산상각비": "amortization"}
    for row, values in enumerate(table.rows):
        if not values or values[0] not in measures:
            continue
        multiple = 1 if filing.term == "FY" or len(values) < 11 else 2
        for product, col in zip((*SAMSUNG_BUSINESSES, "내부거래 조정", "연결 합계"),
                                (*range(multiple, 5*multiple, multiple), len(values)-1-multiple, len(values)-1)):
            if product == "내부거래 조정" and measures[values[0]] != "revenue":
                continue
            scope = CFS_EXTERNAL if product == "연결 합계" else "CFS:segment reported with reconciliation"
            yield with_number(filing, table, product, measures[values[0]], row, col, unit, period,
                              scope, "reported_segment_result", "영업부문")


def orion_segment(filing, table, period, unit):
    export = {"외부 고객과의 계약에서 생기는 수익": ("revenue", [(1, "제과", CFS_EXTERNAL), (3, "연결 합계", CFS_EXTERNAL)]),
              "수익(매출액)": ("revenue", [(1, "제과", "CFS:segment gross"), (2, "내부거래 조정", "CFS:segment gross")]),
              "수익": ("revenue", [(1, "제과", "CFS:segment gross"), (2, "내부거래 조정", "CFS:segment gross")]),
              "영업이익(손실)": ("operating_income", [(1, "제과", "CFS:segment before adjustments"),
                                                    (3, "연결 합계", CFS_EXTERNAL)]),
              "감가상각비와 상각비": ("depreciation_and_amortization", [(3, "연결 합계", CFS_EXTERNAL)])}
    for row, values in enumerate(table.rows):
        if not values or values[0] not in export:
            continue
        measure, entries = export[values[0]]
        for col, product, scope in entries:
            yield with_number(filing, table, product, measure, row, col, unit, period, scope,
                              "reported_segment_result", "영업부문의 영업손익")


def naver_segments(filing, table, period, unit):
    for row, cells in enumerate(table.grid):
        values = [value for value, _ in cells]
        if len(values) < 4 or values[2] not in {"네이버 플랫폼", "파이낸셜 플랫폼", "글로벌 도전", "부문 합계"}:
            continue
        product = "연결 합계" if values[2] == "부문 합계" else values[2]
        yield with_number(filing, table, product, "revenue", row, 3, unit, period,
                          CFS_EXTERNAL, "reported_reclassified_service", "2026Q3 서비스 분류")


def cost_facts(filing, table, period, unit):
    measures = {"감가상각비": "depreciation", "무형자산상각비": "amortization",
                "감가상각비와상각비": "depreciation_and_amortization",
                "매출원가": "cogs", "판매비와관리비": "sga"}
    for row, values in enumerate(table.rows):
        if len(values) < 2 or (measure := measures.get(compact(values[0]))) is None:
            continue
        # Interim one-column costs lack a usable period unless explicitly marked.
        cols = [i for i in range(1, len(values)) if any(
            i < len(header) and compact(header[i]) in {"누적", "누적금액"} for header in table.rows[:row]
        )]
        if not cols and len(values) == 2:
            cols = [1]
        if len(cols) == 1:
            yield with_number(filing, table, "연결 합계", measure, row, cols[0], unit, period,
                              CFS_EXTERNAL, "reported_expense_by_nature", "비용의 성격별 분류")


def relative_samsung(filing, title, heading):
    keys = (("TV", r"TV의 평균 판매가격은"), ("스마트폰", r"스마트폰\s*은"),
            ("스마트폰 등 (HHP)", r"HHP\s*는"),
            ("메모리", r"메모리 평균 판매가격은"), ("디스플레이 패널", r"스마트폰용 OLED 패널\)?은"),
            ("디지털 콕핏", r"디지털 콕핏의 평균 판매가격은"))
    p_nodes = title.getparent().xpath("./P")
    for index, node in enumerate(p_nodes, 1):
        sentence = clean(node)
        if "평균 판매가격" not in sentence or not re.search(r"전년|전기", sentence):
            continue
        for product, prefix in keys:
            match = re.search(prefix + r"(.{0,85}?)약\s*(\d+(?:\.\d+)?)\s*%\s*(상승|하락)", sentence)
            if not match or "%" in match[1] or re.search(r"스마트폰은|패널은|메모리 평균|콕핏의 평균", match[1]):
                continue
            value = Decimal(match[2]) * (-1 if match[3] == "하락" else 1)
            table = Table(heading, title.get("ATOCID", ""), f"P{index}", "주요 제품 등의 가격 변동 현황",
                          ((match[0],),), (((match[0], 1),),))
            yield cell_fact(filing, table, product, "price_change", "percent", value, 0, 0,
                            scope="issuer product average, geography and mix not disaggregated",
                            evidence_kind="reported_approximate_change", raw_unit="%",
                            basis="FY versus prior FY average" if filing.term == "FY" else "interim versus prior FY average",
                            comparator=prior_year(filing.period_end) if filing.term == "FY" else
                            filing.period_start.replace(year=filing.period_start.year-1, month=12, day=31))


def reviewed_prices(filing, table, row, col, period):
    values = [value for value, _ in table.grid[row]]
    prefix = [compact(value) for value in values[:col]]
    raw = values[col]
    value = amount(raw)
    context = compact(table.caption + " " + " ".join(table.rows[0]))
    known = {p: p for p in ORION_PRICES}
    unit, product, scope, basis, raw_unit = None, None, None, None, None
    if filing.code == "271560" and "원/kg" in table.caption and prefix and prefix[0] in known and "내수" in prefix:
        unit, product, scope, basis = "KRW/kg", known[prefix[0]], "OFS:Korea domestic", "brand net sales per kg"
    if filing.code in {"003490", "272450"} and table.index == (2 if filing.code == "003490" else 4):
        if len(prefix) >= 2 and prefix[0] in {"여객", "화물"} and prefix[1].startswith(("국내선", "국제선")):
            unit = "KRW/person" if prefix[0] == "여객" else "KRW/kg"
            product = f"{prefix[0]} {'국내선' if '국내선' in prefix[1] else '국제선'}"
            scope = "OFS:carrier service"
            basis = "service revenue / passengers or cargo kg" if filing.code == "003490" else "passenger revenue / passengers"
            if filing.code == "272450" and "천원/명" in context and value is not None:
                raw_unit, value = "천원/명", value * 1000
            if filing.code == "003490" and value is None and "(USD/" in prefix[1]:
                pair = re.fullmatch(r"([\d,]+)\s*\([\d.]+\)", raw)
                if pair and ("(원/명)" in prefix[1] or "(원/kg)" in prefix[1]):
                    raw_unit = "원/명 (+USD/명)" if prefix[0] == "여객" else "원/kg (+USD/kg)"
                    value = amount(pair[1])
    if filing.code == "002960" and prefix and prefix[0] in {"윤활유", "그리스"} and "가격" in table.caption:
        if len(prefix) >= 2 and prefix[1] in {"국내", "수출"}:
            unit = "KRW/L" if prefix[0] == "윤활유" else "KRW/kg"
            product = f"{prefix[0]} {prefix[1]}"
            scope, basis = "issuer manufactured product", "product price as disclosed"
    if filing.code == "010130" and table.index == 4 and len(prefix) >= 2:
        label = re.fullmatch(r"(아연|연|금|은|동)\(/(MT|KG)\)", prefix[0])
        if label and prefix[1] in {"수출", "내수"}:
            unit = "KRW/t" if label[2] == "MT" else "KRW/kg"
            product = f"{label[1]} {prefix[1]}"
            scope, basis = "OFS:Korea Zinc primary entity", "reported product sale unit price"
    if filing.code in UNIT_PRICE_PRODUCTS and prefix and "가격변동" in context:
        mapped_unit, labels = UNIT_PRICE_PRODUCTS[filing.code]
        if prefix[0] in labels and (("원/톤" if mapped_unit == "KRW/t" else "원/kg") in context):
            unit, product = mapped_unit, prefix[0]
            scope, basis = "issuer business table, represented product", "reported product sale unit price"
    if filing.code == "006910" and prefix and "가격변동" in context:
        match = re.fullmatch(r"([\d,]+)원/kg", compact(raw))
        if match and prefix[0] in {"철탑", "관형지지물", "철강구조물"}:
            unit, product, value = "KRW/kg", prefix[0], amount(match[1])
            scope, basis = "issuer business table, represented product", "reported product sale unit price"
    if filing.code == "183190" and len(prefix) >= 2 and "아세아시멘트" in context and "가격변동" in context:
        dimension = {"시멘트(톤)": "KRW/t", "레미콘(㎥)": "KRW/m3"}.get(prefix[0])
        if dimension and prefix[1] in {"내수", "수출"}:
            unit, product = dimension, f"{prefix[0]} {prefix[1]}"
            scope, basis = "issuer primary entity, product and region", "reported product sale unit price"
    if filing.code == "028260" and len(prefix) >= 3 and "트레이딩" in context and "가격변동" in context:
        dimension = {"USD/MT": "USD/t", "USD/TON": "USD/t"}.get(prefix[2].upper())
        if prefix[0] == "상사" and dimension:
            unit, product = dimension, prefix[1]
            scope, basis = "issuer trading division", "reported commodity sale unit price"
    if filing.code == "011200" and len(prefix) >= 2 and "가격변동" in compact(table.caption):
        match = re.fullmatch(r"(컨테이너|벌크)부문\(USD/(TEU|MT|CBM)\)", prefix[0])
        if match and "운송" in prefix[1]:
            unit = {"TEU": "USD/TEU", "MT": "USD/t", "CBM": "USD/m3"}[match[2]]
            product = f"{match[1]} 운송" + (" (체적)" if match[2] == "CBM" else "")
            scope, basis = "issuer transport service", "freight revenue / transport quantity"
    if product and value is not None:
        yield cell_fact(filing, table, product, "price", unit, value, row, col, scope=scope,
                        evidence_kind=AS_REPORTED, raw_unit=raw_unit or unit, period=period, basis=basis)


def airline_rows(filing, table, header_row, periods):
    if filing.code not in {"003490", "272450"}:
        return
    # Explicitly distinguish paid transport distance from offered seat capacity.
    if filing.code == "003490" and table.index != 37:
        return
    child = tuple(v for v, _ in table.grid[header_row + 1])
    if "수송" not in child or "금액" not in child or "공급수량" in child:
        return
    for row in range(header_row+2, len(table.grid)):
        values = [v for v, _ in table.grid[row]]
        if len(values) < 2:
            continue
        item = {"1.여객": "여객 합계", "국내선": "여객 국내선", "국제선": "여객 국제선",
                "2.화물": "화물 합계"}.get(compact(values[1]))
        if item is None:
            continue
        for col, period in periods.items():
            if col >= len(child):
                continue
            if child[col] == "수송" and (value := amount(values[col])) is not None:
                unit = "t-km" if item.startswith("화물") else "person-km"
                yield cell_fact(filing, table, item, "transport_distance", unit, value * 1000000,
                                row, col, raw_unit="million " + unit, scope="OFS:carrier service",
                                evidence_kind=RAW_DISTANCE, period=period, basis="paid transport distance")
            elif child[col] == "금액":
                yield with_number(filing, table, item, "revenue", row, col, "백만원", period,
                                  "OFS:carrier service", "reported_service_revenue", "paid transport")


def hmm_rows(filing, table, header_row, periods):
    if filing.code != "011200" or len(table.grid) <= header_row + 1:
        return
    child = [compact(value) for value, _ in table.grid[header_row+1]]
    if "생산실적" not in child or "생산능력" not in child:
        return
    for row in range(header_row+2, len(table.grid)):
        cells = table.grid[row]
        if not cells:
            continue
        match = re.fullmatch(r"(컨테이너|벌크)부문\((TEU|MT)\)", compact(cells[0][0]))
        if not match:
            continue
        for col, period in periods.items():
            if col >= len(cells) or col >= len(child) or child[col] != "생산실적":
                continue
            unit = {"MT": "t", "TEU": "TEU"}[match[2]]
            yield cell_fact(filing, table, f"{match[1]} 운송", "volume", unit, amount(cells[col][0]), row, col,
                            scope="issuer transport service", evidence_kind="reported_transport_volume",
                            raw_unit=match[2], period=period, basis="actual carried cargo, not capacity")


def named_revenue(filing, table, header_row, periods, section_kind):
    if filing.code not in {"011200", "272450", "198440"}:
        return
    for row in range(header_row+1, len(table.grid)):
        values = [compact(value) for value, _ in table.grid[row]]
        if not values:
            continue
        if filing.code == "011200" and section_kind == "sales" and values[0] in {"컨테이너", "벌크"}:
            product, scope = f"{values[0]} 운송", CFS_EXTERNAL
        elif filing.code == "272450" and section_kind == "sales" and values[:3] == ["항공사업", "항공운송", "여객"] and len(values) > 3 and values[3] in {"국내", "국제"}:
            product, scope = f"여객 {values[3]}선", "OFS:carrier service"
        elif filing.code == "198440" and section_kind == "products" and values[:3] == ["시멘트", "제품,상품", "시멘트"]:
            product, scope = "시멘트", "issuer business table, represented product"
        else:
            continue
        for col, period in periods.items():
            header = table.grid[header_row+1]
            if filing.code == "198440" and (col >= len(header) or header[col][0] != "매출액"):
                continue
            yield with_number(filing, table, product, "revenue", row, col, "백만원", period,
                              scope, "reported_product_revenue", "product sales table")


def business_facts(filing, table, section_kind):
    header_row, periods = annual_columns(filing, table.grid)
    if header_row is None:
        return
    if section_kind == "products":
        for row in range(header_row+1, len(table.grid)):
            for col, period in periods.items():
                if col < len(table.grid[row]):
                    yield from reviewed_prices(filing, table, row, col, period)
    if section_kind == "production":
        yield from airline_rows(filing, table, header_row, periods)
        yield from hmm_rows(filing, table, header_row, periods)
    if section_kind in {"products", "sales"}:
        yield from named_revenue(filing, table, header_row, periods, section_kind)


def candidate(filing, table, section_kind):
    """Surface candidates for review without admitting values to calibration."""
    title = compact(table.caption)
    header_row, periods = annual_columns(filing, table.grid)
    head = compact(" ".join(value for row in table.rows[:2] for value in row))
    labels = []
    if section_kind == "products" and ("가격변동" in title or "판매단가" in title):
        labels.append("selling_price")
    if section_kind == "production" and ("가격변동" in title or "원재료가격" in title):
        labels.append("input_cost")
    if section_kind == "production" and ("생산실적" in title or "생산량" in title):
        labels.append("production")
    if section_kind == "sales" and ("판매량" in head or "판매수량" in head or "판매실적" in title):
        labels.append("potential_sales_volume")
    if section_kind in {"products", "sales"} and ("매출액" in head or "매출실적" in title):
        labels.append("revenue")
    if not labels or not periods:
        return None
    return dict(code=filing.code, receipt=filing.receipt, filed_date=filing.filed_date,
                source_url="https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + filing.receipt,
                archive_sha256=filing.archive_sha256, member=filing.member,
                section=table.section, anchor=table.anchor, table=table.index, caption=table.caption,
                kinds="|".join(labels), period_header_row=header_row+1,
                period_columns="|".join(f"{col+1}:{period[1]}" for col, period in periods.items()),
                header=" | ".join(value for row in table.rows[:2] for value in row)[:300],
                sample_labels=" | ".join(" ".join(row[:2]) for row in table.rows[header_row+1:header_row+4])[:180])


def extract(filing, doc, include_candidates=True):
    facts, candidates = [], []
    for title, heading in selected_sections(doc):
        kind = "notes" if "주석" in heading else ("products" if re.search(r"주요\s*제품", heading)
                                                   else ("sales" if "수주" in heading else "production"))
        if kind == "notes" and filing.code not in {"005930", "271560", "035420"}:
            continue
        if kind == "products" and filing.code == "005930":
            facts.extend(relative_samsung(filing, title, heading))
        for table in section_tables(title, heading, notes=(kind == "notes")):
            if kind == "notes":
                facts.extend(x for x in note_facts(filing, table) if x)
            else:
                facts.extend(x for x in business_facts(filing, table, kind) if x)
                if include_candidates and (entry := candidate(filing, table, kind)):
                    candidates.append(entry)
    return facts, candidates

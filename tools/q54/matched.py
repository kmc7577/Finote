"""Rebuild reviewed issuer-level 24-month scenarios from private DART extracts."""
import csv
import gzip
import json
from collections import defaultdict
from pathlib import Path
from sys import argv

from lxml import html


def read_csv(path):
    with path.open(encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def facts(old, history, codes):
    result = defaultdict(dict)
    refs = defaultdict(set)
    # Retrospective comparisons as of the data cutoff. The latest annual
    # comparative wins, including the switch from KRW thousand to KRW at Jin Air.
    rows = read_csv(old / "public-priority/public-calibration.csv")
    for code in codes:
        row = json.loads((history / f"{code}.json").read_text())
        assert row["status"] == "ok" and row["filing"][3] == "2022-12"
        rows.extend(row["facts"])
    rows.extend(read_csv(old / "calibration.csv"))
    for r in rows:
        c = r["code"]
        if c not in codes or r["period_kind"] != "FY" or r["filed_date"] > "2026-12-22":
            continue
        y = int(r["period_end"][:4])
        if r["metric"] not in ("price", "revenue", "volume"):
            continue
        k = (c, r["product"], r["metric"], r["unit"])
        result[k][y] = float(r["value"])
        refs[c].add(r["receipt"])
    return result, refs


def table(history, receipt, number, kind="products"):
    payload = gzip.decompress((history / "sections" / f"{receipt}-{kind}.html.gz").read_bytes())
    doc = html.fromstring(payload.decode())
    rows = doc.xpath("//table")[number - 1].xpath(".//tr")
    return [["".join(x.text_content().split()) for x in row.xpath("./th|./td")] for row in rows]


def triple(row, first, stride=1):
    return {first-i: int(row[-stride*(3-i)].replace(",", "")) for i in range(3)}


def combine(levels):
    return [dict(start=str(y-2), end=str(y), rate=levels[y]/levels[y-2]-1)
            for y in sorted(levels) if y-2 in levels]


def weighted(rows, weights):
    """Replay historical price or quantity moves using the current revenue mix."""
    assert len(rows) == len(weights) and min(weights) > 0
    series = [{m["end"]: m["rate"] for m in combine(row)} for row in rows]
    return [dict(start=str(int(y)-2), end=y,
                 rate=sum(w*s[y] for s, w in zip(series, weights))/sum(weights))
            for y in sorted(set.intersection(*(set(s) for s in series)))]


def implied(revenue, price):
    return {y: revenue[y]/price[y] for y in revenue.keys() & price.keys()}


def load_questions(code, landing):
    study = json.loads((landing / "lib/study-catalog.json").read_text()).get(code, {}).get("focus")
    catalog = json.loads((landing / "lib/q4-catalog.json").read_text())
    key = (study or catalog[code])["digest"]
    path = landing / "out/engine" / ("studies" if study else "products")
    p = json.loads((path / f"{code}-{key}.json").read_text())
    assert (p["period"], p["target_period"]) == ("2025년 연간", "2027년 연간")
    return {q["id"]: q for q in p["questions"] if q["active"]}


def run(old, out, parsed, landing):
    history = out / "history"
    codes = "003490 272450 010130 002960 011200 079980 023000 003670 183190 198440 006910 263770".split()
    data, refs = facts(old, history, codes)
    catalog = {c: load_questions(c, landing) for c in codes}
    selected, checks = {}, {}

    def get(c, item, unit, metric="price"):
        values = data[c, item, metric, unit]
        assert values and min(values.values()) > 0, (c, item, metric, unit)
        return values

    def put(c, qid, moves, why, limit, *, volume=False, short=False, receipts=None, section="Ⅱ.2 주요 제품 및 서비스"):
        q = catalog[c][qid]
        assert q["axis"] == ("quantity" if volume else "price")
        assert qid not in selected and qid not in checks and moves
        assert all(int(m["end"])-int(m["start"]) == 2 and m["rate"] > -1 for m in moves)
        sources = "·".join(sorted(receipts or refs[c]))
        record = dict(moves=moves, why=why, limit=limit, source=f"DART 사업보고서 {section} ({sources})")
        (checks if short or len(moves) < 3 else selected)[qid] = record

    def section(receipt, key="매출"):
        return "".join(json.loads((parsed / f"{receipt}.json").read_text())["sections"][key].split())

    # Passenger fares are mix-inclusive, even within each of the two routes.
    for c, qid, name in [("003490", "003490-Q02", "대한항공"), ("272450", "272450-passenger-price", "진에어")]:
        prices = [get(c, "여객 "+route, "KRW/person") for route in ("국내선", "국제선")]
        sales = [get(c, "여객 "+route, "KRW", "revenue") for route in ("국내선", "국제선")]
        weights = [s[2025] for s in sales]
        assert abs(sum(weights)-catalog[c][qid]["base_won"]) < 20_000_000
        put(c, qid, weighted(prices, weights),
            f"{name} 국내선과 국제선에서 한 명에게 받은 평균 요금이 2년간 얼마나 바뀌었는지 2025년 여객 매출 비중으로 합쳤어요.",
            "노선 안에서도 거리와 좌석 구성이 달라져 같은 항공권의 가격과 차이가 나요. 코로나19 시기 변동이 커요.",
            section="Ⅱ.2 여객 운임 및 여객 매출")
        if c == "272450":
            for receipt, year in [("20220315000693", 2021), ("20230314000645", 2022)]:
                t = table(history, receipt, 2)
                for i, tag in enumerate(("국내", "국제")):
                    assert tag in t[2+i]
                    sales[i].update({y: v*10**6 for y, v in triple(t[2+i], year, 2).items()})
            counts = [implied(s, p) for s, p in zip(sales, prices)]
            total = {y: counts[0][y]+counts[1][y] for y in counts[0].keys() & counts[1].keys()}
            assert round(total[2025]) in (11242930, 11242931, 11242932)
            put(c, "272450-passenger-buyers-total", combine(total),
                "진에어 국내선·국제선 여객 매출을 각각 한 명당 평균 요금으로 나눈 뒤 합쳐 총 탑승 횟수의 2년 변화를 추정했어요.",
                "2022년까지 요금은 천 원 단위이고 여객 수익 분류도 일부 달라요. 코로나19 시기 운항 중단과 재개가 크게 반영돼요.", volume=True)
    # Korea Zinc's early parent tables use MT and kg. Check their term numbers.
    c = "010130"
    metal = [("아연", "아연", [1122790, 1431321]), ("연", "납", [386521, 906536]),
             ("금", "금", [1662503, 287942]), ("은", "은", [139117, 3338523])]
    latest = section("20260813001726")
    for i, (item, label, weights) in enumerate(metal):
        unit = "KRW/t" if i < 2 else "KRW/kg"
        qid = f"010130-B28-{2*i+2}"
        assert sum(weights)*10**6 == catalog[c][qid]["base_won"]
        assert all(f"{v:,}" in latest for v in weights)
        prices = [get(c, item+" "+r, unit) for r in ("내수", "수출")]
        for receipt, year in [("20220315001010", 2021), ("20260813001663", 2022)]:
            t = table(history, receipt, 4)
            assert f"제{year-1973}기" in t[0] and t[1+2*i][0].startswith(item+"(")
            for j in range(2):
                row = t[1+2*i+j]
                for offset, raw in enumerate(row[-3:]):
                    if raw != "-":
                        prices[j].setdefault(year-offset, int(raw.replace(",", "")))
        if item == "금":  # the export line has no trade for FY2019 or FY2024
            moves = combine(prices[0])
            why = "고려아연 본사가 2025년 금 매출의 85%를 올린 국내 시장에서 금 1kg당 받은 값의 2년 변화를 썼어요."
            limit = "수출 가격이 없는 해가 있어 국내 가격으로 대표했어요. 수출 계약에 따라 달라져요."
        else:
            moves = weighted(prices, weights)
            why = f"고려아연 본사의 {label} 판매가격을 같은 무게로 비교하고 2년 변화율을 2025년 내수·수출 매출 비중으로 합쳤어요."
            limit = "금속 등급과 계약 조건, 환율이 섞인 평균이에요. 내수와 수출 비중이 바뀌면 달라져요."
        put(c, qid, moves, why, limit, section="Ⅱ.2 지배회사 가격, Ⅱ.4 매출실적",
            receipts=["20220315001010", "20260813001663", "20260813001726"])
    # Actual cargo carried. The adjacent capacity and CBM rows are not tonnes.
    c = "011200"
    t = table(history, "20230714000061", 4)
    assert "제47기" in t[0] and "3,679,181" in t[1] and "26,822,059" in t[2]
    for i, (item, unit, qid, price_id, label) in enumerate([
            ("컨테이너 운송", "TEU", "011200-A28-01-total", "q21-011200-container-price", "표준 크기로 환산한 컨테이너"),
            ("벌크 운송", "t", "q21-011200-bulk-volume", "q21-011200-bulk-price", "무게로 운임을 매기는 벌크 화물")]):
        vol = triple(t[i+1], 2022) | get(c, item, unit, "volume")
        put(c, qid, combine(vol), f"HMM이 실제로 나른 물량을 {label} 기준으로 2년 간격으로 비교했어요.",
            "컨테이너 크기가 달라지면 실제 개수와 차이가 나요." if not i else "부피로 요금을 매기는 짐은 따로 더하지 않았어요. 화물 구성이 바뀌면 달라져요.",
            volume=True, section="2022년 Ⅱ.2 운송 실적, 2025년 Ⅱ.3 운송 실적")
        put(c, price_id, combine(get(c, item, "USD/"+unit)),
            f"HMM의 달러 평균 운임이 2년간 얼마나 바뀌었는지 {label} 기준으로 비교했어요.",
            "환율이 그대로라는 가정이에요. 노선과 짐의 구성, 코로나19 시기 운임 급등락이 섞여 있어요.")

    c = "002960"
    # Separate KRW/L from KRW/kg throughout. Products represent 85% of the
    # question base. Mixed purchased goods have no consistent physical unit.
    amounts = [(88145, 76866, 66373), (187671, 186954, 190136),
               (1934, 3210, 2096), (14139, 14794, 16217)]
    latest = section("20260319000588")
    t = table(history, "20230323000970", 2, "sales")
    assert "윤활유" in t[1] and "그리스" in t[4]
    prices, volumes, weights = [], [], []
    for i, (item, unit) in enumerate([("윤활유", "KRW/L"), ("그리스", "KRW/kg")]):
        for j, region in enumerate(("수출", "국내")):
            values = amounts[2*i+j]
            assert "".join(f"{v:,}" for v in values) in latest
            revenue = triple(t[1+3*i+j], 2022) | dict(zip((2025, 2024, 2023), values))
            p = get(c, f"{item} {region}", unit)
            prices.append(p)
            volumes.append(implied(revenue, p))
            weights.append(values[0])
    assert sum(weights) == 291889
    for qid, levels, description, is_volume in [
            ("002960-B28-1-total", volumes, "제품별 매출을 평균 가격으로 나눠 판매량을 추정했어요.", True),
            ("002960-lube-price", prices, "윤활유 1L와 그리스 1kg을 팔고 받은 평균 가격을 봤어요.", False)]:
        put(c, qid, weighted(levels, weights),
            description+" 국내·수출별 2년 변화율을 2025년 제품 매출 비중으로 합쳤어요.",
            "한국쉘석유가 직접 만든 제품으로 전체를 대표했어요. 사서 파는 상품이나 제품 종류별 비중이 바뀌면 달라져요.",
            volume=is_volume, section="Ⅱ.2 가격, Ⅱ.4 국내·수출별 매출실적")

    for c, qid, item, unit, description, limit in [
            ("003670", "003670-B28-2", "내화물", "KRW/t", "포스코퓨처엠 내화물 1톤당 운임 포함 판매가격",
             "신내화제품을 제외한 평균으로 내화재 판매를 대표해요. 운송 거리와 구성이 달라질 수 있어요."),
            ("003670", "003670-B28-4", "생석회", "KRW/t", "포스코퓨처엠 생석회 1톤당 운임 포함 판매가격",
             "생석회로 화학제품 판매를 대표해요. 운송 거리와 다른 제품의 가격에 따라 달라져요."),
            ("006910", "006910-Y29-4", "철탑", "KRW/kg", "보성파워텍 철탑 1kg당 평균 납품 가격",
             "같은 무게의 철탑을 기준으로 봤어요. 설계와 납품 조건에 따라 한 기 가격이 달라져요."),
            ("079980", "079980-polyester-price", "단섬유(SF)", "KRW/kg", "휴비스의 주요 소재인 폴리에스터 단섬유 1kg당 평균 판매가격",
             "단섬유로 전체를 대표해요. 장섬유와 중국 법인에서 판 소재는 가격이 다르게 움직일 수 있어요."),
            ("183190", "183190-Q02", "시멘트(톤) 내수", "KRW/t", "아세아시멘트 본사의 국내 시멘트 1톤당 평균 가격",
             "국내 본사 가격으로 시멘트 사업을 대표해요. 한라시멘트의 평균 가격과는 차이가 있어요."),
            ("183190", "183190-Q04", "레미콘(㎥) 내수", "KRW/m3", "아세아시멘트 본사의 국내 레미콘 1㎥당 평균 가격",
             "본사 가격으로 레미콘 사업을 대표해요. 납품 지역과 규격에 따라 달라져요."),
            ("198440", "q21-198440-cement-price", "시멘트", "KRW/t", "강동씨앤엘 시멘트 1톤당 평균 판매가격",
             "포장 시멘트와 미포장 시멘트를 판 비중에 따라 같은 제품의 가격과 차이가 나요."),
            ("263770", "263770-Q02", "스테인리스강관", "KRW/kg", "유에스티 일반 스테인리스 강관 1kg당 평균 가격",
             "굵기와 두께가 다른 제품이 섞여 있어요. 2020년 가격이 없어 비교 기간이 짧아요.")]:
        prices = get(c, item, unit)
        put(c, qid, combine(prices), description+"을 2년 간격으로 비교했어요.", limit)

    c = "198440"
    tonnes = implied(get(c, "시멘트", "KRW", "revenue"), get(c, "시멘트", "KRW/t"))
    put(c, "q21-198440-cement-volume", combine(tonnes),
        "강동씨앤엘 시멘트 매출을 1톤당 평균 판매가격으로 나눠 2년간 판매량이 얼마나 바뀌었는지 추정했어요.",
        "매출과 평균 가격이 반올림됐어요. 최근 판매가 크게 줄어든 기간이 포함돼요.", volume=True)

    c = "023000"
    # Use the same sales table for both factors. The FY22 product table
    # ambiguously prints FY21 as 1,418.956 and 145.595.
    t = table(history, "20230314000085", 2, "sales")
    latest = section("20260316001210")
    assert "중량금액" in latest and "중량" in t[1]
    recent = [
        [51027, 66590, 42342, 56688, 34498, 51488],
        [41210, 93246, 41776, 94126, 44881, 108100],
        [57632, 112766, 49122, 99689, 48850, 99714],
        [43299, 80231, 45191, 84504, 47711, 90102],
    ]
    for i, (item, key) in enumerate([("스프링제품", "springs"), ("소재가공제품", "steel")]):
        prices = get(c, item, "KRW/t")
        volume, revenue = defaultdict(int), defaultdict(int)
        for j in (2*i, 2*i+1):
            assert "".join(f"{v:,}" for v in recent[j]) in latest
            assert ("수출" if j % 2 == 0 else "내수") in t[2+j]
            old_cells = [int(v.replace(",", "")) for v in t[2+j][-6:]]
            for end, cells in [(2022, old_cells), (2025, recent[j])]:
                for n in range(3):
                    volume[end-n] += cells[n*2]
                    revenue[end-n] += cells[n*2+1]*10**6
        asp = {y: revenue[y]/volume[y] for y in volume}
        for y, v in asp.items():
            if (i, y) != (0, 2021):
                assert abs(v-prices[y]) < 35  # rounding of tonnes and KRW million
        label = "자동차 스프링" if not i else "가공 철강"
        put(c, f"q21-023000-{key}-volume", combine(volume),
            f"삼원강재가 국내외에 판 {label}의 무게를 합쳐 2년 간격으로 비교했어요.",
            "부품 크기가 달라지면 판매 개수와 총무게가 다르게 움직여요.", volume=True,
            section="Ⅱ.4 제품별 내수·수출 매출실적")
        put(c, f"q21-023000-{key}-price", combine(asp),
            f"삼원강재 {label}의 국내외 매출을 판매 무게로 나눠 1톤당 평균 가격의 2년 변화를 봤어요.",
            "규격별 판매 비중이나 수출 비중이 바뀌면 같은 제품의 가격과 달라요.",
            section="Ⅱ.4 제품별 내수·수출 매출실적")

    # One-move cross-checks. Missing regional revenue prevents an honest earlier estimate.
    c = "010130"
    for i, (item, label, weights) in enumerate(metal):
        unit = "KRW/t" if i < 2 else "KRW/kg"
        p = [get(c, item+" "+r, unit) for r in ("내수", "수출")]
        previous = [(765466, 1694343), (361545, 939137), (533654, 222033), (29919, 1894258)][i]
        assert all(f"{v:,}" in section("20260813001726") for v in previous)
        vol = {year: sum(v*10**6/s[year] for v, s in zip(values, p))
               for year, values in [(2023, previous), (2025, weights)]}
        put(c, f"010130-B28-{2*i+1}", combine(vol),
            f"본사의 {label} 매출을 내수·수출로 나눠 각각 평균 판매가격으로 나눈 뒤 합쳤어요.",
            "지역별로 대응하는 2년 비교가 한 번뿐이에요.", volume=True, short=True,
            receipts=["20260813001726"], section="Ⅱ.2 지배회사 가격, Ⅱ.4 매출실적")

    for name, result in [("matched", selected), ("matched-checks", checks)]:
        (out / (name+".json")).write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n")
        print(name, len(result), sum(len(r["moves"]) for r in result.values()))


if __name__ == "__main__":
    run(*(Path(arg) for arg in argv[1:]))

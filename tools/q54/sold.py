"""Q5.4 Historical sales quantities. Run from repository root with Q54 as argument.

Use Ⅱ.4 sales rows only. Ⅱ.2 prices are denominators where they describe
the same sale. Exclude Kia's unweighted market quotations, Nexen's gross
pre-elimination totals, orders, production, and unverified unit breaks.
"""
import json
import sys
from pathlib import Path

from matched import combine, implied, load_questions, table


def amount(value):
    return float(value.replace(",", ""))


def row(table_rows, n, term, tag):
    """Last three fiscal years in descending order, quantities before amounts."""
    cells = table_rows[n]
    assert tag in cells, (tag, cells)
    stride = 2 if "수량" in table_rows[1] else 1
    values = {term-i: amount(cells[-stride*(3-i)]) for i in range(3)}
    assert min(values.values()) > 0
    return values


def join(first, second):
    for year in first.keys() & second.keys():
        assert first[year] == second[year], (year, first[year], second[year])
    return first | second


def add(*parts):
    assert all(p.keys() == parts[0].keys() for p in parts)
    return {y: sum(p[y] for p in parts) for y in parts[0]}


def run(out):
    def read(name):
        return json.loads((out / name).read_text())

    current, old = read("tables.json"), read("past.json")
    matched = read("matched.json")
    sold = {}
    landing = Path("landing")

    def pair(c, receipt, num=2, end=2022):
        past_sales = table(out / "history", receipt, num, "sales")
        now_sales = [s.split("|") for s in current[c][f"Q{num}"][1:]]
        catalog = load_questions(c, landing)
        study = json.loads((landing / "lib/study-catalog.json").read_text()).get(c, {}).get("focus")
        ver = study or json.loads((landing / "lib/q4-catalog.json").read_text())[c]
        path = landing / "out/engine" / ("studies" if study else "products")
        latest = json.loads((path / f"{c}-{ver['digest']}.json").read_text())["receipt"]

        def sales(n, tag, new=None, latest_tag=None):
            return join(row(past_sales, n, end, tag),
                        row(now_sales, n if new is None else new, 2025, latest_tag or tag))

        def price(key, n, tag, new_key=None):
            earlier = [s.split("|") for s in old[c][key][1:]]
            later = [s.split("|") for s in current[c][new_key or key][1:]]
            return join(row(earlier, n, 2022, tag), row(later, n, 2025, tag))

        def put(qid, levels, why, limit, section):
            assert catalog[qid]["axis"] == "quantity" and qid not in matched and qid not in sold
            assert sorted(levels) == list(range(end-2, 2026))
            sold[qid] = dict(moves=combine(levels), why=why, limit=limit,
                             source=f"DART 사업보고서 {section} ({receipt}·{latest})")

        return sales, price, put

    sales, price, put = pair("015760", "20230525000309")
    # KRW 100 million ÷ KRW/kWh, converted to GWh. Aggregate checked
    # against FY25 metered sales in Ⅱ.7. Pumped storage excluded.
    uses = ("주택용", "일반용", "교육용", "산업용", "농사용", "가로등", "심야전력")
    electricity = {}
    for i, use in enumerate(uses, 1):
        units = implied(sales(i, use), price("P4", i, use))
        electricity[use] = {y: v*100 for y, v in units.items()}
    assert abs(add(*electricity.values())[2025] - 549417) < 11
    for index, use in [(1, "주택용"), (3, "산업용"), (5, "일반용")]:
        put(f"015760-B28-{index}", electricity[use],
            f"한국전력의 {use} 전기 판매액을 1kWh당 평균 요금으로 나눠 사용량의 2년 변화를 추정했어요.",
            "용도별 판매액과 평균 요금은 반올림된 값이라 검침량과 조금 달라요.",
            f"Ⅱ.2 {use} 원/kWh, Ⅱ.4 {use} 판매액(억원)")

    sales, price, put = pair("033100", "20230331000177")
    qty = sales(4, "합계")
    assert qty == add(sales(2, "수출"), sales(3, "내수"))
    put("033100-transformers-volume-total", qty,
        "제룡전기가 직접 만든 변압기의 국내외 판매 수량을 2년 간격으로 비교했어요.",
        "수출 물량이 크게 늘었다가 줄었어요. 규격에 따라 같은 수량을 팔아도 매출이 달라져요.",
        "Ⅱ.4 제품매출 변압기 합계 수량")

    sales, price, put = pair("357550", "20230323001562", 4)
    dental = add(sales(4, "소계"), sales(10, "소계"))
    assert dental[2025] == 13430+17460 and dental[2020] == 6885+3660
    put("357550-dental-volume", dental,
        "석경에이티가 판 치과용 소재 두 종류의 무게를 합쳐 2년 간격으로 비교했어요.",
        "유리 소재의 수출이 크게 변했어요. 두 소재의 판매 비중이 바뀌면 무게와 매출이 다르게 움직여요.",
        "Ⅱ.4 YbF3·Barium & Strontium Glass 수량(kg)")
    put("357550-processing-volume", sales(16, "소계"),
        "석경에이티가 고객에게 가공해 준 재료의 무게를 2년 간격으로 비교했어요.",
        "초기에 가공량이 적어 증가율이 컸어요. 가공 방식에 따라 같은 무게라도 받는 돈이 달라져요.",
        "Ⅱ.4 임가공 소계 수량(kg)")

    sales, price, put = pair("075180", "20230316000818", 1)
    # Manufacturer defines unit prices as revenue divided by product units.
    pieces = [implied(sales(3*i, label), price("P3", i, part))
              for i, label, part in [(1, "합계", "BrakePad"), (2, "소계", "BrakeLining"),
                                     (3, "소계", "RotorFacing")]]
    put("075180-B28-1-total", add(*pieces),
        "새론오토모티브가 판 브레이크 패드 등 세 제품의 매출을 각각 평균 가격으로 나눠 수량을 합쳤어요.",
        "평균 가격을 원 단위로 반올림했어요. 제품별 판매 비중이 바뀌면 같은 수량의 매출도 달라져요.",
        "Ⅱ.2 제품별 평균 가격, Ⅱ.4 패드·라이닝·로터페이싱 제품 매출")

    sales, price, put = pair("012280", "20230315000988")
    casting = [implied(sales(i, name), price("P4", i, name))
               for i, name in enumerate(("내수", "수출"), 1)]
    put("012280-A28-01-total", add(*casting),
        "영화금속이 만든 부품의 내수·수출 매출을 각각 1kg당 평균 가격으로 나눠 판매한 무게를 합쳤어요.",
        "재판매 상품은 뺐어요. 부품 한 개의 무게나 수출 비중이 달라지면 개수와 매출이 다르게 움직여요.",
        "Ⅱ.2 자동차부품 가중평균 가격(원/kg), Ⅱ.4 제품 매출(천원)")

    sales, price, put = pair("011780", "20230316001213")
    for i, key, item in [(1, "rubber", "합성고무"), (2, "resin", "합성수지")]:
        tonnes = implied(sales(3*i, "합계"), price("P20", i, item, "P15"))
        put(f"q21-011780-{key}-volume", tonnes,
            f"금호석유화학 본사의 {item} 매출을 1톤당 가격으로 나눠 판매량의 2년 변화를 추정했어요.",
            "공시 가격이 해당 제품군의 평균 판매가격이라고 봤어요. 제품 배합과 계약 조건이 바뀌면 추정이 달라져요.",
            f"Ⅱ.2 {item} 가격(천원/톤), Ⅱ.4 본사 제품 매출(백만원)")

    sales, price, put = pair("014830", "20230308000675")
    put("014830-B28-1-total", implied(sales(3, "합계"), price("P10", 1, "가성칼륨등")),
        "유니드 본사 매출과 가성칼륨 함량을 맞춘 1톤당 가격으로 칼륨 제품 판매량의 2년 변화를 추정했어요.",
        "본사 제품으로 사업 전체를 대표해요. 해외 법인 판매량과 내부거래 비중에 따라 달라져요.",
        "Ⅱ.2 가성칼륨 등 KOH 100% 환산 가격, Ⅱ.4 본사 화학사업부 매출")

    # Adjacent reports share 2023. Quantities match exactly, even when
    # comparative revenue categories were restated. Never pool their revenues.
    sales, price, put = pair("420570", "20240327001206", end=2023)
    cosmetic = sales(16, "소계", 19)
    assert cosmetic[2023] == 2828806 and cosmetic[2025] == 2035897
    put("q21-420570-cosmetic-buyers-total", cosmetic,
        "제이투케이바이오가 판 화장품 원료 무게를 2년 간격으로 비교했어요. 같은 2023년 수량을 두 보고서에서 확인했어요.",
        "초기 별도 수량과 이후 연결 수량을 이었어요. 2023년에 천연 소재 국내 판매가 크게 늘었고 이후 줄었어요.",
        "Ⅱ.4 화장품 소재 합계 수량(kg), 임상 서비스 제외")

    sales, price, put = pair("448280", "20240321000705", end=2023)
    credit = sales(11, "합계", 11, "소계(온실가스감축사업)")
    assert credit[2025] == 2857595+7389 and credit[2023] == 5333309
    put("q21-448280-credits-volume", credit,
        "에코아이가 감축 사업에서 판매한 배출권 수량을 2년 간격으로 비교했어요. 유럽 배출권은 뺐어요.",
        "처음 판매량이 작았고 2023년 자발적 탄소시장 배출권 판매가 급증했어요. 배출권 종류와 발급 시기에 따라 폭이 크게 달라져요.",
        "Ⅱ.4 온실가스 감축사업 제품·상품 수량, 2023년 중복 비교 확인")
    (out / "sold.json").write_text(json.dumps(sold, ensure_ascii=False, indent=2)+"\n")
    print(len(sold), sum(len(q["moves"]) for q in sold.values()))


if __name__ == "__main__":
    run(Path(sys.argv[1]))

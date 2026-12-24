"""Research-only Orion production proxy. Read local DART ZIPs, print ratios only."""
from hashlib import sha256
import json
from pathlib import Path
from statistics import quantiles
import sys
from zipfile import ZipFile

from lxml import etree

RECEIPTS = ("20210310001175", "20220323000300", "20230315001259",
            "20240313000527", "20250808000624", "20260318001320")


def number(value):
    return int(value.replace(",", ""))


def source(path, receipt, year):
    with ZipFile(path) as archive:
        raw = archive.read(receipt + ".xml")
    data = raw.decode("utf8" if "오리온".encode() in raw else "cp949").encode()
    parser = etree.XMLParser(no_network=True, resolve_entities=False, recover=True)
    doc = etree.fromstring(data, parser)
    geography, production, sales, external = [], [], [], []
    overseas, local = [], []
    for table in doc.iter("TABLE"):
        rows = [["".join("".join(c.itertext()).split()).replace("&cr;", "") for c in row]
                for row in table.iter("TR")]
        if not rows or any(not row for row in rows):
            continue
        if len(rows) == 6 and [r[0] for r in rows[2:]] == ["국내", "중국", "기타", "합계"]:
            geography.append([tuple(number(r[j]) for r in rows[2:]) for j in (1, 2)])
        if rows[0] == ["", "본사소재지국가", "중국", "기타국가", "지역합계"]:
            assert rows[1][0] == "수익(매출액)"
            geography.append(tuple(map(number, rows[1][1:])))
        if "사업소" in rows[0] and any("미폭공장" in r and "파이류" in r for r in rows):
            production.append(rows)
        if "매출유형" in rows[0] and any("Vina" in r[0] and "내수" in r for r in rows):
            sales.append(rows)
        if any("초코파이12P" in r and "Vina" in r[0] for r in rows):
            overseas.append(rows)
        if any(r[:2] == ["포카칩", "내수"] for r in rows):
            local.append(rows)
        for r in rows:
            if r[0] == "외부매출액" and len(r) == 4:
                external.append(number(r[-1]))
    assert len(geography) == len(production) == 2 and len(sales) == 1, receipt
    geo = geography[0] if year < 2024 else geography
    assert all(sum(row[:3]) == row[3] for row in geo)
    assert [row[3] for row in geo] == external[:2], (receipt, geo, external)
    # The first table describes capacity. Use the second one, actual output.
    actual = production[1]
    entities = [r for r in actual if "음식료품제조" in r]
    assert [r[-1].lower().split(",")[0] for r in entities] == ["ton", "천box"] + ["ton"] * 5
    for r, name in zip(entities, ("(주)오리온", "Vina", "OrionFoodCo", "Shanghai", "Guangzhou", "Shenyang", "Euro")):
        assert name in r[0], r
    totals = [r for r in actual if r[0] == "합계"]
    assert len(totals) == 8 and actual[1] == ["수량", "금액"] * 3
    assert any("포장재제조" in r and r[-1].lower().startswith("km") for r in actual)
    by_entity = sales[0]
    for j in range(3):
        assert str(year-j) in actual[0][4+j] and str(year-j) in by_entity[0][-3+j]

    def output(j):
        # Exclude packaging (km). Add tonnes only within the four Chinese producers.
        kr, _, vn, a, b, c, d, ru = [number(r[1 + 2*j]) for r in totals]
        return (kr, a+b+c+d, vn, ru)

    def net(name, j):
        start, = [i for i, r in enumerate(by_entity) if name in r[0]]
        row = next(i for i in range(start, len(by_entity)) if by_entity[i][0] == "매출에누리등")
        assert by_entity[row+1][0] == "합계"
        return number(by_entity[row+1][1+j])

    prices = None
    assert len(overseas) == (1 if year <= 2023 else 0)
    if 2021 <= year <= 2023:
        foreign, = overseas
        domestic, = local
        for j in range(3):
            assert str(year-j) in domestic[0][1+j] and str(year-j) in foreign[0][2+j]
        assert [r[-5] for r in foreign[1:]] == [
            "초코파이12P", "쿠스타스12P", "YTD40G", "MOGULI48G", "카스타드2P",
            "초코송이CB48G", "예감3P", "초코파이12P"]
        ratios = [number(r[-4])/number(r[-2]) for r in foreign[1:]]
        kr = [number(r[2])/number(r[4]) for r in domestic
              if r[0] in {"포카칩", "초코파이", "예감"} and r[1] == "내수"]
        assert len(kr) == 3
        prices = (kr, ratios[2:7], ratios[:2], ratios[7:])
    return (geo, [output(j) for j in range(3)],
            [(net("Vina", j), net("Euro", j)) for j in range(3)], prices)


def summary(moves):
    result = {}
    for key in ("output", "residual"):
        for sign in (1, -1):
            subset = [(m["year"], m[key]*sign) for m in moves if m[key]*sign > 0]
            disjoint = []
            for year, _ in subset:
                if not disjoint or year - disjoint[-1] >= 3:
                    disjoint.append(year)
            widths = quantiles([x for _, x in subset], n=4, method="inclusive")[::2] if len(subset) >= 3 else None
            result[key+("Up" if sign > 0 else "Down")] = dict(n=len(subset), disjoint=len(disjoint),
                                                             magnitude=widths)
    return result


def calculate(folder):
    geo, series, sources = {}, {}, []
    for year, receipt in enumerate(RECEIPTS, 2020):
        path = next(folder.rglob(receipt + ".zip"))
        sources.append(dict(year=year, receipt=receipt, sha256=sha256(path.read_bytes()).hexdigest()))
        pair, output, net, prices = source(path, receipt, year)
        for j, row in enumerate(pair):
            assert geo.setdefault(year-j, row) == row
        series[year] = (output, net, prices)

    def variant(mode):
        moves = []
        for year in range(2021, 2026):
            output, net, prices = series[year]
            rates = [b/a for a, b in zip(output[2], output[0])]

            def weights(j):
                domestic, china, other, total = geo[year-j]
                vn, ru = net[j]
                return (domestic/total, china/total, other/total*vn/(vn+ru), other/total*ru/(vn+ru))

            base, end = weights(2), weights(0)
            q = sum(w*r for w, r in zip(base, rates))
            if mode == "endWeights":
                q = 1 / sum(w/r for w, r in zip(end, rates))
            if mode == "krChinaOnly":
                q = sum(w*r for w, r in zip(base[:2], rates)) / sum(base[:2])
            if mode == "firstVintage" and year >= 2022:
                rates = [b/a for a, b in zip(series[year-2][0][0], output[0])]
                q = sum(w*r for w, r in zip(base, rates))
            revenue = geo[year][-1] / geo[year-2][-1]
            moves.append(dict(year=year, output=q-1, residual=revenue/q-1, sales=revenue-1,
                              regionalOutput=[r-1 for r in rates]))
            if prices and mode == "base":
                # An envelope for baskets of the listed products only. No equal weights.
                lo, hi = [sum(w*edge(r) for w, r in zip(base, prices)) for edge in (min, max)]
                moves[-1].update(samplePrice=[lo-1, hi-1], sampleResidual=[revenue/hi-1, revenue/lo-1],
                                 chinaPrice=[min(prices[1])-1, max(prices[1])-1])
        return dict(moves=moves, summary=summary(moves), through2024=summary(moves[:-1]),
                    since2022=summary(moves[1:]))

    return dict(sources=sources, regions=["KR", "CN", "VN", "RU"],
                variants={m:variant(m) for m in ("base", "endWeights", "krChinaOnly", "firstVintage")})


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run with assertions enabled")
    print(json.dumps(calculate(Path(sys.argv[1])), indent=2))

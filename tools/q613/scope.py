"""List two-question companies by the size of the modelled revenue base."""
import csv
import json
from pathlib import Path
import sys

from check import CATALOG, require


def review(root):
    catalog = json.loads(CATALOG.read_bytes())
    require(len(catalog) == 200, "unexpected catalog")
    rows = []
    for code, entry in catalog.items():
        version = entry["digest"]
        data = json.loads((root / "engine/studies" / f"{code}-{version}.json").read_bytes())
        require(data["code"] == code and data["inputDigest"] == version, code)
        items = [q for q in data["questions"] if q["active"]]
        require(len(items) == entry["questions"], code)
        if len(items) != 2:
            continue
        by_driver = {q["driver_key"]: q for q in items}
        require(set(by_driver) == {"volume", "price"}, code)
        volume, price = by_driver["volume"], by_driver["price"]
        require(data["align"] and volume["group"] == price["group"], code)
        # A P x Q pair refers to one base. Never add the two revenue amounts.
        sales = data["engineSalesWon"]
        base = volume["base_won"]
        require(0 < base == price["base_won"] <= sales * 1.000001, code)
        rows.append((base / sales, data["name"], code, data["period"], data["base_scope"],
                     round(sales), round(base), volume["question"], price["question"],
                     volume["scope"], price["scope"], data["receipt"]))
    return sorted(rows)


if __name__ == "__main__":
    rows = review(Path(sys.argv[1]))
    with Path(sys.argv[2]).open("x", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["계산 적용률(실제 제품 비중과 다를 수 있음)", "기업", "종목코드", "기준 기간",
                         "범위", "기준 매출(원)", "중복 제거한 기준액(원)", "판매량 질문", "가격 질문",
                         "판매량 적용 근거", "가격 적용 근거", "접수번호"])
        for ratio, *values in rows:
            writer.writerow([f"{ratio:.2%}", *values])
    print(len(rows), "pairs")

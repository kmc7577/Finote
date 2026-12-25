"""Q5.4 보완 관측. 원문 ZIP 폴더와 비공개 출력 폴더를 차례로 지정한다.

기본은 오프라인으로, history/sections에 2022년 DART 목차와 기타 참고사항을
보관한다. --fetch로 세 회사의 해당 공개 절만 받아 둘 수 있다. 오류 시 중단한다.
비교연도 중복은 값이 같은 경우만 새 공시를 채택한다. 보고서별 공개 시점은
filed_date에 보존한다. 기준일 이전 검증에는 당시 공개된 자료만 사용한다.
"""
import csv
import json
import sys
import re
from decimal import Decimal
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlencode

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "q4data"))
from public_sections import VIEWER, fetch, as_section
from dart_tables import DART, clean, compact, section_tables, read_archive

OLD = {"000120": "20230317000857", "267290": "20230314001158", "017670": "20230320000235"}


def history(receipt, cache, offline):
    raw = fetch(DART+receipt, cache/(receipt+"-index.html.gz"), offline)
    for block in re.split(r"\bvar node\d+\s*=\s*\{\};", raw.decode())[1:]:
        items = dict(re.findall(r"""node\d+\['(\w+)'\]\s*=\s*"([^"]+)"\s*;""", block))
        params = ("rcpNo", "dcmNo", "eleId", "offset", "length", "dtd")
        if (items.get("rcpNo") == receipt and compact(items.get("text", "")) == "7.기타참고사항"
                and all(items.get(k, "").isdigit() for k in params[:-1])
                and re.fullmatch(r"dart\d*\.xsd", items["dtd"])):
            url = VIEWER + urlencode({k: items[k] for k in params})
            payload = fetch(url, cache/(receipt+"-other.html.gz"), offline)
            return as_section(payload, items["text"], items["eleId"]), sha256(payload).hexdigest(), url
    raise ValueError("missing section " + receipt)


def number(raw):
    if not re.fullmatch(r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?", raw):
        raise ValueError(raw)
    return Decimal(raw.replace(",", ""))


def gas_parts(raw, total):
    """구분 공백이 없는 XML은 7개 금액을 복원하고 합계가 유일하게 일치해야 채택한다."""
    def partitions(s, left):
        if not left:
            if not s:
                yield []
            return
        for width in (5, 6, 7, 9, 10):
            if width <= len(s) and re.fullmatch(r"[1-9][0-9]{0,2}(?:,\d{3})+", s[:width]):
                for tail in partitions(s[width:], left-1):
                    yield [number(s[:width]), *tail]
    entries = raw.split()
    if len(entries) == 7:
        parts = [number(v) if v != "-" else None for v in entries]
        if sum(v for v in parts if v is not None) != total:
            raise ValueError("gas total mismatch")
        return parts
    matches = [parts for parts in partitions(raw, 7) if sum(parts) == total]
    if len(matches) != 1:
        raise ValueError("ambiguous gas volumes")
    return matches[0]


def observations(code, table):
    rows = table.rows

    def point(metric, product, period, unit, row, column, basis, value=None, upper=None):
        raw = rows[row-1][column-1]
        return dict(metric=metric, product=product, period=period, unit=unit,
                    value=number(raw) if value is None else value, upper=upper,
                    basis=basis, section=table.section, table=table.index, row=row,
                    column=column, original_value=raw)

    if code == "000120" and table.index == 4:
        assert [compact(rows[0][j]) for j in (3, 5)] == ["당사집화량", "당사수입"]
        for i, row in enumerate(rows[1:], 2):
            year = int(row[0].removesuffix("년"))
            yield point("parcel_collection", "국내 택배 집화량", year, "백만개", i, 4,
                        "당사가 모은 물량. 시장 전체 물량이나 배송 완료 건수와 구분")
            yield point("parcel_income", "국내 택배 수입", year, "억원", i, 6,
                        "같은 표의 당사 수입. 집화량과 나누면 건당 평균 수입 추정 가능")
    if code == "267290" and table.index == 6:
        assert compact(rows[2][0]) == "합계" and "산업용" in compact(rows[1][0])
        for c, header in enumerate(rows[0][1:], 2):
            year = int(header.removesuffix("년"))
            yield point("gas_sales", "도시가스 용도별 매출량 합계", year, "천㎥", 3, c,
                        "당사 매출량. 가정용과 산업용 등을 포함. 전국 공급량과 구분")
            parts = gas_parts(rows[1][c-1], number(rows[2][c-1]))
            for index, label in [(0, "가정용"), (1, "일반용"), (3, "산업용")]:
                yield point("gas_sales_detail", label, year, "천㎥", 2, c,
                            f"당사 용도별 매출량 {index+1}번째. 7개 항목 합계 검산. 전체와 중복", parts[index])
    if code == "017670" and table.index == 2:
        assert compact(rows[1][0]) == "이동전화가입자수" and rows[1][1] == "SKT"
        for c, header in enumerate(rows[0][1:], 3):
            year = 2000 + int(re.fullmatch(r"'(\d{2})년말", compact(header))[1])
            yield point("subscribers_end", "SKT 이동전화 가입자 수", year, "천명", 2, c,
                        "과학기술정보통신부 통계의 SKT 연말 값. 연평균·신규 가입·유료 고객 수와 구분")
    if code == "034220" and table.index in (4, 5):
        for r in range(1, len(rows), 2):
            assert compact(rows[r][0]) == "Display패널"
            for c, header in enumerate(rows[r-1][1:], 2):
                term, quarter = re.fullmatch(r"제(\d+)기([1-4])분기", compact(header)).groups()
                period = f"{1984+int(term)}Q{quarter}"
                yield point("panel_price_quarter", "Display 패널", period, "USD/㎡", r+1, c,
                            "분기별 출하 순면적당 판매가격. Cell 반제품 제외. 구성 변동 포함. 연간 평균에는 면적 가중 필요")
    if code == "000990" and table.index == 5:
        assert "FabricatedSystem-LSIWafer" in compact(rows[1][0])
        for r in range(1, len(rows)):
            product = table.grid[r][1][0]
            for c in range(2, 5):
                term = int(re.fullmatch(r"제(\d+)기", compact(table.grid[0][c][0]))[1])
                raw, col = table.grid[r][c]
                values = [number(v) for v in raw.split("~")]
                assert len(values) in (1, 2) and values[0] <= values[-1]
                yield point("wafer_price_range", "웨이퍼 "+product, 1952+term, "USD", r+1, col,
                            "공시 하한·상한. 단일값은 두 열에 같은 값. 평균가격과 변화 폭 산출에서 제외",
                            values[0], values[-1])


def main(archive, out, offline):
    if out.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("use private output outside repository")
    cache = out / "history" / "sections"
    cache.mkdir(exist_ok=True, parents=True)
    result = {}
    for code in (*OLD, "034220", "000990"):
        info = json.loads(Path("landing/q31", code+".json").read_text(encoding="utf-8"))
        recent = info["receipt"]
        for receipt in ([OLD[code], recent] if code in OLD else [recent]):
            if receipt == recent:
                f, doc = read_archive(archive/(receipt+".zip"), code, receipt)
                assert f.term == "FY" and f.period_end.isoformat() == "2025-12-31"
                digest, url, source, revision = f.archive_sha256, DART+receipt, "ZIP", f.revision
            else:
                doc, digest, url = history(receipt, cache, offline)
                source, revision = "HTML", "initial"
            for title in doc.xpath(".//SECTION-2/TITLE"):
                if ("기타참고사항" if code in OLD else "주요제품") not in compact(clean(title)):
                    continue
                for table in section_tables(title, clean(title)):
                    for item in observations(code, table):
                        key = (code, item["metric"], item["product"], item["period"])
                        old = result.get(key)
                        if old and (item["value"], item["upper"]) != (old["value"], old["upper"]):
                            raise ValueError(f"conflicting comparatives {key}")
                        result[key] = dict(code=code, name=info["name"], **item, receipt=receipt,
                                           filed_date=f"{receipt[:4]}-{receipt[4:6]}-{receipt[6:8]}",
                                           revision=revision, source=source, sha256=digest, source_url=url,
                                           earlier_match=old["receipt"] if old else "")
    if len(result) != 76 or sum(bool(r["earlier_match"]) for r in result.values()) != 8:
        raise ValueError("unexpected observation or comparative count")
    with (out/"units.csv").open("w", newline="", encoding="utf-8-sig") as fp:
        writer = csv.DictWriter(fp, fieldnames=next(iter(result.values())).keys())
        writer.writeheader()
        writer.writerows(result[k] for k in sorted(result))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), "--fetch" not in sys.argv)

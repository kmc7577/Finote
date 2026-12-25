"""Check the compiled catalogue against locally archived DART annual filings."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def xml_tables(folder, receipt):
    with ZipFile(folder / (receipt + ".zip")) as z:
        xml = z.read(receipt + ".xml").decode("utf-8")
    return [""] + [
        " ".join(re.sub("<[^>]+>", " ", block).replace(",", "").split())
        for block in re.findall(r"<TABLE[ >].*?</TABLE>", xml, re.S)
    ]


def screen(archive, verbose, catalog):
    counts = Counter()
    for code, meta in sorted(read(ROOT / "landing/lib" / catalog).items()):
        data = read(ROOT / "landing/out/engine/studies" / (code + "-" + meta["digest"] + ".json"))
        assert data["code"] == code
        counts["companies"] += 1
        groups = {}
        keys = set()
        for q in data["questions"]:
            if not q["active"]:
                continue
            counts["active"] += 1
            key = q["group"], q["driver_key"] if q["axis"] == "quantity" else "P"
            assert key not in keys and q["base_won"] > 0, q["id"]
            keys.add(key)
            assert groups.setdefault(q["group"], q["base_won"]) == q["base_won"], q["id"]
            if q["calibration"].get("series") == "schedule":
                counts["schedule"] += 1
        assert groups and len(keys) == meta["questions"], code
        counts["groups"] += len(groups)
        if data["base_scope"] == "별도" and data["engineScope"] == "CFS":
            counts["parent_delta"] += 1
        if data["engineEnd"] != "2025-12-31":
            counts["other_end"] += 1
        scaled = sum(groups.values()) * (data["scale"] if data["align"] else 1)
        sales = data["engineSalesWon"] if data["align"] else data["sales"]
        if scaled - sales > 2e6:
            counts["excess"] += 1
            if verbose:
                print("조정 전 합계 확인", code, data["name"], scaled - sales)
        if archive is None:
            continue
        tables = xml_tables(archive, data["receipt"])
        numbers = set(re.findall(r"\d+", " ".join(tables)))
        for g, amount in groups.items():
            # Numeric matches screen for transcription issues only. They do not prove scope.
            if any(amount % unit == 0 and str(int(amount // unit)) in numbers
                   for unit in (1, 1000, 1_000_000)):
                counts["found"] += 1
            else:
                counts["derived_or_missing"] += 1
                if verbose:
                    src = next(q["source"] for q in data["questions"] if q["group"] == g)
                    print(code, data["name"], g, amount, src[:85])
    assert counts["companies"] == 200
    print(dict(counts))


def verify(archive):
    from finance_proof import EVIDENCE, amounts

    lib = ROOT / "landing/lib"
    prior, current = read(lib / "q55-catalog.json"), read(lib / "active-catalog.json")
    changed = read(lib / "reviewed-mix.json")
    for code, expected in amounts().items():
        def inputs(meta):
            return read(ROOT / "landing/out/engine/studies" / (code + "-" + meta["digest"] + ".json"))

        old, new = inputs(prior[code]), inputs(current[code])
        assert old["receipt"] == new["receipt"] and new["engineEnd"] == "2025-12-31"
        if archive:
            tables = xml_tables(archive, new["receipt"])
            for n, snippets in EVIDENCE[code].items():
                for snippet in snippets:
                    assert snippet in tables[n], (code, n, snippet)
        qs = [q for q in new["questions"] if q["active"]]
        bases = {q["group"]: q["base_won"] for q in qs}
        assert expected.items() <= bases.items(), (code, expected, bases)
        if code != "034020":
            record = changed[code]
            assert record["groups"] == bases
            assert (sum(bases.values()) + sum(x["amount"] for x in record["rows"])
                    + record["rounding"] == record["sales"] == round(new["engineSalesWon"]))
        if code == "065570":
            assert "단파통신체계" not in bases
        if code == "051900":
            qty = next(q for q in qs if q["id"] == "051900-Q01")
            extra = qty["calibration"]["rates"][3] * expected["화장품"] / 1e8
            assert round(extra * new["engineOpWon"] / new["engineSalesWon"]) == 29
            assert round(extra * -97571 / 2350018) == -45
        print(code, new["receipt"], len(expected), "사업 검산 완료")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", type=Path, help="directory of {receipt}.zip files")
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument("--prior", action="store_true", help="scan Q5.7 inputs")
    parser.add_argument("--proof", action="store_true", help="cross-check amended bases and DART rows")
    args = parser.parse_args()
    if args.proof:
        verify(args.archive)
    else:
        screen(args.archive, args.verbose,
               "q55-catalog.json" if args.prior else "active-catalog.json")

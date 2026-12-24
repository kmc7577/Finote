"""Independent arithmetic and regression checks on research output, without source rows."""
import json
from math import isclose, prod
from pathlib import Path
import sys

from memory import bounds, interval


def check_memory(record):
    assert interval("한 자릿수 중반 감소", False) == (.9, 1.)
    assert interval("약10% 증가", False) is None
    assert interval("범용만확인", True) is None
    for rate in (.9, 1., 1.1):
        sample = [(rate, rate)] * 8
        measured = bounds(sample, sample)
        for result in measured.values():
            assert all(isclose(x, rate**5-1, abs_tol=1e-12) for x in result)
    # A different synthetic path, calculated with the first quarter as 100.
    q = [1.10, .90, 1, .88, 1.15, .94, 1.1, .8]
    p = [.83, .94, 1, 1.2, .96, .92, 1.2, .7]
    def block(start):
        qty = [100*prod(q[:n]) for n in range(start, start+4)]
        sales = sum(volume*100*prod(p[:n]) for n, volume in enumerate(qty, start))
        return sum(qty), sales/sum(qty)
    actual = bounds([(k, k) for k in q], [(k, k) for k in p])
    for low, high, pair in zip(block(0), block(5), actual.values()):
        assert all(isclose(x, high/low-1, abs_tol=1e-12) for x in pair)
    for name, q_counts, p_counts in (("strict", [0, 0, 3, 20], [0, 0, 0, 23]),
                                      ("stress", [4, 0, 15, 4], [1, 5, 10, 7])):
        case = record[name]
        assert len(case["moves"]) == 23
        for kind, counts in (("quantity", q_counts), ("price", p_counts)):
            assert [case[kind][k]["n"] for k in ("bothUp", "bothDown", "unresolved", "missing")] == counts


def check_orion(record):
    variants = record["variants"]
    moves = variants["base"]["moves"]
    assert [m["year"] for m in moves] == list(range(2021, 2026))
    for variant in variants.values():
        for m in variant["moves"]:
            assert isclose((1+m["output"])*(1+m["residual"]), 1+m["sales"])
    q = sorted(m["output"] for m in moves)
    p = sorted(m["residual"] for m in moves if m["residual"] > 0)
    assert len(p) == 4 and min(q) > 0
    assert [round(100*x, 2) for x in (q[1], q[3], (p[0]+3*p[1])/4, (3*p[2]+p[3])/4)] == [
        8.49, 10.32, 3.58, 15.14]
    assert moves[3]["residual"] < 0 < variants["krChinaOnly"]["moves"][3]["residual"]
    assert moves[2]["sampleResidual"][0] < 0 < moves[2]["sampleResidual"][1]
    assert all(m["samplePrice"][0] <= m["residual"] <= m["samplePrice"][1] for m in moves[:3])
    assert all("samplePrice" not in m for m in moves[3:])


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run with assertions enabled")
    directory = Path(sys.argv[1])
    check_memory(json.loads((directory / "memory.json").read_text()))
    check_orion(json.loads((directory / "orion.json").read_text()))
    print("OK: 23 memory windows, 5 Orion pairs, 3 product basket checks")

"""Explore Samsung IR language. Keep DRAM and NAND separate, never impute a midpoint."""
import csv
from hashlib import sha256
from itertools import accumulate, product
import json
from operator import mul
from pathlib import Path
import re
import sys


def interval(label, stress):
    if label == "보합":
        return (1., 1.) if stress else None
    if label in {"가이던스달성", "감소폭미채택", "범용만확인"}:
        return None
    phrase, direction = label.rsplit(" ", 1)
    if phrase.startswith("한 자릿수"):
        lo, hi = 0, 10
    elif match := re.fullmatch(r"(\d+)%대 (초반|중반|후반)", phrase):
        lo = int(match.group(1))
        hi = lo + 10
    elif re.fullmatch("약[1-4]0%|20%근접", phrase):
        if not stress:
            return None
        nearest = int(re.search(r"\d+", phrase).group())
        lo, hi = nearest - 5, nearest + 5
    elif phrase == "두자릿수초반":
        if not stress:
            return None
        lo, hi = 10, 20
    else:
        raise ValueError(label)
    if direction == "증가":
        return (1+lo/100, 1+hi/100)
    assert direction == "감소"
    return (1-hi/100, 1-lo/100)


def bounds(q, p):
    """Nine quarters total. Quarter 5 links levels but is in neither four-quarter total."""
    assert len(q) == len(p) == 8
    quantity = price = None
    if all(q):
        # Each growth factor can only raise the later/earlier quantity ratio.
        levels = [list(accumulate(endpoints, mul, initial=1.)) for endpoints in zip(*q)]
        quantity = [sum(xs[5:])/sum(xs[:4])-1 for xs in levels]
    if all(p) and all(q[:3]+q[5:]):
        # Within-block quantity weights cancel common levels. In any single
        # weight factor ASP is linear-fractional, so extrema occur at corners.
        def asp(weights, prices):
            xs = list(accumulate(weights, mul, initial=1.))
            return sum(a*b for a, b in zip(xs, prices))/sum(xs)
        def edge(endpoints, extreme):
            prices = list(accumulate(endpoints, mul, initial=1.))
            return extreme(asp(w[3:], prices[5:])/asp(w[:3], prices[:4])-1
                           for w in product(*(q[:3]+q[5:])))
        # A change in price multiplies all later prices. The ratio is monotone.
        lower, upper = zip(*p)
        price = [edge(lower, min), edge(upper, max)]
    return dict(quantity=quantity, price=price)


def classify(pair):
    if any(b is None for b in pair):
        return "missing"
    if all(b[0] > 1e-10 for b in pair):
        return "bothUp"
    if all(b[1] < -1e-10 for b in pair):
        return "bothDown"
    return "unresolved"


def summarize(moves, key):
    groups = {k:[] for k in ("bothUp", "bothDown", "unresolved", "missing")}
    for i, move in enumerate(moves):
        groups[classify([move[k][key] for k in ("dram", "nand")])].append(i)
    out = {}
    for name, indices in groups.items():
        disjoint = []
        for i in indices:
            if not disjoint or i - disjoint[-1] >= 9:
                disjoint.append(i)
        out[name] = dict(n=len(indices), disjoint=len(disjoint),
                         fiscalYearEnds=[moves[i]["end"] for i in indices if moves[i]["end"].endswith("Q4")])
    return out


def calculate(folder):
    path, = folder.glob("09-Samsung-memory.csv")
    with path.open(encoding="utf-8-sig") as src:
        rows = list(csv.reader(src))[1:]
    assert len(rows) == 31
    for i, (period, *fields, pages, url) in enumerate(rows):
        assert period == f"{2019+i//4}Q{i%4+1}" and len(fields) == 4
        call = (folder.parent / f"C{period}kor.call").read_text().splitlines()
        assert call[0] == url and re.fullmatch("[a-f0-9]{64}", call[1])
    def scenario(stress):
        moves = []
        for i in range(8, len(rows)):
            fields = tuple(zip(*(row[1:5] for row in rows[i-7:i+1])))
            dq, dp, nq, np = [[interval(label, stress) for label in column] for column in fields]
            moves.append(dict(start=rows[i-5][0], end=rows[i][0], dram=bounds(dq, dp), nand=bounds(nq, np)))
        return dict(moves=moves, quantity=summarize(moves, "quantity"), price=summarize(moves, "price"))
    return dict(sha256=sha256(path.read_bytes()).hexdigest(), strict=scenario(False), stress=scenario(True))


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run with assertions enabled")
    print(json.dumps(calculate(Path(sys.argv[1])), indent=2))

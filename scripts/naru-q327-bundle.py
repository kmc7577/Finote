"""Combine reviewed copy with the private collector export. No raw series leave the source."""
import argparse
import hashlib
import json
from datetime import datetime
from pathlib import Path


def require(ok, problem):
    if not ok:
        raise ValueError(problem)


def package(profiles, bundle):
    payload = {k: v for k, v in bundle.items() if k != "version"}
    body = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
    version = hashlib.sha256(body.encode()).hexdigest()
    require(bundle["version"] == version and bundle["schema"] == 1 and
            bundle["rules"] == "naru-q326-v1", "unverified collector version")
    month = datetime.strptime(bundle["basisMonth"], "%Y%m")
    end = month.year*12 + month.month
    require(set(profiles) == set(bundle["groups"]) == set(bundle["members"]), "incomplete universe")
    output = {}
    for code, p in profiles.items():
        require(p["code"] == code and p["peers"] == bundle["members"][code], "peer order mismatch " + code)
        methods = {}
        for key, row in bundle["groups"][code].items():
            prior = p["methods"].get(key)
            require(key in ("pbr", "per", "per-normal") and prior and
                    prior["years"] == row["years"], "new method needs review " + code)
            require(row["dates"] and row["dates"] == sorted(set(row["dates"])), "invalid dates")
            for date in row["dates"]:
                t = datetime.strptime(date, "%Y%m%d")
                require(0 <= end-(t.year*12+t.month) < 60, "month outside snapshot")
            # New figures must carry current review notes, not stale assumptions.
            require(all(row[k] == prior[k] for k in ("own","values","dates","weight","common","grade")),
                    "reconcile changed figures with reviewed profile " + code)
            methods[key] = {**row, "warning": prior["warning"]}
        require(methods.keys() == p["methods"].keys(), "lost method " + code)
        output[code] = {**p, "methods": methods, "snapshot": version, "basisMonth": bundle["basisMonth"]}
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("review", type=Path)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    require(Path(__file__).resolve().parents[1] not in args.output.resolve().parents, "use a private folder")
    result = package(json.loads(args.review.read_text()), json.loads(args.bundle.read_text()))
    require(len(result) == 200, "unexpected company count")
    with args.output.open("x") as out:
        json.dump(result, out, ensure_ascii=False, allow_nan=False)
    print(len(result), "company profiles verified")

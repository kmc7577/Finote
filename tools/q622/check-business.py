"""Check a local copy of the reviewed filing extracts. No network or raw text output."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
LIB = HERE.parents[1] / "landing/lib"


def load(file):
    return json.loads(file.read_bytes())


def compact(text):
    return "".join(text.casefold().split())


def run(engine, archive, evidence, previous):
    catalog = load(LIB / "active-catalog.json")
    if previous:
        catalog.update(load(LIB / "q618-catalog.json"))
    profiles = {}
    for code, meta in catalog.items():
        doc = load(engine / "studies" / f"{code}-{meta['digest']}.json")
        assert code == doc["code"] and doc["inputDigest"] == meta["digest"]
        profile = doc.get("peerProfile")
        if profile and doc["recommended"] in profile["methods"]:
            profiles[code] = profile
    references = {(row[0], row[1]): row for row in load(evidence)}
    with (HERE / "business.tsv").open(encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle, delimiter="\t"))
    assert len(rows) == len(profiles) == 180
    assert {row["company"] for row in rows} == profiles.keys()
    seen = set()
    grouped = set()
    adjacent = set()
    all_adjacent = []
    with ZipFile(archive) as files:
        extracts = {name[:6]: name for name in files.namelist() if name.endswith(".txt")}
        for row in rows:
            code = row["company"]
            p = profiles[code]
            assert row["peer_digest"] == p["digest"], code
            pairs = [row[k].split("=") for k in ("peer1", "peer2", "peer3") if row[k] != "-"]
            assert [x[0] for x in pairs] == p["peers"], code
            if all(cue.startswith("~") for _, cue in pairs):
                all_adjacent.append(code)
            for target, cue in [(code, row["company_cue"]), *pairs]:
                key = (code, target)
                name = extracts[target]
                text = files.read(name)
                ref = references[key]
                assert ref[3] in name and hashlib.sha256(text).hexdigest() == ref[5], key
                body = text.decode("utf-8").split("[개요]")[-1]
                # This is a traceability check. Product comparability is a separate judgment.
                assert compact(cue.lstrip("~")) in compact(body), (key, cue)
                seen.add(name)
                if code != target:
                    assert ref[2] == p["names"][p["peers"].index(target)], key
                    (adjacent if cue.startswith("~") else grouped).add(key)
    assert len(grouped | adjacent) == 463 and not grouped.intersection(adjacent)
    return {
        "companies": len(rows), "pairs": len(grouped) + len(adjacent),
        "filings": len(seen), "product_or_service": len(grouped),
        "related_demand_or_process": len(adjacent),
        "some_indirect": len({c for c, _ in adjacent}), "only_indirect": all_adjacent,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engine", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--previous", action="store_true")
    print(json.dumps(run(**vars(parser.parse_args())), ensure_ascii=False, indent=2))

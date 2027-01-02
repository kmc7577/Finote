"""Build internal attribution cards from frozen studies. No remote access or site changes."""
import argparse
from collections import Counter
import csv
import gzip
from hashlib import sha256
import json
import math
from pathlib import Path
import re
from urllib.parse import urlsplit

from ecos import DATE, POLICY, require, table_map

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LANDING = ROOT / "landing"
DART = "https://dart.fss.or.kr/dsaf001/main.do?rcpNo="
FSC = "https://www.data.go.kr/data/15094808/openapi.do"
ILJIN = "https://kind.krx.co.kr/external/2026/11/12/000184/20261112000283/11013.htm"
DIRECTIONS = (("상승", "up", 3, 4), ("하락", "down", 1, 0))


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def index(rows, fn, expected):
    out = {fn(row): row for row in rows}
    require(len(rows) == len(out) == expected, "중복 또는 누락")
    return out


def parts(string):
    return [token for token in string.split(" | ") if token and token != "-"]


def url(value):
    parsed = urlsplit(value)
    require(parsed.scheme == "https" and parsed.hostname and not parsed.username and not parsed.password
            and not re.search(r"\s|[?&](?:token|api_?key|crtfc_key|auth|password)=", value, re.I), "주소 확인")
    return value


def selected(cal, key, idx):
    if key in cal.get("review520", {}):
        return cal["review520"][key], "방향별 검토"
    if cal.get("fallback") and ((cal["version"] in {"Q5.4", "Q5.5", "Q5.10"}
                                 and cal["status"][idx].startswith("이 방향"))
                                or (cal["version"] in {"Q5.2-issuer", "Q5.4-split"} and idx == 1)):
        return cal["fallback"], "대체"
    return cal, "기본"


def recover(text, cal, entry, files):
    """Resolve missing cycles via the matching item, never via the table's default cycle."""
    ref = entry.get("reference") or cal["reference"]
    queries = []
    for _, date, link in files[ref]:
        query = link.split("항목 ")[1].rstrip("]").rstrip("/")
        code, cycle, first, last, item, *_ = query.split("/")
        require(code + "/" + item in text and cycle in ("A", "Q") and first <= last, (ref, text, query))
        require(date.split()[0] == "2026-12-25", ref)
        queries.append(query)
    require(queries, ref)
    return queries


def replacements(path, held):
    if not path:
        return {}
    rows = json.loads(path.read_bytes())
    entries = index(rows, lambda r: (r["code"], r["id"], r["direction"]), 38)
    require(entries.keys() == held, "Q5.47 대상 불일치")
    checked = index(read(path.with_name("comparison.csv")), lambda r: (r["code"], r["id"], r["direction"]),
                    sum(r["status"] == "candidate" for r in rows))
    result = {}
    for k, r in entries.items():
        ok = r["status"] == "candidate"
        small, large = r["smallPct"], r["largePct"]
        sign = 1 if k[2] == "up" else -1
        require((ok and math.isfinite(large) and 0 < small * sign < large * sign)
                or (r["status"] == "hold" and small is None and large is None), k)
        require(r["reason"] and r["limit"] and (not ok or (r["source"] and r["links"])), k)
        baseline = None
        if ok:
            comparison = checked.pop(k)
            require([float(comparison[x]) for x in ("smallPct", "largePct")] == [small, large], k)
            baseline = [float(comparison[x]) for x in ("currentSmallPct", "currentLargePct")]
        result[k] = dict(status=r["status"], source=r["source"], reason=r["reason"], limit=r["limit"],
                         strength=r["strength"], links=[url(x) for x in r["links"]], pct=[small, large],
                         rights=r["rights"], endMonths=r["endMonths"], horizon=r["horizonMonths"],
                         inputDigest=r["inputDigest"], previousKeys=parts(r["previousKeys"]),
                         baseline=baseline)
    return result


def resolve(code, q, direction, d, old, files, legacy, tables, registry, tally):
    name, key, i, j = direction
    cal = q["calibration"]
    x, mode = selected(cal, key, i)
    text = x["source"].split(" · 반대 방향")[0]
    tags = parts(d["ECOS표"])
    extra = parts(d["보조자료키"])
    require(d["코드"] == old["코드"] == code and d["상태"] == "내부 전용" and d["방향"] == name, q["id"])
    require(sorted(set(re.findall(r"\d{3}Y\d{3}", text))) == tags and mode == old["채택"], (q["id"], tags))
    require(text and x["limit"] and q["driver"] == d["요인"] and x["horizon"] in (15, 24), q["id"])
    authors = {tables[t]["owner"] for t in tags}
    family = ("미확정" if "작성기관 미확정" in authors else "타기관 포함" if authors - {"한국은행"}
              else "한국은행 표만" if authors else "ECOS 외")
    tally[family] += 1
    tally["한은 포함"] += "한국은행" in authors
    tally["영문 표 포함"] += any(tables[t]["evidence"] == "영문 표" for t in tags)
    tally["표 수"] += len(tags)
    queries = []
    fetched = None
    if tags and not re.search(r"/[AMQ]/", text):
        queries = recover(text, cal, x, files)
        tally["복원 " + "+".join(sorted({q.split("/")[1] for q in queries}))] += 1
        fetched = "2026-12-25"
    elif tags:
        queries = list(dict.fromkeys(re.findall(r"\d{3}Y\d{3}/[AMQ]/\d{4}(?:Q\d)?/\d{4}(?:Q\d)?/[A-Za-z0-9_/*.-]+", text)))
        if text in legacy:
            recorded = [u.removeprefix("https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10/")
                        for u in parts(legacy[text])]
            require(set(queries) == set(recorded) or (not queries and q["id"] == "005930-Q52-04"), text)
            queries = recorded
            tally["과거 조회 대조"] += 1
        else:
            tally["근거문 직접 추출"] += 1
    require(sorted({q.split("/")[0] for q in queries}) == tags, text)
    require(all(re.fullmatch(r"\d{3}Y\d{3}/[AQ]/[A-Za-z0-9_/*.-]+", q) for q in queries), text)
    if "oecd.cpi" in extra:
        p = x["provenance"]
        require("FRED" in old["근거표시"] and "OECD 한국 소비자물가" in text
                and urlsplit(p["url"]).hostname == "sdmx.oecd.org", q["id"])
        links, fetched = [url(p["url"])], p["retrieved"]
        text += " · OECD SDMX DF_PRICES_EXCHANGE 1.0 · " + p["from"] + " ~ " + p["to"]
        tally["OECD 교체"] += 1
    else:
        require(old["근거표시"] == text and "FRED" not in text, q["id"])
        links = [url(link) for link in parts(old["원주소또는표정보"]) if urlsplit(link).hostname != "ecos.bok.or.kr"]
    support = [url(link) for link in parts(old["별도대조"])]
    require(tags or links, q["id"])
    tally["조회일 확인"] += bool(fetched)
    tally["보조"] += bool(extra)
    tally[mode] += 1
    years = x.get("years529") or x.get("years") or []
    if not years and text == cal["source"].split(" · 반대 방향")[0]:
        years = cal.get("years") or []
    ends = [min(years), max(years)] if years else []
    if not ends and x.get("first"):
        ends = [x["first"], x["last"]]
    if not ends and cal.get("first") and cal["source"].split(" · 반대 방향")[0] == text:
        ends = [cal["first"], cal["last"]]
    # A reference's series years are distinct from the observation dates selected by normalization.
    providers = [registry[k]["대상"] for k in extra]
    if "eurostat.comext" in extra:
        providers.append("나루가 통계를 가공했습니다. Eurostat은 가공 결과에 책임을 지지 않습니다.")
    if any(k.startswith("wdi.") for k in extra):
        providers.append("The World Bank · World Development Indicators · CC BY 4.0 · 나루 계산")
    if "nasa.power" in extra:
        providers.append("NASA Langley Research Center POWER · NASA Earth Science Division 지원")
    pair = [cal["rates"][k] * 100 for k in (i, j)]
    require(math.isfinite(pair[1]) and 0 < abs(pair[0]) < abs(pair[1]) and pair[0] * pair[1] > 0
            and (pair[0] > 0) == (key == "up"), q["id"])
    # Do not adopt an obsolete source's calculation description after a direction-specific review.
    method = x.get("method521") or x.get("method") or old["산정"]
    return dict(pct=pair, choices=[q["choices"][k] for k in (i, j)], tables=tags, category=family,
                external=extra, providers=providers, links=links, support=support, mode=mode,
                source=text, queries=queries, restored=bool(tags and fetched), retrieved=fetched, seriesEndYears=ends, months=x["horizon"],
                type=old["유형"], reason=x.get("label") or x["why"], limit=x["limit"], method=method,
                adjusted=bool(cal.get("spacing") and any(cal["spacing"]["original"][k] != cal["rates"][k]
                                                        for k in (i, j))),
                pending="보조자료 원조건" in d["조치"])


def build(inputs, candidates=None):
    ready = inputs / "q546/ready"
    tables = table_map(read(ready / "ecos/tables.csv"))
    registry = index(read(ready / "rights/rights.csv"), lambda r: r["자료키"], 50)
    research = index(read(ready / "rights/research.csv"), lambda r: int(r["색인"]), 76)
    for r in research.values():
        url(r["원장URL"])
    for r in registry.values():
        url(r["대표근거URL"])
    audit = index(read(ready / "audit/companies.csv"), lambda r: r["코드"], 200)
    def key(r):
        return r["문항ID"], r["방향"]
    decisions = index(read(ready / "decisions.csv"), key, 1676)
    old = index(read(inputs / "q537/rights/current/directions.csv"), key, 1676)
    held = {(r["코드"], r["문항ID"], "up" if r["방향"] == "상승" else "down")
            for r in decisions.values() if "보조자료 원조건" in r["조치"]}
    require((len(held), len({k[0] for k in held}), len({k[1] for k in held})) == (38, 16, 26), "교체 대상")
    overlay = replacements(candidates, held)
    cat = json.loads((LANDING / "lib/active-catalog.json").read_bytes())
    legacy = {r["source"]:r["url"] for r in read(inputs / "q49/B/sources.csv")}
    files = json.loads((ROOT / "tools/q55/sources.json").read_bytes())
    require(cat.keys() == audit.keys(), "활성 목록")
    companies = []
    tally = Counter()
    linked = Counter()
    table_counts = Counter()
    for code, v in sorted(cat.items()):
        blob = (LANDING / f'public/engine/studies/{code}-{v["digest"]}.json').read_bytes()
        require(audit[code]["입력SHA256"] == sha256(blob).hexdigest(), code + " 버전")
        s = json.loads(blob)
        require(code == s["code"] and v["digest"] == s["inputDigest"] and v["questions"] == len(s["questions"]), code)
        methods = {}
        profile = s["peerProfile"]
        for m, info in profile["methods"].items():
            dates = info["dates"]
            require(len(set(dates)) == info["common"] == len(dates) and dates == sorted(dates), (code, m))
            methods[m] = dict(first=dates[0], last=dates[-1], count=len(dates), warning=info["warning"])
        tally["배수 회사"] += bool(methods)
        tally["배수 방법"] += len(methods)
        tally["범위 차이"] += s["base_scope"] == "별도" and s["engineScope"] == "CFS"
        require(s["receipt"] in s["engineReceipts"] and all(re.fullmatch(r"20\d{12}", t) for t in s["engineReceipts"]), code)
        for rid in s["research"]:
            require(research[rid]["대상기업"] == s["name"], rid)
            tally["리서치"] += 1
        company = dict(code=code, name=s["name"], version=v["digest"], period=s["period"], target=s["target_period"],
                       end=s["engineEnd"], amountScope=s["base_scope"], valuationScope={"CFS":"연결","OFS":"별도"}[s["engineScope"]],
                       alignment=s["alignmentNote"], receipt=s["receipt"], receipts=s["engineReceipts"],
                       research=s["research"], methods=methods, peers=profile["names"] if methods else [], questions=[])
        for q in s["questions"]:
            qid = q["id"]
            require(q["active"] and q["source"] and q["scope"] and q["question"], qid)
            for rid in q["researchIds"]:
                require(rid in s["research"] and qid in parts(research[rid]["직접연결문항ID"]), qid)
                linked[rid] += 1
            amount = decisions[qid, "상승"]["금액근거"]
            links = [url(link) for link in re.findall(r"https://\S+", q["source"])]
            if qid == "094820-Y29-5":
                links.append(ILJIN)
            require(("dart" in amount) and bool(links) == ("|" in amount), qid)
            question = dict(id=qid, question=q["question"], driver=q["driver"], scope=q["scope"], basis=q["calc"],
                            locator=re.sub(r"https://\S+", "", q["source"]).strip(), amountLinks=links, research=q["researchIds"])
            for direction in DIRECTIONS:
                name, side, *_ = direction
                d = decisions.pop((qid, name))
                require(d["기업"] == s["name"] and d["금액근거"] == amount, qid)
                row = resolve(code, q, direction, d, old.pop((qid, name)), files, legacy, tables, registry, tally)
                if (code, qid, side) in overlay:
                    candidate = overlay[code, qid, side]
                    require(candidate["inputDigest"] == v["digest"] and row["pending"]
                            and candidate["previousKeys"] == row["external"], qid)
                    baseline = candidate.pop("baseline")
                    if candidate["status"] == "candidate":
                        require(baseline == row["pct"] and candidate["endMonths"], qid)
                    row["alternative"] = candidate
                    tally[candidate["status"]] += 1
                question[side] = row
                table_counts.update(row["tables"])
            company["questions"].append(question)
            tally["문항"] += 1
        companies.append(company)
    require(not old and not decisions and len(linked) == 34 and sum(linked.values()) == 39, "연결 누락")
    require(all(table_counts[t] == meta["directions"] for t, meta in tables.items()), "표 집계")
    expected = {"문항":838, "한국은행 표만":978, "한은 포함":982, "영문 표 포함":449, "타기관 포함":363,
                "미확정":4, "ECOS 외":331, "표 수":1350, "보조":230, "OECD 교체":47, "리서치":76,
                "과거 조회 대조":1117, "근거문 직접 추출":10, "복원 A":211, "복원 A+Q":1, "복원 Q":6, "배수 회사":199, "배수 방법":357, "범위 차이":9}
    require(all(tally[k] == n for k, n in expected.items()), tally)
    return dict(review=DATE, internal=True, releaseApproved=False, totals=tally, companies=companies,
                sources=dict(ecos=POLICY, dart=DART, prices=FSC), tables=tables, rights=registry, research=research)


def artifacts(data):
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    page = (HERE / "index.html").read_text().replace("{{DATA}}", raw.replace("<", "\\u003c"))
    packed = gzip.compress(raw.encode(), mtime=0)
    meta = dict(totals=data["totals"], tables=data["tables"], sha256=sha256(raw.encode()).hexdigest(),
                review=DATE, internal=True, releaseApproved=False)
    summary = json.dumps(meta, ensure_ascii=False, indent=2)
    require(len(page.encode()) + len(packed) + len(summary.encode()) < 3700000, "출력 크기")
    return {"questions.json.gz": packed, "meta.json": summary.encode(), "index.html": page.encode(),
            "README.md": (HERE / "README.md").read_bytes()}


def write(data, out):
    require(not out.resolve().is_relative_to(ROOT), "저장소 외부 전용")
    files = artifacts(data)
    out.mkdir(exist_ok=False, parents=True)
    for name, contents in files.items():
        (out / name).write_bytes(contents)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("inputs", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--candidates", type=Path)
    args = p.parse_args()
    data = build(args.inputs, args.candidates)
    write(data, args.out)
    print(data["totals"])

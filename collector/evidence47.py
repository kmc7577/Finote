"""Offline evidence packets. No calls to DART or to a model."""
import argparse
import csv
import hashlib
import json
import re
import tempfile
from zipfile import BadZipFile
from importlib.metadata import version
from pathlib import Path

import business
from bulk import Bad
import evidence_budget as old
from pilot47 import PILOT


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def compact(s):
    return re.sub(r"\s+", "", s)


def baseline(job, history):
    with tempfile.TemporaryDirectory() as tmp:
        best = old.pick(old.measure((*job[:7], Path(tmp), False)))
        for k in ("code", "name", "receipt", "tokens", "budget", "period", "locations"):
            if str(best[k]) != history[k]:
                raise ValueError("v4.6 mismatch " + k)
        file = Path(tmp) / f"{best['receipt']}-{best['budget']}.txt"
        text = file.read_text(encoding="utf-8")
        head, *parts = text.split("\n\n")
        if not head.startswith(old.INSTRUCTION + "\n") or old.count(text) != best["tokens"]:
            raise ValueError("v4.6 header or size")
        keys = best["locations"].split(" / ")
        if len(set(keys)) != len(parts) or len(keys) != len(parts):
            raise ValueError("v4.6 evidence count")
        return dict(zip(keys, parts)), best["period"]


TOPICS = {
    "고객·용도": r"주요고객|고객사|구매|사용처|용도|공급하고|판매경로",
    "수익·계약": r"인식합|수익인식|임대료|계약기간|수수료수익|수행의무",
    "수요 상방": r"(수요|판매|이용|구매|시장).{0,32}(회복|증가|성장|확대)",
    "수요 하방": r"(수요|판매|이용|구매|시장).{0,32}(감소|위축|둔화|침체)",
    "비용·전가": r"원재료|원가상승|가격전가|가격연동|할증료|대손|조달비용",
}


def discover(xml, products):
    """Review leads only. Search even when revenue is never mentioned."""
    terms = {t for product in products for t in re.findall(r"[가-힣A-Za-z]{2,}", product)
             if t not in {"기타", "제품", "서비스", "판매", "매출", "수익", "국내", "해외"}}
    candidates = {k: {} for k in TOPICS}
    title = chapter = ""
    p = t = 0
    for kind, raw in business.BLOCK.findall(xml):
        kind = kind.upper()
        if kind == "TITLE":
            title = old.document_text(raw)
            if re.match(r"^[IVXⅠ-Ⅹ]+[.．]", title):
                chapter = title
            continue
        p += kind == "P"
        t += kind == "TABLE"
        if not re.match(r"^(?:I{1,3}|IV|[Ⅰ-Ⅳ])[.．]", chapter):
            continue
        if kind == "TABLE":
            pieces = (old.document_text(r) for r in business.ROW.findall(raw))
        else:
            pieces = re.split(r"(?<=[다요][.])\s*", old.document_text(raw))
        for i, sentence in enumerate(pieces, 1):
            s = compact(sentence)
            if not 8 <= len(s) <= 600:
                continue
            for topic, pattern in TOPICS.items():
                if not re.search(pattern, s):
                    continue
                score = 4*any(term in s for term in terms) + 2*("사업의내용" in compact(chapter))
                score += int("당사" in s or "고객" in s) + int(30 <= len(s) <= 180)
                key = f"T{t}.{i}" if kind == "TABLE" else f"P{p}.{i}"
                matches = candidates[topic]
                if s not in matches or score > matches[s][0]:
                    matches[s] = (score, key, title, sentence)
    return {k: dict(hits=len(v), leads=sorted(v.values(), key=lambda x: -x[0])[:2])
            for k, v in candidates.items()}


def validate_unit(unit, context, header, selected):
    if unit is None:
        return
    if unit == "BBL":
        if not any(s.startswith("BBL ") for row in selected for s in row):
            raise ValueError("missing barrel unit")
        return
    matches = re.findall(r"단위[:：]([^),%]+)", compact(context + ")" + old.render(header)))
    if not matches or matches[-1] != unit:
        raise ValueError(f"source unit {matches[-1:]} vs {unit}")


def extract(xml, anchors, specs):
    """Locate complete sentences and physical table rows. Never truncate a contract."""
    paragraphs, tables = {}, {}
    p = t = 0
    chapter = title = previous = ""
    wanted = {n for n, _ in anchors}
    layout = {n: (h, rows, unit, scope) for n, h, rows, unit, scope in specs}
    for kind, raw in business.BLOCK.findall(xml):
        kind = kind.upper()
        if kind == "TITLE":
            title = old.document_text(raw)
            if re.match(r"^[IVXⅠ-Ⅹ]+[.．]", title):
                chapter = title
        elif kind == "P":
            p += 1
            if p in wanted:
                sentences = re.split(r"(?<=[다요][.])\s*", old.document_text(raw))
                for n, anchor in anchors:
                    if n != p:
                        continue
                    i = next((i for i, s in enumerate(sentences) if anchor in s), None)
                    if i is None:
                        raise ValueError(f"P{p} missing {anchor}")
                    paragraphs[f"P{p}.{i+1}"] = [chapter, title, sentences[i]]
        elif kind == "TABLE":
            t += 1
            if t in layout:
                h, selected, unit, scope = layout[t]
                rows = [[old.document_text(cell) for cell in business.CELL.findall(row)]
                        for row in business.ROW.findall(raw)]
                validate_unit(unit, previous[-80:], rows[:h], [rows[i-1] for i in selected])
                tables[f"T{t}"] = dict(section=[chapter, title], context=previous[-80:],
                                      unit=unit, scope=scope, header=rows[:h],
                                      rows={str(i): rows[i-1] for i in selected})
        previous = (previous + old.document_text(raw))[-100:]
        if p >= max(wanted) and t >= max(layout):
            break
    if len(tables) != len(layout) or p < max(wanted) or not paragraphs:
        raise ValueError("missing source")
    return paragraphs, tables


def check_sums(tables, checks):
    def number(ref):
        table, row, col = ref.split(".")
        raw = tables["T"+table]["rows"][row][int(col)-1].replace(",", "")
        return -int(raw[1:-1]) if raw.startswith("(") and raw.endswith(")") else int(raw)
    results = []
    for name, refs, target in checks:
        total = sum(number(r) for r in refs)
        if total != (target if isinstance(target, int) else number(target)):
            raise ValueError("sum mismatch " + name)
        results.append([name, refs, total])
    return results


def packet(job, history, leads):
    code, name, receipt = job[0][:3]
    expected, anchors, specs, interpretation, limits, checks = PILOT[code]
    if receipt != expected:
        raise ValueError("wrong filing for selectors")
    kept, period = baseline(job, history)
    raw = job[2].read_bytes()
    if digest(raw) != job[1]:
        raise ValueError("ZIP mismatch")
    xml = old.read_zip(raw, receipt)
    leads.update(discover(xml, [r[2] for r in job[3]]))
    quotes, tables = extract(xml, anchors, specs)
    return dict(version="4.7", code=code, name=name, receipt=receipt,
                url="https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+receipt,
                zip_sha256=job[1], period=period, target=2027,
                correction=None, unknown="정정 이력 미조회. 표에 없는 내부거래·할인·계약 조건은 미확인",
                v46=kept, candidates=list(dict.fromkeys(r[2] for r in job[3])),
                tables=tables, sums=check_sums(tables, checks), quotes=quotes,
                interpretation=interpretation, limits=limits)


def entry(data, history):
    obj = json.loads(data)
    n = old.count(data.decode("utf-8"))
    before = int(history["tokens"])
    legacy = compact(" ".join(obj["v46"].values()))
    quotes = obj["quotes"]
    return dict(code=obj["code"], name=obj["name"], receipt=obj["receipt"],
                file=obj["code"]+".json", sha256=digest(data), bytes=len(data),
                tokens=n, previous=before, delta=n-before, excess=max(n-5000, 0),
                blocks=len(obj["v46"]), rows=sum(len(t["rows"]) for t in obj["tables"].values()),
                sentences=len(quotes), new_sentences=[k for k,v in quotes.items() if compact(v[-1]) not in legacy],
                reason=("기존 표부터 초과" if before > 5000 else "추가 표·문맥 보존") if n > 5000 else None)


def read_packet(folder, code, item):
    if item["file"] != code+".json" or code not in PILOT:
        raise ValueError("filename mismatch")
    path = folder / item["file"]
    if path.is_symlink():
        raise ValueError("symlink")
    data = path.read_bytes()
    obj = json.loads(data)
    if not isinstance(obj, dict):
        raise ValueError("invalid packet")
    if (digest(data) != item["sha256"] or obj["code"] != code or
            obj["receipt"] != PILOT[code][0] or item["receipt"] != obj["receipt"]):
        raise ValueError("identity or digest mismatch")
    return data


def run(review, cache, history, out, verify):
    with history.open(encoding="utf-8-sig") as f:
        records = {r["code"]: r for r in csv.DictReader(f) if r["chosen"] == "1"}
    jobs = {j[0][0]: j for j in old.jobs(review, cache, [1500,3000,6000,9000], None)
            if j[0][0] in PILOT}
    manifest = out / "manifest.json"
    tokenizer = "o200k_base/tiktoken-" + version("tiktoken")
    if verify:
        index = json.loads(manifest.read_bytes())
        if index["tokenizer"] != tokenizer or set(index["files"])-set(PILOT):
            raise ValueError("manifest mismatch")
    else:
        out.mkdir(parents=True, exist_ok=False)
        index = dict(tokenizer=tokenizer, files={})
    errors, research = {}, {}
    for code in PILOT:
        stage = "원문 미확보"
        try:
            job = jobs[code]
            if not job[2].is_file():
                raise FileNotFoundError(code)
            stage = "발췌·원문 대조 실패"
            research[code] = {}
            expected = encode(packet(job, records[code], research[code]))
            stage = "전달 실패"
            if not verify:
                (out / (code+".json")).write_bytes(expected)
                index["files"][code] = entry(expected, records[code])
            item = index["files"][code]
            actual = read_packet(out, code, item)
            if actual != expected or item != entry(actual, records[code]):
                raise ValueError("packet or manifest differs from replay")
            print(code, item["previous"], item["tokens"], item["rows"], item["sentences"], flush=True)
        except (BadZipFile, Bad, OSError, ValueError, KeyError, IndexError, TypeError) as exc:
            errors[code] = f"{stage} {exc}"
            print(code, errors[code], flush=True)
    if verify and (out / "review-only.json").read_bytes() != encode(research):
        print("review leads differ")
        return True
    if not verify:
        manifest.write_bytes(encode(index))
        (out / "review-only.json").write_bytes(encode(research))
    return bool(errors)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("review", "cache", "history", "out"):
        parser.add_argument(key, type=Path)
    parser.add_argument("--verify", action="store_true")
    raise SystemExit(run(**vars(parser.parse_args())))

"""Fetch only relevant public DART viewer sections for named issuer gaps."""
import argparse
from datetime import date
import gzip
from hashlib import sha256
from html import unescape
from pathlib import Path
import re
import sqlite3
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from lxml import etree

from collect import FACT_KEYS, archive_index, write_csv
from dart_tables import DART, Filing
from series import extract

VIEWER = "https://dart.fss.or.kr/report/viewer.do?"
MAX_BYTES = 4_000_000


def fetch(url, cache, cache_only=False):
    if cache.exists():
        payload = gzip.decompress(cache.read_bytes())
        if len(payload) > MAX_BYTES:
            raise ValueError("response_size_limit")
        return payload
    if cache_only:
        raise ValueError("local_section_not_cached")
    sleep(1.1)
    with urlopen(Request(url, headers={"User-Agent": "NARU filing evidence research (public report viewer)"}), timeout=14) as response:
        if not response.geturl().startswith("https://dart.fss.or.kr/"):
            raise ValueError("unexpected_redirect")
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("response_size_limit")
    cache.write_bytes(gzip.compress(data, mtime=0))
    return data


def viewer_sections(data, receipt):
    result = {}
    target = {"products": r"주요\s*제품\s*및\s*서비스", "production": r"원재료\s*및\s*생산설비",
              "sales": r"매출\s*및\s*수주상황"}
    for block in re.split(r"\bvar node\d+\s*=\s*\{\};", data.decode("utf-8"))[1:]:
        items = dict(re.findall(r"""node\d+\['(\w+)'\]\s*=\s*"([^"]+)"\s*;""", block))
        params = ("rcpNo", "dcmNo", "eleId", "offset", "length", "dtd")
        if (
            items.get("rcpNo") != receipt or not all(k in items for k in params)
            or not all(items[k].isdigit() for k in params[:-1]) or not re.fullmatch(r"dart\d*\.xsd", items["dtd"])
        ):
            continue
        for key, pattern in target.items():
            if re.fullmatch(r"\d+\.\s*" + pattern, unescape(items.get("text", "")).strip()):
                result.setdefault(key, (unescape(items["text"]), VIEWER + urlencode({key: items[key] for key in params})))
    return result


def as_section(payload, title, anchor):
    html = etree.HTML(payload, etree.HTMLParser(no_network=True, recover=True))
    if html is None:
        raise ValueError("no_html")
    root = etree.Element("DOCUMENT")
    section = etree.SubElement(root, "SECTION-2")
    header = etree.SubElement(section, "TITLE", ATOCID=anchor)
    header.text = title
    for element in html.xpath("//body/*"):
        if element.tag not in {"p", "table"}:
            continue
        for child in element.iter():
            if isinstance(child.tag, str):
                child.tag = child.tag.upper()
                for key in ("colspan", "rowspan"):
                    if key in child.attrib:
                        child.set(key.upper(), child.get(key))
        section.append(element)
    return root


def receive(code, receipt, filed, period, revision, cache, desired, cache_only=False):
    first = fetch(DART + receipt, cache / (receipt + "-index.html.gz"), cache_only)
    sections = viewer_sections(first, receipt)
    output, possible = [], []
    for kind in desired:
        if kind not in sections:
            continue
        title, url = sections[kind]
        payload = fetch(url, cache / (receipt + "-" + kind + ".html.gz"), cache_only)
        anchor = re.search(r"[?&]eleId=(\d+)", url)[1]
        document = as_section(payload, title, anchor)
        filing = Filing(code, receipt, "public HTML section", sha256(payload).hexdigest(),
                        date.fromisoformat(filed), date(int(period[:4]), 1, 1),
                        date(int(period[:4]), 12, 31), "11011", revision)
        facts, candidates = extract(filing, document)
        for entry in facts + candidates:
            entry["source_url"] = url
        output.extend(facts)
        possible.extend(candidates)
    if not sections:
        raise ValueError("no_matching_public_section")
    return output, possible


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--history", required=True, type=Path)
    cli.add_argument("--archive", action="append", type=Path, default=[])
    cli.add_argument("--code", action="append", required=True)
    cli.add_argument("--from-year", type=int, required=True)
    cli.add_argument("--to-year", type=int, required=True)
    cli.add_argument("--cutoff", type=lambda value: date.fromisoformat(value).isoformat(), required=True)
    cli.add_argument("--out", type=Path, required=True)
    cli.add_argument("--section", choices=("products", "production", "sales"), action="append", default=[])
    cli.add_argument("--max-reports", type=int, default=35)
    cli.add_argument("--cache-only", action="store_true")
    args = cli.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    cache = args.out / "public-cache"
    cache.mkdir(exist_ok=True)
    existing = archive_index(args.archive)
    conn = sqlite3.connect(args.history.resolve().as_uri() + "?mode=ro", uri=True)
    params = ",".join("?" for _ in args.code)
    sql = f"""SELECT code,receipt,filed_date,period_ym,revision FROM filings
              WHERE code IN ({params}) AND period_ym LIKE '%-12' AND period_ym BETWEEN ? AND ?
              AND filed_date <= ? AND report_type='사업보고서' ORDER BY code,period_ym,receipt"""
    latest = {}
    for row in conn.execute(sql, [*args.code, f"{args.from_year}-12", f"{args.to_year}-12", args.cutoff]):
        latest[row[0], row[3]] = row
    conn.close()
    jobs = sorted((row for row in latest.values() if row[1] not in existing),
                  key=lambda row: (row[3], row[0]), reverse=True)
    facts, candidates, status = [], [], []
    stop = False
    for entry in jobs[:args.max_reports]:
        code, receipt, _, period, _ = entry
        try:
            found, possible = receive(*entry, cache, args.section or ("products",), args.cache_only)
            facts.extend(found)
            candidates.extend(possible)
            detail = "observations" if found else "review_required"
        except (HTTPError, URLError, TimeoutError, ValueError, etree.XMLSyntaxError) as error:
            detail = ("http_" + str(error.code) if isinstance(error, HTTPError) else
                      (str(error) if isinstance(error, ValueError) and re.fullmatch(r"\w+", str(error)) else type(error).__name__))
            if isinstance(error, HTTPError) and error.code in {401, 403, 429, 503}:
                stop = True
        status.append(dict(code=code, receipt=receipt, fiscal_end=period, status=detail))
        print(code, receipt, period, detail, flush=True)
        write_csv(args.out / "public-calibration.csv", facts, FACT_KEYS)
        write_csv(args.out / "public-candidates.csv", candidates)
        write_csv(args.out / "public-status.csv", status)
        if stop:
            break


if __name__ == "__main__":
    main()

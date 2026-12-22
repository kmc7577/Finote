"""NARU Q3.2. Private market observations. Python 3.10+, standard library only."""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

SERVICES = {
    "stock": "GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3",
    "listing": "GetKrxListedInfoService_V3/getItemInfo_V3",
    "index": "GetMarketIndexInfoService_V3/getStockMarketIndex_V3",
}
FIELDS = {
    "stock": "basDt srtnCd isinCd itmsNm mrktCtg clpr vs fltRt mkp hipr lopr trqu trPrc lstgStCnt mrktTotAmt",
    "listing": "basDt srtnCd isinCd mrktCtg itmsNm crno corpNm",
    "index": "basDt idxNm idxCsf clpr vs fltRt",
}
CATALOG = Path(__file__).resolve().parents[2] / "landing/q31/catalog.json"
KST = dt.timezone(dt.timedelta(hours=9))


class Invalid(Exception):
    pass


class Denied(Invalid):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(kind, day, page, size, key, *, filters=None):
    params = dict(serviceKey=key, pageNo=page, numOfRows=size, resultType="xml")
    params.update({"basDt": day} if filters is None else filters)
    url = "https://apis.data.go.kr/1160100/" + SERVICES[kind] + "?" + urllib.parse.urlencode(params)
    client = urllib.request.build_opener(NoRedirect)
    for attempt in range(3):
        time.sleep((0.25, 2, 5)[attempt])
        try:
            with client.open(url, timeout=35) as response:
                return response.read(16_000_000)
        except urllib.error.HTTPError as exc:
            if exc.code < 500 and exc.code != 429:
                raise Denied("HTTP 요청 거절") from None
        except (OSError, ValueError):
            pass
    raise Denied("통신 재시도 한도 도달")


def pages(kind, day, request, size=1000):
    rows = {}
    total = None
    page = 1
    while True:
        raw = request(kind, day, page, size)
        if b"<!DOCTYPE" in raw:
            raise Invalid("XML 형식")
        try:
            root = ET.fromstring(raw)
        except ET.ParseError:
            raise Invalid("XML 파싱") from None
        if root.findtext("header/resultCode") not in ("00", "0", "0000"):
            raise Denied("인증·이용량·응답 코드 확인")
        body = root.find("body")
        if body is None:
            raise Invalid("본문 누락")
        try:
            count = int(body.findtext("totalCount", ""))
            current = int(body.findtext("pageNo", ""))
            width = int(body.findtext("numOfRows", ""))
        except (ValueError, TypeError):
            raise Invalid("페이지 정보") from None
        items = body.findall("items/item")
        if (current != page or not 0 <= count <= 100000 or width != size
                or total not in (None, count) or len(items) != min(size, count-len(rows))):
            raise Invalid("페이지 불일치")
        total = count
        for item in items:
            row = {k: (item.findtext(k) or "").strip() for k in FIELDS[kind].split()}
            if row["basDt"] != day:
                raise Invalid("기준일 불일치")
            if kind == "index":
                identity = (row["idxCsf"], row["idxNm"])
                if not all(identity):
                    raise Invalid("지수 식별자 누락")
            else:
                code = row["srtnCd"]
                if len(code) == 7 and code.startswith("A"):
                    code = code[1:]
                identity = code
                if not re.fullmatch("[A-Z0-9]{6}", code):
                    raise Invalid("종목 식별자")
                row["srtnCd"] = code
            if identity in rows:
                raise Invalid("중복 행")
            rows[identity] = row
        if len(rows) == total:
            return rows
        page += 1


def flags(kind, row):
    issues = []
    if kind != "index" and not re.fullmatch("[A-Z0-9]{12}", row["isinCd"]):
        issues.append("ISIN")
    if kind == "listing":
        if not row["crno"]:
            issues.append("issuer")
        return issues
    if kind == "index":
        if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", row["clpr"]) or float(row["clpr"]) <= 0:
            issues.append("index_level")
        return issues
    try:
        close, shares, cap, volume, amount, high, low, opening = (
            int(row[k]) for k in "clpr lstgStCnt mrktTotAmt trqu trPrc hipr lopr mkp".split())
    except ValueError:
        return issues + ["numeric"]
    if min(close, shares, cap) <= 0 or min(volume, amount) < 0:
        issues.append("nonpositive")
    if close * shares != cap:
        issues.append("capitalization")
    if volume == 0:
        issues.append("no_trade")
    elif not (0 < low <= min(close, opening) <= max(close, opening) <= high):
        issues.append("range")
    return issues


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS snapshots(
        scope TEXT, kind TEXT, day TEXT, fetched_utc TEXT, status TEXT,
        source_count INTEGER, payload TEXT, PRIMARY KEY(scope, kind, day))""")


def collect(db, codes, days, kinds, request, page_size=1000):
    scope = hashlib.sha256(",".join(sorted(codes)).encode()).hexdigest()
    stats = dict(saved=0, skipped=0, partial=0, pending=0, flagged=0, errors=0)
    for day in days:
        for kind in kinds:
            key = (scope, kind, day)
            if db.execute("SELECT 1 FROM snapshots WHERE scope=? AND kind=? AND day=? AND status!='pending'", key).fetchone():
                stats["skipped"] += 1
                continue
            try:
                rows = pages(kind, day, request, size=page_size)
            except Denied:
                raise
            except Invalid as exc:
                print(day, kind, str(exc))
                stats["errors"] += 1
                continue
            if kind == "index":
                wanted = {"KOSPI", "KOSDAQ"}
                def label(r):
                    return {"코스피": "KOSPI", "코스닥": "KOSDAQ"}.get(r["idxNm"], r["idxNm"].upper())
                selected = [r for r in rows.values() if label(r) in wanted]
                missing = wanted - {label(r) for r in selected}
                if len(selected) > len(wanted - missing):
                    print(day, kind, "지수명 중복")
                    stats["errors"] += 1
                    continue
            else:
                selected = [rows[c] for c in sorted(codes & rows.keys())]
                missing = codes - rows.keys()
            for row in selected:
                row["issues"] = flags(kind, row)
                stats["flagged"] += bool(row["issues"])
            payload = dict(source=SERVICES[kind], missing=sorted(missing), observations=selected)
            status = ("partial" if missing else "saved") if selected else "pending"
            with db:
                # First nonempty snapshot is immutable. Recheck incomplete dates in a new file.
                db.execute("""INSERT INTO snapshots VALUES(?,?,?,?,?,?,?)
                           ON CONFLICT(scope,kind,day) DO UPDATE SET
                           fetched_utc=excluded.fetched_utc, status=excluded.status,
                           source_count=excluded.source_count, payload=excluded.payload
                           WHERE snapshots.status='pending'""",
                           (*key, dt.datetime.now(dt.timezone.utc).isoformat(), status,
                            len(rows), json.dumps(payload, ensure_ascii=False)))
            stats[status] += 1
    return stats


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--start", type=dt.date.fromisoformat)
    cli.add_argument("--end", type=dt.date.fromisoformat)
    cli.add_argument("--codes", help="comma-separated short codes, otherwise Q3.1 catalog")
    cli.add_argument("--services", nargs="+", choices=SERVICES, default=list(SERVICES))
    cli.add_argument("--page-size", type=int, choices=(1000, 3000), default=1000)
    cli.add_argument("--live", action="store_true")
    cli.add_argument("--db", type=Path)
    args = cli.parse_args()
    now = dt.datetime.now(KST)
    end = args.end or now.date() - dt.timedelta(days=1)
    start = args.start or end - dt.timedelta(days=6)
    if start > end or end >= now.date():
        cli.error("완료된 과거 날짜 범위를 지정하세요")
    codes = set(args.codes.split(",") if args.codes is not None else json.loads(CATALOG.read_text()))
    if not codes or not all(re.fullmatch("[A-Z0-9]{6}", c) for c in codes):
        cli.error("종목코드 확인")
    days = [start + dt.timedelta(days=i) for i in range((end-start).days+1)]
    days = [d.strftime("%Y%m%d") for d in days if d.weekday() < 5]
    kinds = list(dict.fromkeys(args.services))
    print(json.dumps(dict(live=args.live, codes=len(codes), weekdays=len(days), services=kinds)))
    if not args.live:
        return
    if not args.db or Path(__file__).resolve().parents[2] in args.db.resolve().parents:
        cli.error("저장소 밖 --db 경로 필요")
    keys = {k: os.environ.get("FSC_"+k.upper()+"_SERVICE_KEY") for k in kinds}
    if not all(keys.values()):
        cli.error("선택한 서비스 인증 설정 필요")
    os.umask(0o077)
    db = sqlite3.connect(args.db)
    try:
        init(db)
        result = collect(db, codes, days, kinds, lambda k, *a: fetch(k, *a, keys[k]),
                         page_size=args.page_size)
        print(json.dumps(result))
        if result["errors"]:
            raise SystemExit(1)
    except Invalid as exc:
        cli.error(str(exc))
    finally:
        db.close()


if __name__ == "__main__":
    main()

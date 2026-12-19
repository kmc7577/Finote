#!/usr/bin/env python3
"""Finote DART 사업보고서 원본 수집기.

Finote가 이미 쓰는 2025 사업보고서 접수번호(dist/data/dart-archive.js)를 기준으로
OpenDART 공시서류 원본(document.xml)을 받아 'II. 사업의 내용'을 정리한다.

  DART_API_KEY        OpenDART 인증키. 환경변수로만 읽고 출력·파일에 남기지 않는다.
  DART_CACHE_DIR      원본 캐시 폴더(기본: 이 폴더의 .cache). 받은 ZIP은 다시 받지 않는다.

  python collect.py --plan                          # 시범 6개사 계획만 작성(네트워크 없음)
  python collect.py --codes all --plan --out plan_all
  python collect.py                                 # 시범 6개사 수집·추출 → out/
  python collect.py --codes 005930,000660 --out out_test
  python collect.py --offline                       # 캐시에 있는 원본만 다시 해석

결과: <out>/status.csv, <out>/companies/<종목코드>.json, <out>/*.csv (README의 데이터 구조 참고)
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import business  # noqa: E402
import dartdoc  # noqa: E402

COLLECTOR_VERSION = "collect-1.3.0"
ROOT = HERE.parent.parent
ARCHIVE = ROOT / "dist" / "data" / "dart-archive.js"
API = "https://opendart.fss.or.kr/api/"
PILOT = ["005930", "005380", "035420", "323410", "000020", "330590"]
VIEW = "https://dart.fss.or.kr/dsaf001/main.do?rcpNo="


# ---------------------------------------------------------------- 입력


def load_archive(path: Path = ARCHIVE) -> dict:
    """dart-archive.js의 객체 리터럴(JSON)을 읽는다. Finote 화면과 같은 기준 목록이다."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"const FinoteDartArchive\s*=\s*(\{.*\})\s*;", text, re.S)
    if not m:
        raise SystemExit(f"{path}: FinoteDartArchive를 찾지 못함")
    data = json.loads(m.group(1))
    dart = data["dart"]
    fields = dart["fields"]
    companies = []
    for row in dart["companies"]:
        c = dict(zip(fields, row))
        last = next((r for r in reversed(c.get("rows") or []) if r and r[0] == dart["year"]), None)
        companies.append({
            "code": c["code"], "name": c["name"], "market": c["market"], "ksic": c["ksic"], "ecos": c.get("ecos") or "",
            "fs": c["fs"], "rcept": c["rcept"], "year": dart["year"],
            "finote_sales_eok": last[1] if last else None,
        })
    return {"extracted": dart.get("extracted"), "year": dart["year"], "report": dart.get("report"), "companies": companies}


def select(companies: list[dict], codes: str) -> list[dict]:
    if codes == "pilot":
        want = PILOT
    elif codes == "all":
        return companies
    else:
        want = [c.strip() for c in codes.split(",") if c.strip()]
    by = {c["code"]: c for c in companies}
    missing = [w for w in want if w not in by]
    if missing:
        raise SystemExit("Finote 목록에 없는 종목코드: " + ", ".join(missing))
    return [by[w] for w in want]


def write_plan(rows: list[dict], out: Path):
    out.mkdir(parents=True, exist_ok=True)
    cols = ["code", "name", "market", "ksic", "fs", "year", "rcept", "rcept_date", "finote_sales_eok", "url", "status"]
    with open(out / "plan.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for c in rows:
            w.writerow({**{k: c.get(k, "") for k in cols}, "rcept_date": rcept_date(c["rcept"]), "url": VIEW + c["rcept"], "status": "계획 · 미수집"})


def rcept_date(rcept: str) -> str:
    return f"{rcept[:4]}-{rcept[4:6]}-{rcept[6:8]}" if re.fullmatch(r"\d{14}", rcept or "") else ""


# ---------------------------------------------------------------- OpenDART 호출


class Dart:
    def __init__(self, key: str | None, cache: Path, sleep: float, offline: bool, log):
        self.key, self.cache, self.sleep, self.offline, self.log = key, cache, sleep, offline, log
        self.calls = 0
        self.seconds = 0.0
        self._last = 0.0
        cache.mkdir(parents=True, exist_ok=True)

    def mask(self, s: str) -> str:
        return s.replace(self.key, "***") if self.key else s

    def get(self, path: str, timeout: int = 180, **params) -> bytes:
        if self.offline:
            raise RuntimeError("오프라인 모드: 네트워크 호출 안 함")
        if not self.key:
            raise RuntimeError("DART_API_KEY 없음")
        wait = self.sleep - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        url = API + path + "?" + urllib.parse.urlencode({"crtfc_key": self.key, **params})
        last_err = None
        for attempt in range(4):
            t0 = time.monotonic()
            try:
                with urllib.request.urlopen(url, timeout=timeout) as r:
                    body = r.read()
                self.calls += 1
                self.seconds += time.monotonic() - t0
                self._last = time.monotonic()
                return body
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                last_err = e
                self.calls += 1
                self._last = time.monotonic()
                time.sleep(2 * (attempt + 1))
        raise RuntimeError(self.mask(f"{path} 호출 실패: {last_err}"))

    def corp_codes(self, max_age_days: int = 30) -> dict:
        """종목코드 → 고유번호. corpCode.zip은 캐시에 두고 30일마다 갱신한다."""
        f = self.cache / "corpCode.zip"
        env = os.environ.get("DART_CORPCODE_FILE")
        if env:
            f = Path(env)
        fresh = f.exists() and (time.time() - f.stat().st_mtime) < max_age_days * 86400
        if not fresh and not self.offline and not env:
            f.write_bytes(self.get("corpCode.xml", timeout=600))
        if not f.exists():
            return {}
        z = zipfile.ZipFile(f)
        xml = z.read(z.namelist()[0]).decode("utf-8")
        out = {}
        for b in re.findall(r"<list>(.*?)</list>", xml, re.S):
            stock = (re.search(r"<stock_code>(.*?)</stock_code>", b) or [None, ""])[1].strip()
            if re.fullmatch(r"\d{6}", stock):
                out[stock] = re.search(r"<corp_code>(.*?)</corp_code>", b).group(1)
        return out

    def filings(self, corp_code: str, since: str) -> list[dict]:
        """정기공시(A) 목록. 정정 여부 판단에 쓴다. 결과는 하루 동안 캐시한다."""
        f = self.cache / "list" / f"{corp_code}_{since}.json"
        if f.exists() and (self.offline or time.time() - f.stat().st_mtime < 86400):
            return json.loads(f.read_text(encoding="utf-8"))
        body = json.loads(self.get("list.json", corp_code=corp_code, bgn_de=since, pblntf_ty="A", page_count="100"))
        if body.get("status") not in ("000", "013"):
            raise RuntimeError(f"list.json status {body.get('status')}: {body.get('message')}")
        items = body.get("list", [])
        f.parent.mkdir(exist_ok=True)
        f.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
        return items

    def document(self, rcept: str) -> tuple[bytes, bool, float]:
        """원본 ZIP. 캐시에 유효한 ZIP이 있으면 재사용한다. (내용, 캐시 사용 여부, 걸린 초)"""
        f = self.cache / "documents" / f"{rcept}.zip"
        if f.exists() and f.read_bytes()[:2] == b"PK":
            return f.read_bytes(), True, 0.0
        t0 = time.monotonic()
        body = self.get("document.xml", rcept_no=rcept)
        took = time.monotonic() - t0
        if body[:2] == b"PK":  # 오류 응답은 캐시하지 않는다
            f.parent.mkdir(exist_ok=True)
            f.write_bytes(body)
        return body, False, took


# ---------------------------------------------------------------- 보고서 선택


def resolve_filing(c: dict, dart: Dart, corp: dict, check: bool) -> dict:
    """Finote 접수번호와 최신 정정 보고서를 비교해 사용할 접수번호를 정한다."""
    info = {"corp_code": corp.get(c["code"], ""), "finote_rcept": c["rcept"], "selected_rcept": c["rcept"],
            "amendments": [], "selection": "Finote 접수번호", "list_checked": False}
    if not check or not info["corp_code"]:
        if check:
            info["selection"] += " (고유번호 없음: 정정 확인 못 함)"
        return info
    try:
        items = dart.filings(info["corp_code"], since=c["rcept"][:4] + "0101")
    except RuntimeError as e:
        info["selection"] += f" (공시 목록 확인 실패: {e})"
        return info
    info["list_checked"] = True
    mine = next((x for x in items if x.get("rcept_no") == c["rcept"]), None)
    if not mine:
        info["selection"] += " (공시 목록에 없음: 수동 확인 필요)"
        return info
    tag = re.search(r"\((\d{4}\.\d{2})\)", mine.get("report_nm", ""))
    same = [x for x in items if "사업보고서" in x.get("report_nm", "") and tag and tag.group(0) in x["report_nm"]]
    same.sort(key=lambda x: x["rcept_no"])
    info["report_nm"] = mine.get("report_nm", "")
    info["amendments"] = [{"rcept_no": x["rcept_no"], "report_nm": x["report_nm"], "rcept_dt": x.get("rcept_dt")} for x in same if x["rcept_no"] != c["rcept"]]
    # [첨부정정]·[첨부추가]는 첨부서류만 바뀐 정정이라 본문 문서가 없다(document.xml → 014). 본문 선택에서 뺀다.
    body = [x for x in same if not re.search(r"\[첨부(정정|추가)\]", x["report_nm"])]
    latest = body[-1] if body else mine
    if latest["rcept_no"] != c["rcept"]:
        info["selected_rcept"] = latest["rcept_no"]
        info["selection"] = f"최신 정정본 사용({latest['report_nm']}) · Finote 재무수치는 {c['rcept']} 기준"
    return info


# ---------------------------------------------------------------- 한 회사 처리


def process(c: dict, dart: Dart, corp: dict, args, now: str) -> tuple[dict, dict | None]:
    st = {"code": c["code"], "name": c["name"], "market": c["market"], "fs": c["fs"], "finote_rcept": c["rcept"],
          "selected_rcept": c["rcept"], "amended": "", "download": "", "cache": "", "bytes": "", "sha256": "", "seconds": "",
          "report_check": "", "business_section": "", "sections": "", "tables": "", "breakdowns": "", "matched_breakdowns": "",
          "revenue_status": "", "products": "", "error": ""}
    sel = resolve_filing(c, dart, corp, args.check_amendments)
    st["selected_rcept"] = sel["selected_rcept"]
    st["amended"] = "정정 있음" if sel["amendments"] else ("확인함" if sel["list_checked"] else "미확인")
    try:
        blob, cached, took = dart.document(sel["selected_rcept"])
        if blob[:2] != b"PK" and sel["selected_rcept"] != c["rcept"] and b"<status>014</status>" in blob:
            # 정정본에 본문 파일이 없으면 Finote 접수번호(원본)로 되돌린다
            sel["selection"] += f" → {sel['selected_rcept']} 본문 없음(014), Finote 접수번호 사용"
            sel["selected_rcept"] = c["rcept"]
            st["selected_rcept"] = c["rcept"]
            blob, cached, took = dart.document(c["rcept"])
    except RuntimeError as e:
        st.update(download="수집 실패", error=str(e))
        return st, None
    st.update(cache="재사용" if cached else "새로 받음", bytes=len(blob), sha256=hashlib.sha256(blob).hexdigest(), seconds=round(took, 1))
    try:
        filing = dartdoc.open_filing(blob, sel["selected_rcept"])
    except dartdoc.DocumentError as e:
        st.update(download=f"수집 실패({e.code})", error=str(e))
        return st, None
    st["download"] = "수집 성공"
    main = filing["main"]
    cover = dartdoc.cover_info(main["text"])
    problems = []
    if cover["report_type"] != "사업보고서":
        problems.append(f"문서 종류 {cover['report_type']}")
    if cover.get("period_months") not in (12,) and cover.get("period_months") is not None:
        problems.append(f"사업연도 {cover['period_months']}개월({cover.get('period_start')}~{cover.get('period_end')})")
    if cover.get("period_end", "")[:4] != str(c["year"]):
        problems.append(f"사업연도 종료 {cover.get('period_end')} ≠ {c['year']}")
    st["report_check"] = "정상" if not problems else " · ".join(problems)
    try:
        parsed = dartdoc.extract_business(main["text"])
    except dartdoc.DocumentError as e:
        st.update(business_section=f"파싱 실패({e.code})", error=str(e))
        return st, None
    analysis = business.analyze(parsed, cover, c["finote_sales_eok"], c["fs"])
    matched = [b for b in analysis["breakdowns"] if b.get("scope_check") == "Finote 매출과 일치"]
    sales_secs = [x for x in parsed["sections"] if x["key"] in ("products", "sales")]
    not_provided = bool(sales_secs) and all(x["tables"] == 0 and x["chars"] < 300 and re.search(r"해당\s*사항\s*(이\s*)?없", x["text"])
                                            for x in sales_secs)
    st.update(business_section="본문 추출", sections=len(parsed["sections"]), tables=len(parsed["tables"]),
              breakdowns=len(analysis["breakdowns"]), matched_breakdowns=len(matched),
              revenue_status=("공시 확인(Finote 매출과 합계 일치)" if matched else
                              "수동 검토 필요(일부 범위·다른 기준 표만 있음)" if analysis["breakdowns"] else
                              "공시 미제공(주요 제품·매출 항목이 '해당사항 없음')" if not_provided else
                              "수동 검토 필요(매출 구성 표 미검출: 공시 미제공인지 파싱 실패인지 원문 확인)"),
              products=sum(1 for p in analysis["products"] if p["judgement"] in ("제품·서비스 후보", "사업부문 후보")))
    doc = {
        "schema": "finote-dart-business/1",
        "meta": {
            "code": c["code"], "name": c["name"], "market": c["market"], "ksic": c["ksic"], "ecos": c["ecos"],
            "corp_code": sel["corp_code"] or cover.get("corp_code_in_doc", ""), "fiscal_year": c["year"],
            "report_type": cover["report_type"], "document_name": cover["document_name"], "company_name_in_doc": cover["company_name"],
            "period_start": cover.get("period_start"), "period_end": cover.get("period_end"), "period_months": cover.get("period_months"),
            "term": cover.get("term"), "rcept_no": sel["selected_rcept"], "rcept_date": rcept_date(sel["selected_rcept"]),
            "finote_rcept": c["rcept"], "is_amendment": cover["is_amendment"] or sel["selected_rcept"] != c["rcept"],
            "amendments": sel["amendments"], "selection": sel["selection"], "url": VIEW + sel["selected_rcept"],
            "source_file": main["file"], "encoding": main["encoding"], "attachments": filing["attachments"],
            "warnings": main["warnings"], "report_check": st["report_check"],
            "finote_sales_eok": c["finote_sales_eok"], "finote_fs": c["fs"],
            "collected_at": now, "collector_version": COLLECTOR_VERSION, "parser_version": dartdoc.PARSER_VERSION,
            "extractor_version": business.EXTRACTOR_VERSION, "verification": "자동 추출 · 수동 검토 전",
        },
        "sections": parsed["sections"],
        "tables": parsed["tables"],
        **analysis,
    }
    return st, doc


# ---------------------------------------------------------------- CSV 요약


def write_csv(path: Path, rows: list[dict], cols: list[str]):
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)


def read_status(path: Path) -> dict:
    if not path.exists():
        return {}
    with open(path, encoding="utf-8-sig") as f:
        return {r["code"]: r for r in csv.DictReader(f)}


def summarize(docs: list[dict], out: Path):
    sec, brk, prod, ev, kv = [], [], [], [], []
    for d in docs:
        m = d["meta"]
        base = {"code": m["code"], "name": m["name"], "rcept_no": m["rcept_no"]}
        for s in d["sections"]:
            sec.append({**base, "index": s["index"], "key": s["key"], "part": s["part"], "title": s["title"], "chars": s["chars"], "tables": s["tables"]})
        for b in d["breakdowns"]:
            for r in b["rows"]:
                brk.append({**base, "table_id": b["table_id"], "kind": b["kind"], "scope": b["scope"], "heading": b["heading"],
                            "column": b["column"], "unit": (b["unit"] or {}).get("raw", ""), "role": r["role"], "item": r["name"],
                            "amount_raw": r.get("amount_raw", ""), "amount_eok": round(r["amount_eok"], 4) if r.get("amount_eok") is not None else "",
                            "ratio_reported": r.get("ratio_reported", ""), "ratio_calc": r.get("ratio_calc", ""),
                            "sum_check": b["sum_check"], "vs_finote_sales": b.get("vs_finote_sales", ""), "scope_check": b.get("scope_check", ""),
                            "status": b["status"]})
        for p in d["products"]:
            src = p["sources"][0]
            prod.append({**base, "candidate": p["name"], "judgement": p["judgement"], "roles": " / ".join(p["roles"]),
                         "table_id": src["table_id"], "row": src["row"], "column": src["column"], "section": src["section"],
                         "sources": len(p["sources"]), "status": p["status"], "review": ""})
        for e in d["evidence"]:
            ev.append({**base, **e})
        for r in d["kv_records"]:
            kv.append({**base, "table_id": r["table_id"], "record": r["name"], "annual_rent_eok": r.get("annual_rent_eok", ""),
                       "lease_term": r.get("lease_term", ""), "fields": json.dumps(r["fields"], ensure_ascii=False)})
    write_csv(out / "sections.csv", sec, ["code", "name", "rcept_no", "index", "key", "part", "title", "chars", "tables"])
    write_csv(out / "revenue_breakdowns.csv", brk, ["code", "name", "rcept_no", "table_id", "kind", "scope", "heading", "column", "unit", "role", "item",
                                                    "amount_raw", "amount_eok", "ratio_reported", "ratio_calc", "sum_check", "vs_finote_sales", "scope_check", "status"])
    write_csv(out / "product_candidates.csv", prod, ["code", "name", "rcept_no", "candidate", "judgement", "roles", "table_id", "row", "column",
                                                     "section", "sources", "status", "review"])
    write_csv(out / "evidence.csv", ev, ["code", "name", "rcept_no", "dimension", "keyword", "sentence", "section", "section_key", "status"])
    ch = [{"code": d["meta"]["code"], "name": d["meta"]["name"], "rcept_no": d["meta"]["rcept_no"], "table_id": c["table_id"],
           "heading": c["heading"], "path": sh["path"], "share_pct": sh["share_pct"], "sum_check": c["sum_check"], "status": c["status"]}
          for d in docs for c in d.get("channel_shares", []) for sh in c["shares"]]
    write_csv(out / "channel_shares.csv", ch, ["code", "name", "rcept_no", "table_id", "heading", "path", "share_pct", "sum_check", "status"])
    write_csv(out / "kv_records.csv", kv, ["code", "name", "rcept_no", "table_id", "record", "annual_rent_eok", "lease_term", "fields"])


STATUS_COLS = ["code", "name", "market", "fs", "finote_rcept", "selected_rcept", "amended", "download", "cache", "bytes", "sha256", "seconds",
               "report_check", "business_section", "sections", "tables", "breakdowns", "matched_breakdowns", "revenue_status", "products", "error"]


def main(argv=None):
    ap = argparse.ArgumentParser(description="Finote DART 사업보고서 원본 수집기")
    ap.add_argument("--codes", default="pilot", help="pilot(기본 6개사) | all | 쉼표로 구분한 종목코드")
    ap.add_argument("--plan", action="store_true", help="계획(plan.csv)만 만든다. 네트워크를 쓰지 않는다")
    ap.add_argument("--out", default=None, help="결과 폴더 (기본: --plan이면 plan_<codes>, 아니면 out)")
    ap.add_argument("--cache", default=os.environ.get("DART_CACHE_DIR") or str(HERE / ".cache"))
    ap.add_argument("--archive", default=str(ARCHIVE))
    ap.add_argument("--sleep", type=float, default=1.0, help="API 호출 사이 최소 간격(초)")
    ap.add_argument("--limit", type=int, default=0, help="앞에서부터 N개만(분할 수집)")
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--offline", action="store_true", help="캐시만 사용")
    ap.add_argument("--no-amend-check", dest="check_amendments", action="store_false", help="정정공시 확인(list.json) 생략")
    args = ap.parse_args(argv)

    arc = load_archive(Path(args.archive))
    rows = select(arc["companies"], args.codes)
    if args.offset or args.limit:
        rows = rows[args.offset: args.offset + args.limit if args.limit else None]
    out = Path(args.out or (f"plan_{args.codes}" if args.plan and args.codes in ("pilot", "all") else "plan" if args.plan else "out"))
    if args.plan:
        write_plan(rows, out)
        print(f"계획 {len(rows)}개사 → {out / 'plan.csv'} (기준 {arc['report']} {arc['year']}, 추출 {arc['extracted']})")
        return 0

    key = os.environ.get("DART_API_KEY")
    if not key and not args.offline:
        print("DART_API_KEY가 없습니다. 캐시만 쓰려면 --offline을 붙이세요.", file=sys.stderr)
        return 2
    dart = Dart(key, Path(args.cache), args.sleep, args.offline, print)
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).isoformat(timespec="seconds")
    corp = dart.corp_codes() if args.check_amendments else {}
    out.mkdir(parents=True, exist_ok=True)
    (out / "companies").mkdir(exist_ok=True)
    # 나눠 받기(--offset/--limit)와 재실행: 같은 폴더의 이전 상태를 종목코드 기준으로 이어 쓴다
    statuses = read_status(out / "status.csv")
    for i, c in enumerate(rows, 1):
        st, doc = process(c, dart, corp, args, now)
        statuses[c["code"]] = st
        if doc:
            (out / "companies" / f"{c['code']}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"[{i}/{len(rows)}] {c['code']} {c['name']}: {st['download']} · {st['business_section'] or '-'} · "
              f"매출구성 {st['breakdowns'] or 0}(일치 {st['matched_breakdowns'] or 0}) · {st['cache']} {st['seconds']}s {st['error']}")
        write_csv(out / "status.csv", list(statuses.values()), STATUS_COLS)  # 중단돼도 진행분을 남긴다
    # 요약 CSV는 폴더에 있는 모든 회사 결과로 다시 만든다(이번 실행분만이 아님)
    docs = [json.loads(f.read_text(encoding="utf-8")) for f in sorted((out / "companies").glob("*.json"))]
    summarize(docs, out)
    run = {"collected_at": now, "codes": args.codes, "offset": args.offset, "limit": args.limit, "companies": len(rows),
           "companies_in_folder": len(docs), "api_calls": dart.calls,
           "api_seconds": round(dart.seconds, 1), "collector_version": COLLECTOR_VERSION, "parser_version": dartdoc.PARSER_VERSION,
           "extractor_version": business.EXTRACTOR_VERSION, "archive_extracted": arc["extracted"]}
    (out / "run.json").write_text(json.dumps(run, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"완료: API 호출 {dart.calls}회, 호출 시간 {dart.seconds:.1f}초 → {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

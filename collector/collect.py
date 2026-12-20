"""Finote • OpenDART 사업보고서 원문 수집과 검토용 제품 후보 생성."""

import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import time
import zipfile
from contextlib import contextmanager
from html.parser import HTMLParser
from http.client import HTTPException
from pathlib import Path
from urllib import error, parse, request

import bulk
import business
import sales_tables
from bulk import Bad, Stop, atomic
from finote_classify import classify

PILOT = "005930 005380 035420 323410 000020 330590".split()
ENDPOINT = "https://opendart.fss.or.kr/api/document.xml"
LIMIT = 64 * 1024 * 1024


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None


DOCUMENT_TIMEOUT = 120
ATTEMPTS = 3


def fetch(rcpt, key):
    """Never log a request URL: OpenDART requires the key in the query."""
    url = ENDPOINT + "?" + parse.urlencode(dict(crtfc_key=key, rcept_no=rcpt))
    client = request.build_opener(NoRedirect())
    for attempt in range(ATTEMPTS):
        try:
            bulk.before_request()
            with client.open(url, timeout=DOCUMENT_TIMEOUT) as response:
                data = response.read(LIMIT + 1)
            if len(data) > LIMIT:
                raise Bad("zip_size")
            if data.startswith(b"PK"):
                if zipfile.is_zipfile(io.BytesIO(data)):
                    return data
                if attempt == ATTEMPTS - 1:
                    raise Bad("invalid_zip")
            else:
                status = re.search(rb"<status>\s*([0-9]{3})", data, re.I)
                code = status[1].decode() if status else "unexpected_response"
                if code in ("013", "014"):
                    raise Bad("dart_" + code)
                raise Stop("dart_" + code)
        except error.HTTPError as exc:
            exc.close()
            if exc.code < 500:
                raise Stop("http_" + str(exc.code)) from None
        except (OSError, HTTPException):
            # Includes socket timeouts and interrupted chunked transfers.
            pass
        if attempt + 1 < ATTEMPTS:
            time.sleep(2 ** (attempt + 1))
    raise Stop("network_or_server")


def compact(s):
    return re.sub(r"\s+", "", s)


def norm(s):
    return " ".join(s.split())


def decode(raw):
    for enc in ("utf-8-sig", "cp949"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    raise Bad("encoding")


def read_zip(blob, rcpt, expected="사업보고서"):
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        files = [f for f in z.infolist() if f.filename.lower().endswith(".xml") and not f.is_dir()]
        exact = [f for f in files if Path(f.filename).stem == rcpt]
        if len(exact) != 1:
            raise Bad("main_xml_missing_or_ambiguous")
        f = exact[0]
        if f.file_size > LIMIT or f.flag_bits & 1:
            raise Bad("unsafe_xml")
        xml = decode(z.read(f))
        title = re.search(r"<DOCUMENT-NAME\b[^>]*>(.*?)</DOCUMENT-NAME>", xml, re.I | re.S)
        if expected and not title:
            raise Bad("title_missing")
        if expected and expected not in compact(title[1]):
            raise Bad("wrong_report")
        return xml


TOPICS = {
    "개요": "사업의개요|영업의개황",
    "제품": "주요제품|주요상품|주요서비스|영업의현황|영업의내용",
    "설비": "원재료|생산설비|영업설비",
    "매출": "매출|수주",
    "위험": "위험관리|파생거래|파생상품거래",
    "연구": "연구개발|주요계약",
    "기타": "기타참고",
}


class Sections(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active = False
        self.heading = None
        self.parts = {}
        self.order = []
        self.current = "개요"
        self.tables = []
        self.table_context = []
        self.table = None
        self.cell = None
        self.row = None
        self.span = 1

    def handle_starttag(self, t, attrs):
        if t == "title":
            self.heading = []
        if not self.active:
            return
        if t == "table":
            self.before = compact("".join(self.parts.get(self.current, [])[-5:]))[-120:]
            self.table = []
            self.covered = {}
        if self.table is not None:
            if t == "tr":
                self.row = []
            if t in ("th", "td", "te") and self.row is not None:
                self.skip_covered()
                self.cell = []
                height = dict(attrs).get("rowspan") or "1"
                self.height = int(height) if re.fullmatch("[1-9][0-9]{0,3}", height) else 1
                s = dict(attrs).get("colspan") or "1"
                self.span = int(s) if re.fullmatch("[1-9][0-9]?", s) else 1

    def skip_covered(self):
        # Offsets occupied by previous rows contain no new source text.
        while self.covered.get(len(self.row), 0) > len(self.table):
            self.row.append("")

    def handle_data(self, s):
        if self.heading is not None:
            self.heading.append(s)
            return
        if not self.active or not s.strip():
            return
        if not self.order or self.order[-1][0] != self.current:
            self.order.append([self.current, len(self.parts.get(self.current, []))])
        self.parts.setdefault(self.current, []).append(norm(s))
        if self.cell is not None:
            self.cell.append(s)

    def handle_endtag(self, t):
        if t == "section-1":
            self.active = False
        if t == "title" and self.heading is not None:
            h = compact("".join(self.heading)).upper().replace("Ⅱ", "II").replace("Ⅲ", "III")
            self.heading = None
            if re.match(r"^(?:II[.．]?|2[.．])?사업의내용", h):
                self.active = True
                self.current = "개요"
            elif re.match(r"^(?:III[.．]?|3[.．])?재무에관한사항", h) or re.match(
                r"^(?:III|IV|V|Ⅳ|Ⅴ)[.．]", h
            ):
                self.active = False
            elif self.active:
                for key, pat in TOPICS.items():
                    if re.search(pat, h):
                        self.current = key
                        break
        if t in ("td", "te", "th") and self.cell is not None:
            if self.height > 1:
                for col in range(len(self.row), len(self.row) + self.span):
                    self.covered[col] = len(self.table) + self.height
            self.row.extend([norm(" ".join(self.cell))] + [""] * (self.span - 1))
            self.cell = None
        if t == "tr" and self.row is not None and self.table is not None:
            self.skip_covered()
            if self.row:
                self.table.append(self.row)
            self.row = None
        if t == "table" and self.table is not None:
            if self.active and self.table and self.current in ("제품", "매출", "개요"):
                self.tables.append((self.current, self.table))
                self.table_context.append(self.before)
            self.table = None


# Only exact source cells are review signals. Never treat a heading as a product,
# a measured value or an investor opinion.
SIGNALS = {
    "681": r"(?:공실률|임대면적|공실면적|임대수익|임대료|임대율|임대기간)",
    "65": r"(?:보험수익|수입보험료|보험서비스손익|보험계약마진|손해율|신계약|위험보험료|투자손익)",
    "66": r"(?:영업수익|수수료|수탁액|인수실적|주간사실적|수탁수수료)",
    "41": r"(?:계약잔액|완성공사액|수주잔고|기본도급액)",
    "42": r"(?:계약잔액|완성공사액|수주잔고|기본도급액)",
    "641": r"(?:순이자마진|연체율|대출금|대출잔액|이자수익)",
}


def table_signals(tables, industry):
    pattern = next((rule for prefix, rule in SIGNALS.items() if industry.startswith(prefix)), None)
    if not pattern:
        return
    metric = re.compile(pattern + r"(?:[(][^()]{1,10}[)])?")
    seen = set()
    for index, (topic, table) in enumerate(tables, 1):
        for number, row in enumerate(table, 1):
            for column, value in enumerate(row, 1):
                label = compact(value)
                if label not in seen and metric.fullmatch(label):
                    seen.add(label)
                    yield [value, topic, index, number, column]


def extract(xml, industry="", order=None, signals=None, sales=None, statements=()):
    p = Sections()
    p.feed(re.sub(r"<(?=[A-Z][a-z])", "&lt;", xml))
    p.close()
    parts = {k: "\n".join(v) for k, v in p.parts.items() if v}
    if order is not None:
        order.extend(p.order)
    if not parts:
        raise Bad("section_missing")
    if signals is not None:
        signals.extend(table_signals(p.tables, industry))
    found = {}
    seen = set()

    def add(value, row_no, column):
        key = compact(value)
        if not 2 <= len(value) <= 90 or not re.search("[가-힣a-zA-Z]", value):
            return
        if value[0] in "=+-@" or key in seen or key == compact(column):
            return
        if re.fullmatch(
            "기타.*|합계|계|소계|총계|국내|해외|내수|수출|제품|상품|용역|서비스|품목|사업부문|구분|매출액",
            key,
        ):
            return
        if key.endswith("부문") and compact(column) != "사업부문":
            return
        if re.search(r"내부거래(?:제거|조정|등|$)|연결조정|부문합계(?:[(]주[0-9]+[)])?$", key):
            return
        if key in {"단순합계", "매출총계", "내수단가", "수출단가", "매출에누리등"}:
            return
        seen.add(key)
        found[value] = [topic, idx, row_no, column]

    for idx, (topic, table) in enumerate(p.tables, 1):
        first = list(map(compact, table[0]))
        # 수주잔고 표의 품목은 개별 프로젝트 식별자인 경우가 많다.
        headings = {compact(cell) for row in table[:3] for cell in row}
        if ("수주잔고" in headings and headings.intersection({"수주일자", "수주총액"})) or (
            "공사명" in headings and "발주처" in headings
        ):
            continue
        if "구분" in first:
            # A marketing-mix table may contain 제품 in its first data row.
            j = first.index("구분")
            if {"판촉", "가격"} <= {compact(row[j]) for row in table[1:] if len(row) > j}:
                continue
        if industry.startswith("681") and first[:1] == ["대상자산"] and len(first) == 2:
            labels = [compact(row[0]) for row in table[1:] if row]
            if any(x.startswith("임차인") for x in labels) and any(
                x.startswith("임대료") for x in labels
            ):
                add(table[0][1], 1, table[0][0])
            continue
        if industry.startswith("66") and {"사업부문", "설명", "영업수익"} <= set(first):
            j = first.index("사업부문")
            for n, row in enumerate(table[1:], 2):
                if len(row) == len(first):
                    add(row[j], n, table[0][j])
            continue
        if industry.startswith("641") and topic == "제품" and first == ["구분", "내용"]:
            if any(
                re.search("예금|적금|대출|송금|주식계좌|신용카드", compact(" ".join(row)))
                for row in table[1:]
            ):
                for n, row in enumerate(table[1:], 2):
                    if len(row) == 2 and row[1]:
                        add(row[0], n, table[0][0])
            continue
        if industry.startswith("681") and topic == "제품" and len(first) == 2 and first[0] == "구분":
            labels = {compact(row[0]) for row in table[1:] if row}
            if any("위치" in x or "소재지" in x for x in labels) and any(
                "임대" in x or "임차인" in x for x in labels
            ):
                if first[1] not in {"내용", "주요내용", "상세내용", "내역", "비고", "세부내용", "항목"}:
                    add(table[0][1], 1, "임대자산(표 머리글)")
                else:
                    for n, row in enumerate(table[1:], 2):
                        if len(row) == 2 and compact(row[0]) in {
                            "자산명",
                            "건물명",
                            "건물명칭",
                            "물건명",
                            "부동산명",
                            "명칭",
                        }:
                            add(row[1], n, row[0])
                continue
        for i, header in enumerate(table[:5]):
            cols = [
                j
                for j, x in enumerate(header)
                if re.fullmatch(
                    r"(?:주요)?(?:품목명?|제품명?|상품명?|서비스명?|제품및서비스|제품/서비스)",
                    compact(x),
                )
            ]
            if i == 0 and "사업부문" in first:
                if industry.startswith("49") and any(x.startswith("매출액") for x in first):
                    cols.extend(j for j, x in enumerate(first) if x == "매출유형,품목등")
                if industry.startswith("47") and "매출유형" in first:
                    cols.extend(j for j, x in enumerate(first) if x == "주요재화및서비스")
            if i == 0 and industry.startswith("582") and {"IP", "플랫폼", "수익모델"} <= set(first):
                cols.extend(j for j, x in enumerate(first) if x == "게임명")
            if industry.startswith(("41", "42")):
                cols.extend(j for j, x in enumerate(header) if compact(x) == "주요생산및판매제품유형")
            if not cols:
                continue
            for n, row in enumerate(table[i + 1 :], i + 2):
                # 병합 위치를 복원해도 폭이 맞지 않는 행은 제외한다.
                if len(header) != len(row):
                    continue
                for j in cols:
                    add(row[j], n, header[j])
            break
    if not found:
        for i, j, k, column in sales_tables.fallback_cells(p.tables, industry):
            topic, table = p.tables[i]
            idx = i + 1
            add(table[j][k], j + 1, column)
    if sales is not None and not industry.startswith(("64", "65", "66", "681")):
        period = business.cover_period(xml)
        if period:
            year, term = period
            for idx, (topic, table) in enumerate(p.tables, 1):
                if topic != "제품":
                    continue
                group = sales_tables.sales_table(
                    table, p.table_context[idx - 1], year, term, statements
                )
                if group:
                    sales.append([[year, "II 제품", f"대상표 {idx}", *r] for r in group])
    return parts, found


@contextmanager
def csv_output(path):
    tmp = path.with_suffix(path.suffix + ".part")
    with tmp.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)

        def write(row):
            writer.writerow(
                [
                    "'" + v if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@")) else v
                    for v in row
                ]
            )

        yield write
    tmp.replace(path)


def write_csv(path, rows):
    with csv_output(path) as write:
        for row in rows:
            write(row)


def select(path, codes):
    try:
        rows = list(map(json.loads, path.read_text(encoding="utf8").splitlines()))
    except FileNotFoundError:
        raise Bad("input_missing: python snapshot.py 또는 --input 경로 확인") from None
    except ValueError:
        raise Bad("invalid_manifest") from None
    if not rows or any(
        not isinstance(row, list)
        or len(row) < 4
        or not all(isinstance(v, str) and v.strip() for v in row[:4])
        for row in rows
    ):
        raise Bad("invalid_manifest")
    by = {x[0]: x for x in rows}
    if (
        not rows
        or len(by) != len(rows)
        or any(not re.fullmatch("[0-9]{6}", x[0]) or not re.fullmatch("[0-9]{14}", x[3]) for x in rows)
    ):
        raise Bad("invalid_manifest")
    if len({x[3] for x in rows}) != len(rows):
        raise Bad("receipt_conflict")
    if codes == "all":
        return rows
    ids = PILOT if codes == "pilot" else list(dict.fromkeys(codes.split(",")))
    if not set(ids) <= set(by):
        raise Bad("unknown_code")
    return [by[k] for k in ids]


def parse_annual(job):
    c, name, k, r = job.meta
    if job.src.stat().st_size > LIMIT:
        raise Bad("zip_size")
    order = []
    raw = job.src.read_bytes()
    xml = read_zip(raw, r)
    signals = []
    statements = []
    metrics = business.extract_business(xml, k, name, statements)
    sales = [] if not any(r[5] != "" for r in metrics) else None
    parts, found = extract(xml, k, order, signals, sales, statements)
    if sales and len(sales) == 1:
        metrics.extend(sales[0])
    digest = hashlib.sha256(raw).hexdigest()
    items = []
    for item, meta in found.items():
        tag = classify([c, name, k, r, "", []], [item])[5]
        items.append([c, r, item, name, *meta, tag, ""])
    bulk.json_file(
        job.dest,
        dict(
            code=c,
            receipt=r,
            sections=parts,
            section_order=order,
            zip_sha256=digest,
            candidates=items,
            signals=signals,
            business_review=metrics,
            statements=statements,
        ),
    )
    return ("review" if items else "no_candidates"), [" / ".join(parts), items, signals, metrics, statements]


COLUMNS = [
    "종목코드",
    "접수번호",
    "항목",
    "기업명",
    "구역",
    "대상표 순번",
    "행",
    "열 제목",
    "분류 단서",
    "승인",
]


def protect_reviews(path):
    if not path.exists():
        return
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = csv.reader(f)
        if next(rows, None) != COLUMNS or any(
            len(row) != len(COLUMNS) or row[-1].strip() for row in rows
        ):
            raise Stop("검토 기록 보호: candidates.csv를 reviewed.csv로 옮기거나 새 --out을 지정하세요.")


def review_note(state, industry, items):
    if state == "pending":
        return "미처리 · progress.json에서 중단 사유와 원문 보유 여부 확인"
    if state == "no_candidates":
        return "본문 확인 · 자동 후보 없음, II장 직접 검토"
    if state != "review":
        return "수집 또는 분석 실패 · 오류 코드 확인"
    if industry.startswith("65") and not any("보험" in row[2] for row in items):
        return "보험 관련 후보 누락 가능 · 본업 확인"
    if industry.startswith("681"):
        return "임대자산과 실제 결산 기간 확인"
    if len(items) > 30:
        return "후보가 많음 · 중복과 핵심 사업 확인"
    return "원문과 핵심 사업 대조 전"


def run(a):
    rows = select(a.input, a.codes)
    out = a.out
    with bulk.session(a):
        if not a.plan:
            protect_reviews(out / "candidates.csv")
        with csv_output(out / "plan.csv") as write:
            write(["종목코드", "기업명", "접수번호", "원문"])
            for c, n, k, r, *_ in rows:
                write([c, n, r, "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + r])
        if a.plan:
            print("계획", len(rows))
            return 0
        jobs = [
            bulk.Job(row[3], a.cache / (row[3] + ".zip"), a.cache / (row[3] + ".json"), row[:4])
            for row in rows
        ]

        def download(receipt):
            key = os.getenv("DART_API_KEY", "").strip()
            if not re.fullmatch("[a-zA-Z0-9]{40}", key):
                raise Stop("key_missing_or_invalid")
            return fetch(receipt, key)

        results = bulk.execute(
            a,
            jobs,
            "annual",
            parse_annual,
            None if a.offline else download,
            ("collect.py", "finote_classify.py", "business.py", "segment_tables.py", "sales_tables.py"),
        )
        failed = count = 0
        with (
            csv_output(out / "status.csv") as status,
            csv_output(out / "candidates.csv") as candidate,
            csv_output(out / "signals.csv") as signal,
            csv_output(out / "business.csv") as metric,
            csv_output(out / "statements.csv") as statement,
        ):
            signal(
                [
                    "종목코드",
                    "기업명",
                    "접수번호",
                    "지표 표기",
                    "구역",
                    "대상표 순번",
                    "행",
                    "열",
                    "원문",
                ]
            )
            status(
                [
                    "종목코드",
                    "기업명",
                    "접수번호",
                    "상태",
                    "출처",
                    "추출 구역",
                    "후보 수",
                    "확인 사항",
                    "원문",
                    "지표 표기 수",
                ]
            )
            metric(["종목코드", "기업명", "접수번호", *business.COLUMNS, "원문"])
            statement(["종목코드", "기업명", "접수번호", "결산연도", "범위", "기수", "표제",
                       "위치", "계정", "당기 금액", "단위", "원문"])
            candidate(COLUMNS)
            for job, state, source, data in results:
                c, name, industry, r = job.meta
                topics, items, signals, metrics, statements = data or ("", [], [], [], [])
                failed += data is None
                url = "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + r
                for entry in statements:
                    statement([c, name, r, *entry, url])
                for entry in metrics:
                    metric([c, name, r, *entry, url])
                for entry in signals:
                    signal([c, name, r, *entry, url])
                status(
                    [
                        c,
                        name,
                        r,
                        state,
                        source,
                        topics,
                        len(items) if data is not None else "",
                        review_note(state, industry, items),
                        url,
                        len(signals) if data is not None else "",
                    ]
                )
                for row in items:
                    candidate(row)
                    count += 1
        print("후보", count)
        return 2 if failed else 0


def approve(a):
    # A reviewed CSV is editable. Match approved rows to the parsed cells and
    # the original ZIP, not just to a valid receipt and ticker.
    allowed = {(r[0], r[3]) for r in select(a.input, "all")}
    with bulk.session(a):
        selected = {}
        verified = {}
        with a.approve.open(encoding="utf-8-sig", newline="") as f:
            rows = csv.reader(f)
            if next(rows, None) != COLUMNS:
                raise Bad("invalid_review_header")
            for row in rows:
                if len(row) != len(COLUMNS):
                    raise Bad("invalid_review")
                if row[-1].strip() != "승인":
                    continue
                code, receipt, item = row[:3]
                if (code, receipt) not in allowed:
                    raise Bad("invalid_review")
                if receipt not in verified:
                    try:
                        doc = json.loads((a.cache / (receipt + ".json")).read_text(encoding="utf8"))
                        raw = a.cache / (receipt + ".zip")
                        if (
                            doc["code"] != code
                            or doc["receipt"] != receipt
                            or raw.stat().st_size > LIMIT
                            or doc["zip_sha256"] != hashlib.sha256(raw.read_bytes()).hexdigest()
                        ):
                            raise Bad("stale_review")
                        verified[receipt] = {
                            tuple(map(str, candidate[:-1])) for candidate in doc["candidates"]
                        }
                    except (OSError, ValueError, KeyError, TypeError):
                        raise Bad("review_source_missing_or_invalid") from None
                if tuple(row[:-1]) not in verified[receipt]:
                    raise Bad("unverified_candidate")
                selected[code, receipt, item] = None
        target = a.out / "products.csv"
        if target.exists():
            old = target.read_bytes()
            backup = a.out / ("products-" + hashlib.sha256(old).hexdigest()[:16] + ".csv")
            if not backup.exists():
                atomic(backup, old)
        write_csv(target, [["종목코드", "접수번호", "항목"], *selected])
        print("승인", len(selected))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--input", type=Path, default=Path("inputs.jsonl"))
    ap.add_argument("--codes", default="pilot", help="pilot, all 또는 쉼표로 나눈 종목코드")
    ap.add_argument("--cache", type=Path, default=Path("cache"))
    ap.add_argument("--out", type=Path, default=Path("output"))
    ap.add_argument("--limit", type=int, default=50)
    ap.add_argument("--delay", type=float, default=1.0)
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--offline", action="store_true")
    mode.add_argument("--plan", action="store_true")
    mode.add_argument("--approve", type=Path)
    bulk.options(ap)
    a = ap.parse_args()
    if not 1 <= a.limit <= 10000 or not 0.5 <= a.delay <= 600:
        ap.error("limit 1~10000, delay 0.5~600")
    try:
        sys.exit(approve(a) if a.approve else run(a))
    except (Bad, Stop) as e:
        sys.exit(str(e))
    except KeyboardInterrupt:
        sys.exit(130)

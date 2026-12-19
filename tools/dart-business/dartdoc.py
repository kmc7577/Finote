"""OpenDART 공시서류 원본(document.xml) 해석기.

표준 라이브러리만 사용한다. 사업보고서 ZIP에서 본문 XML을 고르고, 'II. 사업의 내용'을
하위 항목별로 나눈 뒤 표를 행·열 격자로 펼친다. 추론은 하지 않는다. 여기서 만드는 값은
원문에 있는 문자·숫자와 그 위치(항목, 표 번호, 행, 열)다.
"""
from __future__ import annotations

import html
import io
import re
import zipfile
from dataclasses import dataclass, field

PARSER_VERSION = "dartdoc-1.1.0"

# ---------------------------------------------------------------- ZIP · 인코딩


class DocumentError(Exception):
    """원본 파일이 사업보고서 본문으로 쓸 수 없을 때. code는 상태 기록용이다."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def decode_xml(raw: bytes) -> tuple[str, str, list[str]]:
    """선언된 인코딩을 먼저 쓰고, 실패하면 cp949 → utf-8(대체문자) 순으로 읽는다."""
    warnings: list[str] = []
    if raw.startswith(b"\xef\xbb\xbf"):
        raw = raw[3:]
    m = re.search(rb'encoding\s*=\s*["\']([A-Za-z0-9_\-]+)["\']', raw[:300])
    declared = m.group(1).decode("ascii").lower() if m else "utf-8"
    aliases = {"euc-kr": "cp949", "ks_c_5601-1987": "cp949", "ksc5601": "cp949"}
    for enc in dict.fromkeys([aliases.get(declared, declared), "utf-8", "cp949"]):
        try:
            text = raw.decode(enc)
            if enc != aliases.get(declared, declared):
                warnings.append(f"선언 인코딩 {declared} 실패, {enc}로 읽음")
            return text, enc, warnings
        except (UnicodeDecodeError, LookupError):
            continue
    warnings.append("인코딩 판별 실패: utf-8 대체문자 사용")
    return raw.decode("utf-8", "replace"), "utf-8-replace", warnings


def open_filing(blob: bytes, rcept_no: str) -> dict:
    """document.xml 응답(ZIP)을 열어 본문 XML과 첨부 목록을 돌려준다.

    OpenDART는 오류 시 ZIP이 아니라 <result><status>…</status></result> XML을 준다.
    """
    if not blob.startswith(b"PK"):
        text = blob[:2000].decode("utf-8", "replace")
        st = re.search(r"<status>(\d+)</status>", text)
        msg = re.search(r"<message>(.*?)</message>", text)
        raise DocumentError(
            "api-" + (st.group(1) if st else "not-zip"),
            msg.group(1) if msg else "ZIP이 아닌 응답",
        )
    try:
        zf = zipfile.ZipFile(io.BytesIO(blob))
    except zipfile.BadZipFile as e:
        raise DocumentError("bad-zip", str(e)) from e
    names = [n for n in zf.namelist() if n.lower().endswith(".xml")]
    if not names:
        raise DocumentError("no-xml", "ZIP 안에 XML이 없음")
    docs = []
    for n in names:
        text, enc, warns = decode_xml(zf.read(n))
        dn = re.search(r"<DOCUMENT-NAME[^>]*?(?:ACODE=\"(\w+)\")?[^>]*>(.*?)</DOCUMENT-NAME>", text[:5000], re.S)
        docs.append({"file": n, "text": text, "encoding": enc, "warnings": warns,
                     "doc_name": clean(dn.group(2)) if dn else "", "acode": dn.group(1) if dn and dn.group(1) else ""})
    # 본문: 접수번호와 같은 이름 → 문서명이 사업보고서 → 가장 큰 파일
    main = next((d for d in docs if d["file"] == f"{rcept_no}.xml"), None)
    if main is None:
        main = next((d for d in docs if "사업보고서" in d["doc_name"]), None)
    if main is None:
        main = max(docs, key=lambda d: len(d["text"]))
    attachments = [{"file": d["file"], "doc_name": d["doc_name"], "chars": len(d["text"])} for d in docs if d is not main]
    return {"main": main, "attachments": attachments}


# ---------------------------------------------------------------- 표지 정보

ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10, "XI": 11, "XII": 12,
         "Ⅰ": 1, "Ⅱ": 2, "Ⅲ": 3, "Ⅳ": 4, "Ⅴ": 5}


def clean(s: str) -> str:
    s = re.sub(r"<[^>]+>", " ", s)
    s = html.unescape(s).replace("\xa0", " ").replace("\u3000", " ")
    return re.sub(r"\s+", " ", s).strip()


def cover_info(text: str) -> dict:
    """표지에서 문서명, 회사명, 사업연도, 기수, 정정 여부를 읽는다."""
    # 정정 보고서는 표지 앞에 정정 내역(<CORRECTION>)과 확인서(SECTION-1)가 먼저 온다. 표지 블록을 우선 읽는다.
    cover = re.search(r"<COVER\b.*?</COVER>", text[:400000], re.S)
    head_end = text.find("<SECTION-1")
    head = text[: head_end if head_end > 0 else 60000]
    flat = clean(cover.group(0) if cover else head)
    info: dict = {}
    m = re.search(r"<DOCUMENT-NAME[^>]*>(.*?)</DOCUMENT-NAME>", head, re.S)
    info["document_name"] = clean(m.group(1)) if m else ""
    m = re.search(r'<COMPANY-NAME(?:\s+AREGCIK="(\d+)")?[^>]*>(.*?)</COMPANY-NAME>', head, re.S)
    info["company_name"] = clean(m.group(2)) if m else ""
    info["corp_code_in_doc"] = m.group(1) if m and m.group(1) else ""
    date = r"(\d{4})\s*(?:년|[.\-/])\s*(\d{1,2})\s*(?:월|[.\-/])\s*(\d{1,2})\s*일?"
    m = re.search(date + r"\s*부터\s*" + date + r"\s*까지", flat)
    if m:
        y1, m1, d1, y2, m2, d2 = (int(x) for x in m.groups())
        info["period_start"] = f"{y1:04d}-{m1:02d}-{d1:02d}"
        info["period_end"] = f"{y2:04d}-{m2:02d}-{d2:02d}"
        info["period_months"] = (y2 - y1) * 12 + (m2 - m1) + (1 if d2 >= 28 else 0)
    m = re.search(r"제\s*(\d+)\s*기", flat)
    info["term"] = int(m.group(1)) if m else None
    dn = info["document_name"]
    info["is_amendment"] = bool(re.search(r"정정", dn)) or "<CORRECTION" in text[:400000] or bool(re.search(r"<TITLE[^>]*>[^<]*정정신고", text[:200000]))
    info["report_type"] = ("분기보고서" if "분기" in dn else "반기보고서" if "반기" in dn else
                           "사업보고서" if "사업보고서" in dn else dn or "미확인")
    return info


# ---------------------------------------------------------------- 태그 트리


@dataclass
class Node:
    tag: str
    attrs: dict = field(default_factory=dict)
    children: list = field(default_factory=list)  # Node 또는 str

    def text(self) -> str:
        out = []
        for c in self.children:
            if isinstance(c, str):
                out.append(c)
            elif c.tag in ("BR",):
                out.append("\n")
            else:
                t = c.text()
                out.append(t + ("\n" if c.tag in ("P", "TITLE", "TR") else ""))
        return "".join(out)


TAG_RE = re.compile(r"<(/?)([A-Za-z][A-Za-z0-9\-]*)((?:\s+[^<>]*?)?)\s*(/?)>|<!--.*?-->|<\?.*?\?>", re.S)
ATTR_RE = re.compile(r'([A-Za-z][\w\-]*)\s*=\s*"([^"]*)"')
VOID = {"BR", "IMG", "COL", "PGBRK", "EXTRACTION"}


def parse_tree(fragment: str) -> Node:
    """잘못 닫힌 태그가 있어도 멈추지 않는 관대한 트리 생성기."""
    root = Node("ROOT")
    stack = [root]
    pos = 0
    for m in TAG_RE.finditer(fragment):
        if m.start() > pos:
            stack[-1].children.append(html.unescape(fragment[pos:m.start()]))
        pos = m.end()
        if m.group(2) is None:  # 주석·처리지시
            continue
        closing, tag, attrs, selfclose = m.group(1), m.group(2).upper(), m.group(3) or "", m.group(4)
        if closing:
            if any(n.tag == tag for n in stack[1:]):
                while stack[-1].tag != tag:
                    stack.pop()
                stack.pop()
            continue
        node = Node(tag, {k.upper(): v for k, v in ATTR_RE.findall(attrs)})
        stack[-1].children.append(node)
        if not selfclose and tag not in VOID:
            stack.append(node)
    if pos < len(fragment):
        stack[-1].children.append(html.unescape(fragment[pos:]))
    return root


# ---------------------------------------------------------------- 표


def cell_text(n: Node) -> str:
    return re.sub(r"\s+", " ", n.text().replace("\xa0", " ")).strip()


def table_grid(t: Node) -> list[list[str]]:
    """ROWSPAN·COLSPAN을 펼친 격자. 병합 셀 값은 덮이는 모든 칸에 복제한다."""
    rows = []

    def walk(n: Node):
        for c in n.children:
            if isinstance(c, Node):
                if c.tag == "TR":
                    rows.append(c)
                elif c.tag != "TABLE":  # 중첩 표는 셀 글자로만 남긴다
                    walk(c)

    walk(t)
    grid: list[list[str]] = []
    pending: dict[tuple[int, int], str] = {}
    for r_i, tr in enumerate(rows):
        row: list[str] = []
        col = 0

        def fill():
            nonlocal col
            while (r_i, col) in pending:
                row.append(pending.pop((r_i, col)))
                col += 1

        for td in tr.children:
            if not isinstance(td, Node) or td.tag not in ("TD", "TH", "TE", "TU"):
                continue
            fill()
            v = cell_text(td)
            try:
                cs = max(1, int(td.attrs.get("COLSPAN", "1")))
                rs = max(1, int(td.attrs.get("ROWSPAN", "1")))
            except ValueError:
                cs, rs = 1, 1
            for _ in range(min(cs, 60)):
                row.append(v)
                for j in range(1, min(rs, 500)):
                    pending[(r_i + j, col)] = v
                col += 1
        fill()
        grid.append(row)
    width = max((len(r) for r in grid), default=0)
    return [r + [""] * (width - len(r)) for r in grid]


UNIT_WORDS = [("십억원", 1e9), ("백만원", 1e6), ("천만원", 1e7), ("억원", 1e8), ("조원", 1e12), ("천원", 1e3),
              ("백만달러", None), ("천달러", None), ("달러", None), ("USD", None), ("원", 1.0)]
# 괄호 안의 '(단위 : 억원, %)' 또는 짧은 줄 머리의 '단위: 백만원'만 단위로 본다. 본문 속 '단위'는 무시한다.
UNIT_RE = re.compile(r"(?:[\(\[（]\s*(?:금액\s*)?단\s*위\s*[:：]\s*([^)\]）\n]{1,40})[\)\]）]"
                     r"|^\s*(?:금액\s*)?단\s*위\s*[:：]\s*([^\n]{1,30})$)", re.M)


def parse_unit(s: str) -> dict | None:
    """'(단위 : 억원, %)' → {'raw':'억원, %','money':'억원','multiplier':1e8}.

    원화가 아닌 단위는 multiplier를 None으로 둔다(환산하지 않는다).
    """
    m = None
    for m in UNIT_RE.finditer(s):
        pass
    if not m:
        return None
    raw = (m.group(1) or m.group(2) or "").strip().rstrip(")")
    compact = raw.replace(" ", "")
    for word, mult in UNIT_WORDS:
        if word in compact:
            return {"raw": raw, "money": word, "multiplier": mult}
    return {"raw": raw, "money": None, "multiplier": None}


NUM_RE = re.compile(r"^[\(（]?\s*([△▲\-−–]?)\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(\.[0-9]+)?\s*[\)）]?\s*(%|％)?$")


def parse_number(s: str) -> dict | None:
    """공시 숫자 해석. △·괄호·음수 부호, 천 단위 쉼표, %를 처리한다. '-'는 값 없음."""
    v = re.sub(r"\s*([,.%％△▲\-−–()（）])\s*", r"\1", s.strip())
    if " " in v:
        return None
    if v in ("", "-", "–", "−", "―", "N/A", "해당없음"):
        return None
    m = NUM_RE.match(v)
    if not m:
        return None
    neg = bool(m.group(1)) or (v.startswith("(") and v.endswith(")"))
    num = float(m.group(2).replace(",", "") + (m.group(3) or ""))
    return {"value": -num if neg else num, "percent": bool(m.group(4))}


# ---------------------------------------------------------------- 사업의 내용 분해

SECTION_KEYS = [
    ("overview", r"사업의\s*개요"),
    ("products", r"주요\s*제품|주요\s*상품|주요\s*서비스"),
    ("materials", r"원재료|생산설비"),
    ("sales", r"매출\s*및\s*수주|매출\s*실적|수주\s*상황"),
    ("risk", r"위험관리|파생"),
    ("contracts_rnd", r"주요\s*계약|연구개발"),
    ("operations", r"영업의\s*현황|영업\s*실적|영업의\s*종류"),
    ("facilities", r"영업설비"),
    ("other", r"기타\s*참고|재무건전성|그\s*밖의"),
]


def section_key(title: str) -> str:
    t = re.sub(r"^\s*\d+\s*[.．]\s*", "", title)
    t = re.sub(r"^\((?:제조서비스업|금융업)\)", "", t)
    for key, pat in SECTION_KEYS:
        if re.search(pat, t):
            return key
    return "unknown"


def section_part(title: str) -> str:
    m = re.search(r"\((제조서비스업|금융업)\)", title)
    return m.group(1) if m else ""


BUSINESS_TITLE = re.compile(r"^\s*(?:II|Ⅱ|2)\s*[.．]\s*사업의\s*내용")


def find_business_section(text: str) -> tuple[int, int, str] | None:
    """'II. 사업의 내용' SECTION-1의 시작·끝 위치. 없으면 제목만으로 찾는다."""
    for m in re.finditer(r"<SECTION-1\b[^>]*>\s*<TITLE[^>]*>(.*?)</TITLE>", text, re.S):
        title = clean(m.group(1))
        if BUSINESS_TITLE.search(title) or re.fullmatch(r"사업의\s*내용", title):
            end = text.find("<SECTION-1", m.end())
            return m.start(), end if end > 0 else len(text), "section-1"
    m = re.search(r"<TITLE[^>]*>\s*(?:II|Ⅱ)\s*[.．]\s*사업의\s*내용\s*</TITLE>", text)
    if m:
        nxt = re.search(r"<TITLE[^>]*>\s*(?:III|Ⅲ)\s*[.．]", text[m.end():])
        return m.start(), m.end() + nxt.start() if nxt else len(text), "title-only"
    return None


HEADING_RE = re.compile(r"^\s*(?:[가-하]\s*[.．)]|\(\s*\d{1,2}\s*\)|\d{1,2}\s*[.．)]|[①-⑳]|[■□▶◆●○]|[ⅰ-ⅹ]\s*[.．)])\s*\S")


@dataclass
class Block:
    kind: str  # 'text' | 'table'
    text: str = ""
    grid: list = field(default_factory=list)
    border: str = ""


def flatten(node: Node, out: list[Block]):
    """섹션 안의 글과 표를 문서 순서대로 펼친다."""
    buf: list[str] = []

    def flush():
        s = "".join(buf)
        buf.clear()
        s = re.sub(r"[ \t\xa0]+", " ", s)
        lines = [ln.strip() for ln in s.split("\n")]
        s = "\n".join(ln for ln in lines if ln)
        if s:
            out.append(Block("text", text=s))

    def walk(n: Node):
        for c in n.children:
            if isinstance(c, str):
                buf.append(c)
            elif c.tag == "TABLE":
                flush()
                out.append(Block("table", grid=table_grid(c), border=c.attrs.get("BORDER", "")))
            elif c.tag in ("SECTION-2", "SECTION-3"):
                flush()
                walk(c)
                flush()
            elif c.tag in ("BR",):
                buf.append("\n")
            elif c.tag in ("IMAGE", "IMG", "IMG-CAPTION"):
                continue
            else:
                walk(c)
                if c.tag in ("P", "TITLE", "SPAN", "LIBRARY"):
                    buf.append("\n")

    walk(node)
    flush()


def is_unit_only(grid: list[list[str]]) -> bool:
    cells = [c for r in grid for c in r if c]
    return 0 < len(grid) <= 2 and all(len(c) <= 60 for c in cells) and any(re.search(r"단\s*위", c) for c in cells)


def is_note_only(grid: list[list[str]]) -> bool:
    cells = [c for r in grid for c in dict.fromkeys(r) if c]
    return bool(cells) and all(re.match(r"^\s*(※|\*|주\s*\d*\)|\[|\(주\d)", c) for c in cells)


def extract_business(text: str) -> dict:
    """사업의 내용 전체를 항목·표 단위로 정리한다."""
    loc = find_business_section(text)
    if not loc:
        raise DocumentError("no-business-section", "'사업의 내용' 항목을 찾지 못함")
    s, e, how = loc
    frag = text[s:e]
    root = parse_tree(frag)
    sec1 = next((c for c in root.children if isinstance(c, Node)), root)
    subsections: list[Node] = []

    def collect(n: Node):
        for c in n.children:
            if isinstance(c, Node):
                if c.tag == "SECTION-2":
                    subsections.append(c)
                else:
                    collect(c)

    collect(sec1)
    if not subsections:  # 하위 항목 태그가 없는 양식: 전체를 하나로 본다
        subsections = [sec1]

    sections, tables = [], []
    for s_i, sub in enumerate(subsections):
        title_node = next((c for c in sub.children if isinstance(c, Node) and c.tag == "TITLE"), None)
        title = clean(title_node.text()) if title_node else ("사업의 내용" if sub is sec1 else "")
        blocks: list[Block] = []
        flatten(Node("WRAP", children=[c for c in sub.children if c is not title_node]), blocks)
        key, part = section_key(title), section_part(title)
        lines_out: list[str] = []
        heading = ""
        recent: list[str] = []
        pending_unit = None
        pending_notes: list[str] = []
        last_table = None
        for b in blocks:
            if b.kind == "text":
                for ln in b.text.split("\n"):
                    lines_out.append(ln)
                    if HEADING_RE.match(ln) and len(ln) <= 80:
                        heading = ln
                    recent = (recent + [ln])[-3:]
                    u = parse_unit(ln)
                    if u:
                        pending_unit = u
                    if last_table is not None and re.match(r"^\s*(※|\*|주\s*\d*\))", ln):
                        last_table["notes"].append(ln)
                continue
            g = b.grid
            if not g:
                continue
            first = [c for c in dict.fromkeys(g[0]) if c]
            if len(g) > 1 and len(first) == 1 and parse_unit(first[0]) and len(first[0]) <= 40:
                pending_unit = parse_unit(first[0])
                g = g[1:]
            if is_unit_only(g):
                pending_unit = parse_unit(" ".join(c for r in g for c in r)) or pending_unit
                extra = [c for r in g for c in r if c and not re.search(r"단\s*위", c)]
                if extra:
                    recent = (recent + extra)[-3:]
                continue
            if is_note_only(g) and last_table is not None:
                last_table["notes"].extend(dict.fromkeys(c for r in g for c in r if c))
                lines_out.extend(dict.fromkeys(c for r in g for c in r if c))
                continue
            caption = " / ".join(dict.fromkeys(x for x in recent[-2:] if x))
            t = {
                "id": f"s{s_i + 1}t{len([x for x in tables if x['section_index'] == s_i]) + 1}",
                "section_index": s_i, "section_key": key, "section_title": title, "part": part,
                "heading": heading, "caption": caption[-200:],
                "unit": pending_unit or parse_unit(caption),
                "rows": g, "notes": [], "border": b.border,
            }
            tables.append(t)
            last_table = t
            pending_unit = None
            recent = []
            lines_out.append(f"[표 {t['id']}]")
            lines_out.extend(" | ".join(dict.fromkeys(r)) for r in g)
        body = "\n".join(lines_out)
        sections.append({"index": s_i, "key": key, "part": part, "title": title, "chars": len(body),
                         "tables": sum(1 for t in tables if t["section_index"] == s_i), "text": body})
    return {"locator": how, "span": [s, e], "sections": sections, "tables": tables}

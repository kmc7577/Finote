"""Bounded offline extraction of DART statement and business table cells."""
from calendar import monthrange
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from hashlib import sha256
from io import BytesIO
import re
from zipfile import ZipFile

from lxml import etree

MAX_XML_BYTES = 50_000_000
VERSION = "q4-dart-1"
CELL_TAGS = {"TH", "TD", "TE", "TU"}
DART = "https://dart.fss.or.kr/dsaf001/main.do?rcpNo="
REGULAR = {"11011", "11012", "11013", "11014"}
MONEY = {"원": 1, "천원": 1000, "백만원": 1000000, "억원": 100000000, "십억원": 1000000000}


def compact(text):
    return re.sub(r"\s+", "", text)


def clean(node):
    return " ".join(" ".join(node.itertext()).split())


def amount(raw):
    text = raw.strip().replace(",", "").replace("−", "-")
    if text.startswith("(") and text.endswith(")"):
        text = "-" + text[1:-1].strip()
    text = re.sub(r"^[△▲]\s*", "-", text)
    if not re.fullmatch(r"[+-]?\d+(?:\.\d+)?", text):
        return None
    return Decimal(text)


def parse_day(raw):
    return date.fromisoformat(f"{raw[:4]}-{raw[4:6]}-{raw[6:8]}")


def prior_year(day):
    return day.replace(year=day.year - 1, day=min(day.day, monthrange(day.year - 1, day.month)[1]))


@dataclass(frozen=True)
class Filing:
    code: str
    receipt: str
    member: str
    archive_sha256: str
    filed_date: date
    period_start: date
    period_end: date
    report_code: str
    revision: str
    prior_receipt: str = ""

    @property
    def term(self):
        return "FY" if self.report_code == "11011" else "YTD"


@dataclass(frozen=True)
class Table:
    section: str
    anchor: str
    index: int
    caption: str
    rows: tuple
    grid: tuple


def expand_rows(elements):
    """Expand HTML spans while preserving raw row/column coordinates."""
    grid, carried = [], {}
    for row_index, element in enumerate(elements):
        row = {}
        for col, (end, value) in list(carried.items()):
            if end > row_index:
                row[col] = value
            else:
                del carried[col]
        col = 0
        for raw_col, node in enumerate(child for child in element if child.tag in CELL_TAGS):
            while col in row:
                col += 1
            span = lambda key, maximum: min(max(int(node.get(key, "1")), 1), maximum) if node.get(key, "1").isdigit() else 1
            width = span("COLSPAN", 80)
            height = span("ROWSPAN", 1000)
            cell = (clean(node), raw_col + 1)
            for pos in range(col, col + width):
                row[pos] = cell
                if height > 1:
                    carried[pos] = (row_index + height, cell)
            col += width
        grid.append(tuple(row.get(c, ("", 0)) for c in range(max(row, default=-1) + 1)))
    return tuple(grid)


def read_archive(path, code, receipt, prior_receipt=""):
    """Read only the receipt XML member and disable external XML resources."""
    raw = path.read_bytes()
    with ZipFile(BytesIO(raw)) as archive:
        entries = [item for item in archive.infolist() if item.filename.lower().endswith(".xml")]
        if not entries:
            raise ValueError("no_xml_member")
        member = next((entry for entry in entries if entry.filename == receipt + ".xml"), None)
        if member is None:
            raise ValueError("receipt_xml_missing")
        if member.file_size > MAX_XML_BYTES:
            raise ValueError("xml_size_limit")
        root = etree.fromstring(archive.read(member), etree.XMLParser(
            recover=True, huge_tree=True, resolve_entities=False, load_dtd=False, no_network=True
        ))
    cover = root.find(".//COVER")
    if cover is None:
        raise ValueError("no_regular_cover")
    start, end = (parse_day(cover.xpath(f".//*[@AUNIT='PERIOD{key}']/@AUNITVALUE")[0])
                  for key in ("FROM", "TO"))
    filed = parse_day(receipt)
    report = root.find(".//DOCUMENT-NAME").get("ACODE", "")
    if report not in REGULAR or not start <= end <= filed:
        raise ValueError("invalid_filing_period")
    filing = Filing(code, receipt, member.filename, sha256(raw).hexdigest(), filed, start, end, report,
                    "amendment" if root.find(".//CORRECTION") is not None else "initial", prior_receipt)
    return filing, root


def selected_sections(doc):
    for title in doc.xpath(".//SECTION-2/TITLE"):
        heading = clean(title)
        if re.search(r"주요\s*제품|원재료|생산설비|매출\s*및\s*수주|연결\s*재무제표\s*주석", heading):
            yield title, heading


def section_tables(title, heading, notes=False):
    for index, node in enumerate(title.getparent().iter("TABLE"), 1):
        # Notes contain hundreds of boilerplate layout tables. Only keep data tables
        # with a unit/period caption or a selected disclosure heading.
        if notes:
            contexts = [clean(item)[:220] for item in list(node.itersiblings(preceding=True))[:2]
                        if item.tag in ("TABLE", "TITLE") and len(item) <= 4]
            caption = next((value for value in contexts if "단위" in value), "")
            if not caption:
                continue
        else:
            if node.getparent() is not title.getparent():
                continue
            contexts = []
            for prior in node.itersiblings(preceding=True):
                if prior.tag == "TABLE":
                    if len(prior.xpath("./THEAD/TR|./TBODY/TR|./TR")) < 3:
                        contexts.insert(0, clean(prior)[:210])
                    else:
                        break
                if prior.tag in ("P", "TITLE", "SUBTITLE"):
                    contexts.insert(0, clean(prior)[:180])
                if len(contexts) >= 3:
                    break
            caption = " ".join(contexts)
        elements = node.xpath("./THEAD/TR|./TBODY/TR|./TR")
        if len(elements) < 2:
            continue
        rows = tuple(tuple(clean(c) for c in row if c.tag in CELL_TAGS) for row in elements)
        yield Table(heading, title.get("ATOCID", ""), index, caption[:380], rows, expand_rows(elements))


def cell_fact(filing, table, product, metric, unit, value, row, position, *, scope, evidence_kind,
              period=None, raw_unit="", basis="", comparator=None):
    if value is None:
        return None
    start, end, kind = period or (filing.period_start, filing.period_end, filing.term)
    raw, col = table.grid[row][position]
    return dict(code=filing.code, product=product, metric=metric, unit=unit, value=value,
                period_start=start, period_end=end, period_kind=kind, scope=scope,
                evidence_kind=evidence_kind, receipt=filing.receipt, filed_date=filing.filed_date,
                source_url=DART + filing.receipt, archive_sha256=filing.archive_sha256,
                table=table.index, row=row+1, column=col, section=table.section, anchor=table.anchor,
                caption=table.caption, original_value=raw, raw_unit=raw_unit,
                revision=filing.revision, previous_receipt=filing.prior_receipt,
                member=filing.member, basis=basis, comparator_period_end=comparator,
                extraction_version=VERSION)


def fiscal_year(filing, year):
    offset = filing.period_end.year - year
    if offset < 0 or offset > 10 or (filing.period_start.month, filing.period_start.day) != (1, 1):
        return None
    if offset == 0:
        return filing.period_start, filing.period_end, filing.term
    return date(year, 1, 1), date(year, 12, 31), "FY"


def annual_columns(filing, grid):
    """Only infer years from explicit dates or contiguous fiscal labels."""
    for index, header in enumerate(grid[:4]):
        years = {}
        term_numbers = {}
        for col, (label, _) in enumerate(header):
            matches = re.findall(r"(?<!\d)(20\d{2})\s*(?:년|[-./])", label)
            years[col] = int(matches[0]) if matches else None
            abbreviated = re.search(r"['’](\d{2})[.]", label)
            if years[col] is None and abbreviated:
                years[col] = 2000 + int(abbreviated[1])
            relative = re.match(r"^(전전기|전기|당기)(?:$|\s|\()", label)
            if years[col] is None and relative and filing.term == "FY":
                years[col] = filing.period_end.year - {"당기": 0, "전기": 1, "전전기": 2}[relative[1]]
            term = re.search(r"제\s*(\d+)\s*기", label)
            term_numbers[col] = int(term[1]) if term else None
        if len({v for v in years.values() if v is not None}) >= 2:
            return index, {col: period for col, year in years.items()
                           if year is not None and (period := fiscal_year(filing, year))}
        terms = sorted({v for v in term_numbers.values() if v is not None})
        if filing.term == "FY" and len(terms) >= 2 and terms == list(range(terms[0], terms[-1]+1)):
            current_omitted = any(year == filing.period_end.year and term_numbers[col] is None
                                  for col, year in years.items())
            last_term = terms[-1] + current_omitted
            return index, {col: period for col, term in term_numbers.items()
                           if (year := years[col] if term is None else filing.period_end.year - last_term + term)
                           is not None and (period := fiscal_year(filing, year))}
    return None, {}


def report_period(filing, caption):
    if re.search(r"(?:전전기|전기말|전분기말|당기말|당분기말)", caption):
        return None
    if re.search(r"\b(?:전기|전분기|전반기)\b", caption):
        return prior_year(filing.period_start), prior_year(filing.period_end), filing.term
    if re.search(r"\b(?:당기|당분기|당반기)\b", caption):
        return filing.period_start, filing.period_end, filing.term
    return None

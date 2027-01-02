"""Read tagged operating lines with explicit statement period and scope."""
from datetime import date
import re

from dart_tables import Table, clean, expand_rows
from series import CFS_EXTERNAL, with_number

STATEMENTS = re.compile(r"^\d+\s*[-–]\s*\d+\.\s*(연결\s*)?(?:포괄\s*)?손익계산서$")
MONEY = re.compile(r"단위\s*:\s*(백만원|천원|억원|원)\b")
DATE = re.compile(r"\b20\d{2}[.-]\d{2}[.-]\d{2}\b")
TAGS = {
    "ifrs-full_Revenue": "revenue",
    "dart_OperatingIncomeLoss": "operating_income",
    "ifrs-full_OperatingExpense": "operating_expense",
    "ifrs-full_CostOfSales": "cogs",
    "dart_TotalSellingGeneralAdministrativeExpenses": "sga",
    "ifrs-full_SellingExpense": "selling_expense",
    "ifrs-full_GeneralAndAdministrativeExpense": "general_admin_expense",
    "ifrs-full_ResearchAndDevelopmentExpense": "research_and_development",
    "dart_OrdinaryDevelopmentExpense": "research_and_development",
    "dart_BadDebtExpenses": "bad_debt_expense",
    "dart_BadDebtExpensesSellingGeneralAdministrativeExpenses": "bad_debt_expense",
    "dart_OtherOperatingIncome": "other_operating_income",
}


def extract(filing, doc):
    for title in doc.iter("TITLE"):
        heading = clean(title)
        match = STATEMENTS.fullmatch(heading)
        if not match or title.getparent().tag != "TABLE-GROUP":
            continue
        statement_header = ""
        ranges, unit = [], None
        for table_index, node in enumerate(title.getparent().iter("TABLE"), 1):
            if table_index == 1:
                statement_header = clean(node)[:260]
                unit = MONEY.search(statement_header)
                ranges = [date.fromisoformat(d.replace(".", "-")) for d in DATE.findall(statement_header)]
                if not unit or len(ranges) % 2 or ranges[:2] != [filing.period_start, filing.period_end]:
                    break
                continue
            elements = node.xpath("./THEAD/TR|./TBODY/TR|./TR")
            if not elements:
                continue
            rows = [[clean(c) for c in element] for element in elements]
            table = Table(heading, title.get("ATOCID", ""), table_index, statement_header, rows,
                          expand_rows(elements))
            ranges_of_two = list(zip(ranges[::2], ranges[1::2]))
            column_counts = len(ranges_of_two)
            interim_both = filing.term == "YTD" and any(row.count("누적") == column_counts for row in rows[:2])
            scope = CFS_EXTERNAL if match[1] else "OFS:statement"
            for row, element in enumerate(elements):
                if len(element) < 2 or (metric := TAGS.get(element[1].get("ACODE"))) is None:
                    continue
                tagged = [c.get("ACODE") for c in element[1:]]
                if tagged.count(element[1].get("ACODE")) != len(tagged):
                    continue
                cols = range(2, len(element), 2) if interim_both else range(1, len(element))
                if len(cols) != len(ranges_of_two):
                    continue
                for col, (start, end) in zip(cols, ranges_of_two):
                    if fact := with_number(filing, table, "연결 합계" if match[1] else "별도 합계", metric, row,
                                           col, unit[1], (start, end, filing.term), scope,
                                           "reported_statement_line", "statements:source sign"):
                        yield fact
                if metric == "operating_income":
                    break

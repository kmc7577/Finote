"""Independently reconcile extracted source-sign operating statements."""
import argparse
from collections import Counter, defaultdict
import csv
from decimal import Decimal
import json
from pathlib import Path

from collect import write_csv


def reconcile(values):
    """Return the cost evidence and trial identity in the filing's presentation."""
    if "revenue" not in values or "operating_income" not in values:
        return "missing_revenue_or_operating_income", "", ""
    if "operating_expense" in values:
        expenses = values["operating_expense"]
        basis = "operating_expense"
    elif "cogs" in values and "sga" in values:
        expenses = values["cogs"] + values["sga"]
        basis = "cogs+sga"
    elif "cogs" in values and "selling_expense" in values and "general_admin_expense" in values:
        expenses = values["cogs"] + values["selling_expense"] + values["general_admin_expense"]
        basis = "cogs+selling_expense+general_admin_expense"
    else:
        return "expense_components_incomplete", "", ""
    revenue, income = values["revenue"], values["operating_income"]
    if basis != "operating_expense":
        for metric in ("research_and_development", "bad_debt_expense"):
            if metric in values:
                expenses += values[metric]
                basis += "+" + metric
    other_income = values.get("other_operating_income", 0)
    if "other_operating_income" in values:
        basis += "+other_operating_income"
    difference, sign = min(((revenue + other_income - expenses - income, "subtract"),
                            (revenue + other_income + expenses - income, "add")), key=lambda r: abs(r[0]))
    return ("exact" if difference == 0 else "unreconciled"), basis + ":" + sign, difference


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    output = args.directory
    with (output / "operating-costs.csv").open(encoding="utf-8-sig", newline="") as handle:
        data = list(csv.DictReader(handle))
    groups = defaultdict(lambda: defaultdict(set))
    refs = defaultdict(set)
    for row in data:
        key = tuple(row[field] for field in ("code", "receipt", "scope", "period_start", "period_end", "period_kind"))
        groups[key][row["metric"]].add(Decimal(row["value"]))
        refs[key].add(row["anchor"])
    audits = []
    for key, series in groups.items():
        if any(len(v) > 1 for v in series.values()):
            status, basis, difference = "duplicate_tag_has_conflicting_amounts", "", ""
        else:
            status, basis, difference = reconcile({metric: next(iter(values)) for metric, values in series.items()})
        code, receipt, scope, start, end, kind = key
        audits.append(dict(code=code, receipt=receipt, scope=scope, period_start=start, period_end=end,
                           period_kind=kind, source_anchors="|".join(sorted(refs[key])), status=status,
                           expense_identity=basis, delta_won=difference))
    write_csv(output / "operating-costs-audit.csv", audits)
    summary = dict(period_scope_filing_groups=len(audits), statuses=dict(Counter(row["status"] for row in audits)))
    (output / "operating-costs-audit.json").write_text(json.dumps(summary, indent=2)+"\n", encoding="utf-8")
    print(json.dumps(summary))


if __name__ == "__main__":
    main()

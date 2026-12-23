"""Publish one auditable operating-cost coverage row per existing NARU issuer."""
import argparse
from collections import Counter, defaultdict
import csv
from decimal import Decimal
import json
from pathlib import Path

from audit import reconcile
from collect import coverage_input, write_csv

MEASURES = ("revenue", "operating_income", "cogs", "sga", "selling_expense", "general_admin_expense",
            "research_and_development", "bad_debt_expense", "other_operating_income", "operating_expense")


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def add(rows):
    return {row["metric"]: Decimal(row["value"]) for row in rows}


def format_amounts(values):
    return {f"{metric}_won": values.get(metric) for metric in MEASURES}


def selection(profile, filing_rows, ttm_rows):
    scope = {"CFS": "CFS:external", "OFS": "OFS:statement"}.get(profile["engineScope"])
    end = profile["engineEnd"]
    financial = [row for row in filing_rows if row["scope"] == scope and row["period_kind"] == "FY" and row["period_end"] <= end]
    groups = defaultdict(list)
    for row in financial:
        groups[row["period_end"], row["receipt"]].append(row)
    best = max(groups, default=None)
    is_ttm = len(profile.get("engineReceipts", [])) > 1 and "~" in profile["period"] and "연간" not in profile["period"]
    ttm = [row for row in ttm_rows if row["scope"] == scope and row["period_end"] == end]
    ttm_values = add(ttm)
    selected = []
    if is_ttm and "revenue" in ttm_values and "operating_income" in ttm_values:
        values = ttm_values
        selected = ttm
        match = "matched_TTM"
        source = "|".join(sorted({row[k].split(":")[0] for row in selected
                                  for k in ("annual_source", "prior_ytd_source", "current_ytd_source")}))
    elif best:
        selected = groups[best]
        values = add(selected)
        match = "matched_FY" if best[0] == end and not is_ttm else "earlier_FY_reference"
        source = best[1]
    else:
        values = {}
        match, source = "no_matched_scope_FY", ""
    status, basis, delta = reconcile(values)
    exp_sales = Decimal(str(profile["engineSalesWon"])) if profile.get("engineSalesWon") is not None else None
    exp_income = Decimal(str(profile["engineOpWon"])) if profile.get("engineOpWon") is not None else None
    compare = match in {"matched_FY", "matched_TTM"}
    sales_diff = values["revenue"] - exp_sales if compare and "revenue" in values and exp_sales is not None else None
    op_diff = values["operating_income"] - exp_income if compare and "operating_income" in values and exp_income is not None else None
    return dict(target_end=end, scope=scope, period_match=match,
                evidence_start=selected[0]["period_start"] if selected else "",
                evidence_end=selected[0]["period_end"] if selected else "", receipts=source,
                **format_amounts(values), identity_status=status, identity=basis, unexplained_delta_won=delta,
                engine_sales_difference_won=sales_diff, engine_operating_income_difference_won=op_diff)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--batches", required=True, type=Path)
    cli.add_argument("--catalog", required=True, type=Path)
    cli.add_argument("--out", required=True, type=Path)
    args = cli.parse_args()
    filing_rows = defaultdict(list)
    ttm_rows = defaultdict(list)
    for row in read(args.out / "operating-costs.csv"):
        filing_rows[row["code"]].append(row)
    for row in read(args.out / "operating-costs-ttm.csv"):
        ttm_rows[row["code"]].append(row)
    results = []
    for code, (batch, name, target) in coverage_input(args.batches).items():
        profile = json.loads((args.catalog / (code + ".json")).read_text(encoding="utf-8"))
        row = selection(profile, filing_rows[code], ttm_rows[code])
        results.append(dict(batch=batch, code=code, company=name, target_period=target, **row))
    write_csv(args.out / "issuer-cost-basis.csv", results)
    print(json.dumps(dict(issuers=len(results), periods=dict(Counter(row["period_match"] for row in results)),
                          accounting_identity=dict(Counter(row["identity_status"] for row in results)))))


if __name__ == "__main__":
    main()

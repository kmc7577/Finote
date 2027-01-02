"""Collect selective DART evidence and retain a coverage row for each company."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import csv
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
from zipfile import BadZipFile

from lxml import etree

from dart_tables import VERSION, prior_year, read_archive
from series import extract
from statements import extract as extract_statements

TTM_METRICS = {"revenue", "operating_income", "depreciation", "amortization", "depreciation_and_amortization",
               "operating_expense", "cogs", "sga", "selling_expense", "general_admin_expense",
               "research_and_development", "bad_debt_expense", "other_operating_income"}
FACT_KEYS = ("code", "product", "metric", "unit", "value", "period_start", "period_end", "period_kind",
             "scope", "evidence_kind", "receipt", "filed_date", "source_url", "archive_sha256",
             "table", "row", "column", "section", "anchor", "caption", "original_value", "raw_unit",
             "revision", "previous_receipt", "member", "basis", "comparator_period_end", "extraction_version",
             "secondary_reference")


def write_csv(path, rows, fieldnames=None):
    temp = path.with_suffix(".tmp")
    with temp.open("w", encoding="utf-8-sig", newline="") as handle:
        keys = fieldnames or (list(rows[0]) if rows else [])
        writer = csv.DictWriter(handle, fieldnames=keys)
        writer.writeheader()
        writer.writerows(rows)
    temp.replace(path)


def coverage_input(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    return {row["종목코드"]: (int(row["묶음"]), row["회사"], row["기존 기준 기간"]) for row in rows}


def archive_index(dirs):
    paths = {}
    for folder in dirs:
        for path in sorted(folder.glob("*.zip")):
            if re.fullmatch(r"\d{14}", path.stem):
                paths.setdefault(path.stem, path)
    return paths


def receipt_jobs(args, target, archives):
    conn = sqlite3.connect(args.history.resolve().as_uri() + "?mode=ro", uri=True)
    q = """SELECT f.code, f.receipt, f.filed_date, f.period_ym, v.related_receipt
           FROM filings f LEFT JOIN version_links v
           ON f.receipt=v.receipt AND v.relation='corrects_original'
           WHERE date(f.filed_date) <= date(?)"""
    if len(target) < 200:
        q += " AND f.code IN (" + ",".join("?" for _ in target) + ")"
        bindings = [args.cutoff, *target]
    else:
        bindings = [args.cutoff]
    filings = {}
    expected = defaultdict(Counter)
    for code, receipt, filed, period, previous in conn.execute(q, bindings):
        if code in target:
            expected[code]["catalogued_filings"] += 1
            filings[receipt] = (code, previous or "", filed, period)
    conn.close()
    if args.catalog:
        for code in target:
            profile = json.loads((args.catalog / (code + ".json")).read_text(encoding="utf-8"))
            for receipt in [profile.get("receipt"), *profile.get("engineReceipts", [])]:
                if isinstance(receipt, str) and re.fullmatch(r"\d{14}", receipt) and receipt not in filings:
                    raw = receipt[:8]
                    filed = f"{raw[:4]}-{raw[4:6]}-{raw[6:8]}"
                    if filed <= args.cutoff:
                        filings[receipt] = (code, "", filed, "")
    jobs = [(archives[receipt], code, receipt, prior, filed, period, args.no_candidates)
            for receipt, (code, prior, filed, period) in sorted(filings.items()) if receipt in archives]
    for job in jobs:
        expected[job[1]]["local_archives"] += 1
    return jobs, expected


def collect_one(job):
    path, code, receipt, previous, filed, period, no_candidates = job
    try:
        info, doc = read_archive(path, code, receipt, previous)
        if info.filed_date.isoformat() != filed or (period and info.period_end.strftime("%Y-%m") != period):
            raise ValueError("metadata_period_mismatch")
        facts, candidates = extract(info, doc, not no_candidates)
        statements = list(extract_statements(info, doc))
    except (ValueError, IndexError, AttributeError, BadZipFile, etree.XMLSyntaxError) as error:
        reason = str(error) if isinstance(error, ValueError) and re.fullmatch(r"\w+", str(error)) else type(error).__name__
        return code, receipt, [], [], [], reason
    return code, receipt, facts, candidates, statements, None


def source_reference(fact):
    return ":".join(str(fact[k]) for k in ("receipt", "anchor", "table", "row", "column"))


def derive_matched_volume(facts):
    """Revenue and an explicitly matched price derive an approximate volume."""
    groups = defaultdict(dict)
    for fact in facts:
        if fact["code"] != "272450" or fact["metric"] not in {"price", "revenue"}:
            continue
        key = tuple(fact[k] for k in ("code", "receipt", "product", "scope", "period_start", "period_end", "period_kind"))
        groups[key][fact["metric"]] = fact
    for row in groups.values():
        price, sales = row.get("price"), row.get("revenue")
        if price is None or sales is None or price["value"] <= 0 or sales["value"] <= 0:
            continue
        if price["unit"] != "KRW/person":
            continue
        yield dict(price, metric="volume", unit="person",
                   value=(sales["value"] / price["value"]).quantize(Decimal("1"), rounding=ROUND_HALF_UP),
                   evidence_kind="derived_matching_rounded_revenue_and_price", basis="disclosed revenue divided by matching unit price",
                   secondary_reference=source_reference(sales))


def ttm_rows(facts):
    """Require direct prior YTD and its matching current-report comparator."""
    grouped = defaultdict(list)
    for fact in facts:
        if fact["metric"] in TTM_METRICS and fact["unit"] == "KRW" and fact["period_kind"] in {"YTD", "FY"}:
            key = tuple(fact[x] for x in ("code", "product", "metric", "scope", "basis"))
            grouped[key].append(fact)
    out, gaps = [], []
    for (code, product, metric, scope, basis), group in grouped.items():
        current_ytd = [r for r in group if r["period_kind"] == "YTD" and r["period_end"].year == r["filed_date"].year]
        if not current_ytd:
            continue
        current = max(current_ytd, key=lambda r: (r["period_end"], r["receipt"]))
        end = current["period_end"]
        previous_end = prior_year(end)
        previous_start = prior_year(current["period_start"])
        current_receipt = current["receipt"]
        annual = [r for r in group if r["period_kind"] == "FY" and r["period_start"] == previous_start
                  and r["period_end"] + timedelta(days=1) == current["period_start"]
                  and r["filed_date"].year > r["period_end"].year and r["filed_date"] <= current["filed_date"]]
        restated = [r for r in group if r["period_end"] == previous_end and
                    r["period_start"] == previous_start and r["receipt"] == current_receipt]
        direct = [r for r in group if r["period_end"] == previous_end and r["receipt"] != current_receipt
                  and r["period_start"] == previous_start and r["filed_date"] < current["filed_date"]
                  and r["filed_date"].year == previous_end.year]
        key = dict(code=code, product=product, metric=metric, scope=scope, basis=basis)
        if len(restated) != 1 or not direct or not annual:
            gaps.append({**key, "reason": "missing matching annual and/or independently filed prior YTD"})
            continue
        base = max(annual, key=lambda r: r["receipt"])
        previous = max(direct, key=lambda r: r["receipt"])
        if previous["value"] != restated[0]["value"]:
            gaps.append({**key, "reason": "prior filing and comparison differ; verify recast before rolling"})
            continue
        amount = base["value"] - previous["value"] + current["value"]
        out.append({**key, "unit": "KRW", "value": amount,
                    "period_start": previous_end + timedelta(days=1), "period_end": end,
                    "annual_value": base["value"], "prior_ytd_value": previous["value"], "current_ytd_value": current["value"],
                    "annual_source": source_reference(base), "prior_ytd_source": source_reference(previous),
                    "current_ytd_source": source_reference(current), "comparison_source": source_reference(restated[0])})
    return out, gaps


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--batches", required=True, type=Path)
    cli.add_argument("--archive", required=True, type=Path, action="append")
    cli.add_argument("--history", required=True, type=Path)
    cli.add_argument("--catalog", type=Path)
    cli.add_argument("--out", required=True, type=Path)
    cli.add_argument("--cutoff", required=True, type=lambda value: date.fromisoformat(value).isoformat())
    cli.add_argument("--code", action="append")
    cli.add_argument("--workers", type=int, default=2)
    cli.add_argument("--no-candidates", action="store_true")
    args = cli.parse_args()
    target = coverage_input(args.batches)
    if args.code:
        target = {code: target[code] for code in args.code}
    args.out.mkdir(parents=True, exist_ok=True)
    jobs, coverage = receipt_jobs(args, target, archive_index(args.archive))
    facts, candidates, statements, errors = [], [], [], []
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for code, receipt, found, possible, operating, reason in pool.map(collect_one, jobs, chunksize=2):
            if reason:
                errors.append(dict(code=code, receipt=receipt, reason=reason))
                continue
            coverage[code]["readable_archives"] += 1
            coverage[code]["normalized_facts"] += len(found)
            coverage[code]["candidate_tables"] += len(possible)
            coverage[code]["operating_statement_cells"] += len(operating)
            facts.extend(found)
            candidates.extend(possible)
            statements.extend(operating)
    for fact in list(derive_matched_volume(facts)):
        coverage[fact["code"]]["normalized_facts"] += 1
        facts.append(fact)
    observations = Counter((x["code"], x["metric"]) for x in facts)
    coverage_rows = []
    for code, (batch, company, base_period) in target.items():
        totals = coverage[code]
        coverage_rows.append(dict(batch=batch, code=code, company=company, base_period=base_period,
                                  **{k: totals[k] for k in ("catalogued_filings", "local_archives", "readable_archives",
                                                           "normalized_facts", "candidate_tables", "operating_statement_cells")},
                                  **{metric: observations[code, metric] for metric in ("price", "price_change", "volume",
                                                                                     "transport_distance", "revenue")},
                                  status="reviewed_series" if totals["normalized_facts"] else
                                  ("candidates_need_scope_review" if totals["candidate_tables"] else
                                   ("no_eligible_candidate" if totals["readable_archives"] else "no_readable_archive"))))
    rollups, ttm_gaps = ttm_rows(facts)
    if rollups:
        write_csv(args.out / "ttm.csv", rollups)
    if ttm_gaps:
        write_csv(args.out / "ttm-gaps.csv", ttm_gaps)
    write_csv(args.out / "calibration.csv", facts, FACT_KEYS)
    write_csv(args.out / "operating-costs.csv", statements, FACT_KEYS)
    statement_rollups, statement_gaps = ttm_rows(statements)
    write_csv(args.out / "operating-costs-ttm.csv", statement_rollups)
    write_csv(args.out / "operating-costs-ttm-gaps.csv", statement_gaps)
    write_csv(args.out / "candidates.csv", candidates)
    write_csv(args.out / "coverage.csv", coverage_rows)
    write_csv(args.out / "extraction-errors.csv", errors, ("code", "receipt", "reason"))
    batch_dir = args.out / "batches"
    batch_dir.mkdir(exist_ok=True)
    for batch in sorted({row["batch"] for row in coverage_rows}):
        write_csv(batch_dir / f"{batch:02}.csv", [row for row in coverage_rows if row["batch"] == batch])
    counts = dict(companies=len(target), archives=len(jobs), facts=len(facts), candidates=len(candidates),
                  errors=len(errors), ttm=len(rollups), ttm_gaps=len(ttm_gaps),
                  operating_statement_cells=len(statements), operating_statement_ttm=len(statement_rollups),
                  operating_statement_issuers=len({row["code"] for row in statements}),
                  coverage=dict(Counter(row["status"] for row in coverage_rows)),
                  metrics=dict(Counter(x["metric"] for x in facts)))
    manifest = dict(extraction_version=VERSION, cutoff=args.cutoff, counts=counts,
                    batch_input_sha256=sha256(args.batches.read_bytes()).hexdigest(),
                    files_sha256={str(p.relative_to(args.out)): sha256(p.read_bytes()).hexdigest()
                                  for p in sorted(args.out.glob("*.csv")) + sorted(batch_dir.glob("*.csv"))})
    (args.out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(counts, ensure_ascii=False))


if __name__ == "__main__":
    main()

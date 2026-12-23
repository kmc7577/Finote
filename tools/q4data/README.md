# DART evidence collection for NARU Q4

Python 3.10+ with lxml. The collectors take paths to the approved private inputs and keep all evidence output outside the source tree. The offline collector reads recognized XML members from report archives. The optional public collector requests individual report sections from the public DART viewer without credentials.

```sh
python -m unittest discover -s tools/q4data -v

python tools/q4data/collect.py \
  --batches "$BATCHES_CSV" --history "$DART_HISTORY_DB" \
  --archive "$PREFERRED_ORIGINALS" --archive "$ADDITIONAL_ORIGINALS" \
  --catalog landing/q31 --cutoff 2026-12-22 --out "$PRIVATE_EVIDENCE"

python tools/q4data/audit.py "$PRIVATE_EVIDENCE"
python tools/q4data/basis.py --batches "$BATCHES_CSV" \
  --catalog landing/q31 --out "$PRIVATE_EVIDENCE"
```

Earlier archive paths take precedence for identical receipt filenames. Filing dates are used at calendar-day precision. The offline run validates the XML cover dates against the filing index. Correction links are retained where available. Comparative observations are still distinct disclosures and require a point-in-time selection before fitting a series.

To fill a named gap, supply the applicable archives, issuer codes, year range, and the output directory. Start with an individual section and a short list. By default the collector fetches the product section. It runs one request at a time, waits between requests, and stops on HTTP 401, 403, 429, or 503. Cached public HTML sections can be reprocessed using `--cache-only`.

```sh
python tools/q4data/public_sections.py \
  --history "$DART_HISTORY_DB" --archive "$PREFERRED_ORIGINALS" \
  --code 272450 --from-year 2021 --to-year 2024 \
  --cutoff 2026-12-22 --section products --max-reports 4 \
  --out "$PRIVATE_PUBLIC_GAPS"
```

## Evidence published to the private directory

- `calibration.csv` contains issuer-reviewed observations. Each row identifies the issuer, measure, scope, period, evidence kind, receipt, filing date, source URL, archive checksum, section, table, original row and column, original value, units, amendment status, and extraction version. A public section checksum covers the selected HTML body. A derived passenger count has a second reference to its numerator and inherits the disclosure scope of the fare.
- `candidates.csv` lists table locators for additional review. Its shallow labels flag potentially useful tables. Confirm the measure, units, scope and duration against the source before admission. Absence from this list can reflect the selected headings or parser rules.
- `ttm.csv` carries exact annual minus prior cumulative plus current cumulative values where both original and comparative prior values agree. Each input has a receipt, section, table, row and column. `ttm-gaps.csv` identifies series with unresolved source periods or values. Raw product lines can omit parts of the enterprise. Preserve the difference between product totals and the published consolidated amount.
- `operating-costs.csv` contains tagged accounting lines and preserves the filing's presentation sign. The calculation must reconcile revenue and separately stated other operating income with the relevant expense presentation before use. It keeps separate and consolidated amounts distinct. `operating-costs-ttm.csv` uses the same strict rolling test.
- `operating-costs-audit.csv` checks tagged costs against operating income. Unresolved items require additional line-level review. `issuer-cost-basis.csv` records the closest matched scope and date for each requested issuer, flags earlier annual references, and reports any difference against the legacy engine's revenue and operating income. Missing values are blank and carry an explicit status.
- `coverage.csv` and `batches/` retain every requested issuer. `extraction-errors.csv` records unreadable or incompatible archives. `manifest.json` contains the offline inputs fingerprint, counts and output checksums.

## Scope decisions

A reported average sale price can reflect product mix, geographic mix, discounts or currency. A production table does not establish sales quantity. HMM's actual freight carried is treated as transport volume because the same filing defines freight averages using transported quantities. Its bulk tonne series is separate from the cubic-metre fare. Korean Air transport distance is measured separately from passenger count or cargo mass. Jin Air passenger counts divide reported route passenger revenue by the reported passenger average fare under the same entity and period. Those inferred counts carry rounding uncertainty.

Samsung's price narrative reports approximate changes and some relative baselines are different. In 2023 the company changed the handset disclosure to a smartphone-only price measure. Orion brand sale prices cover Korean domestic net revenue per kilogram. The consolidated confectionery segment is broader. Reported segment margins include allocated or adjusted costs and cannot establish an incremental unit cost.

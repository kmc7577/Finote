"""Check the four fixed filings without credentials or printing report contents."""

import csv
import hashlib
import json
import re
import zipfile
from pathlib import Path

from collect import Sections, compact, read_zip, select


def verify(code, receipt):
    source = Path("cache", receipt + ".zip")
    with zipfile.ZipFile(source) as z:
        if z.testzip() is not None:
            raise ValueError("ZIP CRC mismatch")
    raw = source.read_bytes()
    doc = json.loads(source.with_suffix(".json").read_text(encoding="utf8"))
    if (doc["code"], doc["receipt"], doc["zip_sha256"]) != (
        code,
        receipt,
        hashlib.sha256(raw).hexdigest(),
    ):
        raise ValueError("Source mismatch")
    parser = Sections()
    parser.feed(re.sub(r"<(?=[A-Z][a-z])", "&lt;", read_zip(raw, receipt)))
    parser.close()
    labels = set()
    for c, r, item, _, section, table_id, row_id, column, _, approval in doc["candidates"]:
        topic, table = parser.tables[table_id - 1]
        if (c, r, section, approval) != (code, receipt, topic, "") or item not in table[row_id - 1]:
            raise ValueError("Candidate does not match its row")
        labels.add(compact(column))
    metrics = set()
    for label, section, table_id, row_id, col_id in doc["signals"]:
        topic, table = parser.tables[table_id - 1]
        if topic != section or table[row_id - 1][col_id - 1] != label:
            raise ValueError("Metric does not match its cell")
        metrics.add(compact(label))
    print(code, "bytes", len(raw), "candidates", len(doc["candidates"]), "metrics", len(metrics))
    if code == "395400":
        return "공실면적(평)" in metrics and "임대면적(평)" in metrics
    if code == "003540":
        return "사업부문" in labels
    if code == "000720":
        return "주요생산및판매제품유형" in labels
    return code == "005930" and len(doc["candidates"]) == 5


if __name__ == "__main__":
    with Path("output/status.csv").open(encoding="utf-8-sig", newline="") as stream:
        actual = list(csv.DictReader(stream))
    inputs = select(Path("inputs.jsonl"), "005930,395400,003540,000720")
    if [(x["종목코드"], x["접수번호"]) for x in actual] != [(row[0], row[3]) for row in inputs]:
        raise SystemExit("Unexpected pilot input")
    failed = [row[0] for row in inputs if not verify(row[0], row[3])]
    if failed:
        raise SystemExit("Missing expected evidence: " + ", ".join(failed))

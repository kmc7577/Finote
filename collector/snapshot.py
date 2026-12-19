"""Reproduce the Collector input from the matching Finote checkout."""

import json
from pathlib import Path

from bulk import atomic
from finote_classify import read_repo

if __name__ == "__main__":
    directory = Path(__file__).resolve().parent
    rows = list(read_repo(directory.parent))
    target = directory / "inputs.jsonl"
    data = "".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows)
    if target.exists() and target.read_bytes() != data.encode():
        raise SystemExit("기존 inputs.jsonl이 다릅니다. 별도로 보관한 뒤 다시 실행하세요.")
    atomic(target, data.encode())
    print("목록", len(rows))

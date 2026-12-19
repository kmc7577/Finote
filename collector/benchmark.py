"""Offline regression benchmark. All network calls are replaced with synthetic ZIPs."""

import argparse
import hashlib
import io
import json
import os
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

import collect
from test_collect import XML


def fixture(receipt, key):
    buf = io.BytesIO()
    with ZipFile(buf, "w", ZIP_DEFLATED) as archive:
        archive.writestr(receipt + ".xml", XML)
    return buf.getvalue()


def bench(batch=50, workers=1):
    with TemporaryDirectory() as temp:
        root = Path(temp)
        args = argparse.Namespace(
            out=root / "output",
            cache=root / "cache",
            input=Path("inputs.jsonl"),
            codes="all",
            plan=False,
            offline=False,
            workers=workers,
            delay=0,
            limit=batch,
        )
        size = len(collect.select(args.input, args.codes))
        rounds = (size + batch - 1) // batch
        before = collect.extract
        counts = {"fetch": 0, "parser": 0}

        def parse(xml, *args, **kwargs):
            counts["parser"] += 1
            return before(xml, *args, **kwargs)

        def get(receipt, key):
            counts["fetch"] += 1
            return fixture(receipt, key)

        def digest():
            return hashlib.sha256((args.out / "candidates.csv").read_bytes()).hexdigest()

        def run():
            with redirect_stdout(io.StringIO()):
                result = collect.run(args)
            log = args.out / "progress.json"
            if log.exists():
                return result, json.loads(log.read_text(encoding="utf-8"))["parsed"]
            return result, 0

        with (
            patch.dict(os.environ, DART_API_KEY="X" * 40),
            patch("collect.fetch", get),
            patch("collect.extract", parse),
        ):
            start = perf_counter()
            logged = 0
            for i in range(rounds):
                result, parsed = run()
                logged += parsed
                assert result == (0 if i + 1 == rounds else 2)
            elapsed = perf_counter() - start
            assert counts["fetch"] == size
            first = dict(counts)
            if workers > 1:
                first["parser"] = logged
            checksum = digest()
            start = perf_counter()
            result, parsed = run()
            rerun = perf_counter() - start
            assert result == 0 and digest() == checksum
            print(
                json.dumps(
                    dict(
                        companies=size,
                        batches=rounds,
                        workers=workers,
                        initial=first,
                        seconds=round(elapsed, 3),
                        repeat_fetch=counts["fetch"] - first["fetch"],
                        repeat_parser=parsed if workers > 1 else counts["parser"] - first["parser"],
                        repeat_seconds=round(rerun, 3),
                        candidates_sha256=checksum,
                    ),
                    indent=2,
                )
            )
            if (args.out / "progress.json").exists():
                assert first["parser"] == size and parsed == 0 and counts["fetch"] == size


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--batch", type=int, default=50)
    p.add_argument("--workers", type=int, choices=range(1, 5), default=1)
    a = p.parse_args()
    if a.batch < 1:
        p.error("batch must be positive")
    bench(a.batch, a.workers)

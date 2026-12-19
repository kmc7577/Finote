"""Single, paced downloader with bounded parser workers and a resumable ledger."""

import hashlib
import io
import json
import multiprocessing
import sqlite3
import time
import zipfile
import zlib
from collections import Counter, deque
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from contextlib import ExitStack, closing, contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from pathlib import Path


class Bad(Exception):
    """Failure confined to one document."""


class Stop(Exception):
    """Do not issue any more requests in this run."""


def atomic(path, data):
    tmp = path.with_suffix(path.suffix + ".part")
    tmp.write_bytes(data)
    tmp.replace(path)


def json_file(path, value):
    atomic(path, json.dumps(value, ensure_ascii=False, indent=2).encode())


def options(parser):
    parser.add_argument(
        "--workers",
        type=int,
        default=2,
        choices=range(1, 5),
        help="원문 분석 작업자 수. API 요청은 항상 순차 실행",
    )
    parser.add_argument("--continuous", action="store_true", help="신규 원문 수 제한 해제")
    parser.add_argument("--max-requests", type=int, help="목록과 재시도 포함 실행당 HTTP 요청 상한")
    parser.add_argument("--retry-failed", action="store_true", help="저장된 오류만 재시도")
    parser.add_argument("--reparse", action="store_true", help="기존 원문도 다시 분석")


class Budget:
    def __init__(self, args):
        self.limit = getattr(args, "max_requests", None)
        self.delay = args.delay
        self.next = 0
        self.count = 0
        if self.limit is not None and self.limit < 1:
            raise Stop("invalid_max_requests")

    def acquire(self):
        if self.limit and self.count >= self.limit:
            raise Stop("request_budget")
        remaining = self.next - time.monotonic()
        if remaining > 0:
            time.sleep(remaining)
        self.next = time.monotonic() + self.delay
        self.count += 1


_active = ContextVar("budget", default=None)


def before_request():
    budget = _active.get()
    if budget:
        budget.acquire()


@contextmanager
def session(args):
    """Serialize writers, including discovery, even across independent CLI processes."""
    with ExitStack() as stack:
        for root in sorted({args.out.resolve(), args.cache.resolve()}):
            root.mkdir(parents=True, exist_ok=True)
            lock = stack.enter_context(closing(sqlite3.connect(root / ".writer.sqlite", timeout=0)))
            try:
                lock.execute("BEGIN IMMEDIATE")
            except sqlite3.OperationalError:
                raise Stop("busy_or_unwritable_folder") from None
        budget = Budget(args)
        token = _active.set(budget)
        try:
            yield budget
        finally:
            _active.reset(token)


@dataclass
class Job:
    receipt: str
    src: Path
    dest: Path
    meta: object


def stamp(path):
    try:
        stat = path.stat()
    except FileNotFoundError:
        return ""
    return f"{path.name}|{stat.st_ino}|{stat.st_size}|{stat.st_mtime_ns}|{stat.st_ctime_ns}"


def parse_safe(parser, job):
    try:
        return parser(job)
    except Bad as exc:
        return str(exc), None
    except (
        zipfile.BadZipFile,
        RuntimeError,
        EOFError,
        zlib.error,
        ValueError,
        AssertionError,
        IndexError,
        RecursionError,
    ):
        return "invalid_document", None


def execute(args, jobs, group, parser, download, dependencies):
    """Only the parent updates SQLite. The child receives paths, never ZIP payloads."""
    version = hashlib.sha256()
    for name in ("bulk.py", *dependencies):
        version.update(Path(__file__).with_name(name).read_bytes())
    workers = getattr(args, "workers", 1)
    retry = getattr(args, "retry_failed", False)
    force = getattr(args, "reparse", False)
    limit = None if getattr(args, "continuous", False) else args.limit
    pending = deque()
    results = {}
    states = Counter()
    stats = dict(
        total=len(jobs),
        requested=0,
        parsed=0,
        reused=0,
        failed=0,
        pending=0,
        completed=0,
        http_requests=0,
        stop="",
    )
    budget = _active.get()

    def snapshot():
        stats["http_requests"] = budget.count if budget else 0
        stats["states"] = dict(states)
        stats["remaining"] = stats["total"] - stats["completed"] - stats["failed"]
        json_file(args.out / "progress.json", stats)

    with closing(sqlite3.connect(args.cache / "history.sqlite3")) as db, ExitStack() as stack:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA synchronous=NORMAL")
        db.execute("""CREATE TABLE IF NOT EXISTS history (
          family TEXT, receipt TEXT, signature TEXT, artifact TEXT, state TEXT,
          payload TEXT, PRIMARY KEY (family, receipt))""")

        def record(job, state, source, ok):
            results[job.receipt] = (state, source)
            states[state] += 1
            category = "completed" if ok else "failed"
            if state == "pending":
                category = "pending"
            stats[category] += 1
            if source == "API" or len(results) % 100 == 0:
                snapshot()

        def save(job, signature, source, state, data):
            ok = data is not None
            with db:
                db.execute(
                    "INSERT OR REPLACE INTO history VALUES (?,?,?,?,?,?)",
                    (
                        group,
                        job.receipt,
                        signature,
                        stamp(job.dest) if ok else "",
                        state,
                        json.dumps(data, ensure_ascii=False) if ok else None,
                    ),
                )
            record(job, state, source, ok)

        def drain():
            future, job, sig, source = pending[0]
            try:
                state, data = future.result()
            except Exception:
                pending.popleft()
                raise
            pending.popleft()
            stats["parsed"] += 1
            save(job, sig, source, state, data)

        pool = None
        snapshot()
        try:
            for job in jobs:
                r = job.receipt
                fingerprint = version.copy()
                fingerprint.update(json.dumps(job.meta, sort_keys=True).encode())
                prefix = fingerprint.hexdigest() + ":"
                raw = stamp(job.src)
                prior = db.execute(
                    "SELECT signature,artifact,state FROM history WHERE family=? AND receipt=?",
                    (group, r),
                ).fetchone()
                if prior and prior[0] == prefix + raw:
                    _, artifact, state = prior
                    if (artifact and not force and stamp(job.dest) == artifact) or (
                        not artifact and not retry and not (raw and force)
                    ):
                        stats["reused"] += 1
                        record(job, state, "history", bool(artifact))
                        continue
                    if (
                        not artifact
                        and retry
                        and download
                        and job.src.suffix == ".zip"
                        and state in ("invalid_document", "invalid_zip", "zip_size", "size")
                    ):
                        raw = ""  # Replace a damaged ZIP only after a successful download.
                source = "cache"
                if not raw:
                    if not download or stats["stop"] or (limit and stats["requested"] >= limit):
                        if download and not stats["stop"]:
                            stats["stop"] = "batch_limit"
                        record(job, "pending", "", False)
                        continue
                    source = "API"
                    try:
                        if budget and budget.limit and budget.count >= budget.limit:
                            raise Stop("request_budget")
                        stats["requested"] += 1
                        blob = download(r)
                        if not zipfile.is_zipfile(io.BytesIO(blob)):
                            raise Bad("invalid_zip")
                        atomic(job.src, blob)
                        del blob
                        raw = stamp(job.src)
                    except Bad as exc:
                        save(job, prefix + stamp(job.src), source, str(exc), None)
                        continue
                    except Stop as exc:
                        stats["stop"] = str(exc)
                        record(job, "pending", "", False)
                        continue
                if pool is None:
                    if workers == 1:
                        pool = stack.enter_context(ThreadPoolExecutor(max_workers=1))
                    else:
                        pool = stack.enter_context(
                            ProcessPoolExecutor(
                                max_workers=workers, mp_context=multiprocessing.get_context("spawn")
                            )
                        )
                pending.append((pool.submit(parse_safe, parser, job), job, prefix + raw, source))
                while pending and (len(pending) >= workers + 1 or pending[0][0].done()):
                    drain()
        except KeyboardInterrupt:
            stats["stop"] = "interrupted"
            raise
        except Exception:
            stats["stop"] = "execution_failed"
            raise
        finally:
            try:
                while pending:
                    drain()
            finally:
                snapshot()

        # Stream the compact rows in input order. Never retain all parsed sections in RAM.
        def ordered():
            for job in jobs:
                state, source = results[job.receipt]
                payload = None
                if state != "pending":
                    payload = db.execute(
                        "SELECT payload FROM history WHERE family=? AND receipt=?", (group, job.receipt)
                    ).fetchone()[0]
                yield job, state, source, json.loads(payload) if payload else None

        yield from ordered()
    print(
        "대상 {total} · 성공 {completed} · 분석 {parsed} · 기록 재사용 {reused} · "
        "오류 {failed} · 대기 {pending} · HTTP {http_requests}".format(**stats),
        stats["stop"],
        flush=True,
    )

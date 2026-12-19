"""Persist annual reports to private R2 objects and a Supabase PostgreSQL ledger."""

import argparse
import hashlib
import json
import os
import re
import sys
import uuid
import zipfile
import zlib
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote, urlsplit

import bulk
import collect

ROOT = Path(__file__).resolve().parent
PREFIX = "finote/annual/v1"
JSON_LIMIT = 256 * 1024 * 1024


def digest(data):
    return hashlib.sha256(data).hexdigest()


@lru_cache(maxsize=1)
def parser_hash():
    h = hashlib.sha256()
    for name in ("bulk.py", "collect.py", "finote_classify.py"):
        h.update((ROOT / name).read_bytes())
    return h.digest()


def version(row):
    return digest(parser_hash() + json.dumps(row[:4], ensure_ascii=False).encode())


def object_key(receipt, sha, ext):
    return f"{PREFIX}/{receipt}/{sha}.{ext}"


class Objects:
    def __init__(self, client, bucket):
        self.client = client
        self.bucket = bucket

    def read(self, key, sha, limit):
        result = self.client.get_object(Bucket=self.bucket, Key=key)
        body = result["Body"]
        try:
            data = body.read(limit + 1)
        finally:
            body.close()
        if len(data) > limit or digest(data) != sha:
            raise bulk.Stop("object_integrity_error")
        return data

    def put(self, receipt, ext, data):
        from botocore.exceptions import ClientError

        sha = digest(data)
        key = object_key(receipt, sha, ext)
        try:
            self.client.put_object(
                Bucket=self.bucket, Key=key, Body=data, IfNoneMatch="*", ContentType="application/" + ext
            )
        except ClientError as exc:
            if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 412:
                raise
        # A pre-existing object may be left by a prior interrupted commit.
        self.read(key, sha, len(data))
        return sha


def lookup(db, receipt, ver):
    return db.execute(
        """
        select f.ticker, f.zip_sha, e.json_sha
        from finote_archive.filings f
        left join finote_archive.extractions e on (e.receipt=f.receipt and e.version=%s)
        where f.receipt=%s""",
        (ver, receipt),
    ).fetchone()


def check_source(record, code, sha=None):
    if record and (record[0] != code or (sha and record[1] != sha)):
        raise bulk.Stop("source_conflict")


def cache_raw(job, raw):
    if job.src.exists():
        if job.src.stat().st_size != len(raw) or digest(job.src.read_bytes()) != digest(raw):
            raise bulk.Stop("local_zip_conflict")
    else:
        bulk.atomic(job.src, raw)


def sync_one(db, objects, row, ver, cache, download):
    from psycopg.types.json import Jsonb

    code, name, _, receipt = row[:4]
    record = lookup(db, receipt, ver)
    check_source(record, code)
    if record and record[2]:
        return "reused"
    job = bulk.Job(receipt, cache / (receipt + ".zip"), cache / (receipt + ".json"), row[:4])
    if record:
        raw = objects.read(object_key(receipt, record[1], "zip"), record[1], collect.LIMIT)
    elif job.src.exists():
        if job.src.stat().st_size > collect.LIMIT:
            raise bulk.Bad("zip_size")
        raw = job.src.read_bytes()
    else:
        raw = download(receipt)
    # Check receipt, title and the main file CRC before committing the immutable source.
    try:
        collect.read_zip(raw, receipt)
    except (zipfile.BadZipFile, RuntimeError, EOFError, ValueError, zlib.error):
        raise bulk.Bad("invalid_zip") from None
    cache_raw(job, raw)
    if not record:
        sha = objects.put(receipt, "zip", raw)
        db.execute(
            """insert into finote_archive.filings(receipt,ticker,issuer,zip_sha,zip_bytes)
                      values (%s,%s,%s,%s,%s) on conflict do nothing""",
            (receipt, code, name, sha, len(raw)),
        )
        check_source(lookup(db, receipt, ver), code, sha)
    state, parsed = bulk.parse_safe(collect.parse_annual, job)
    if parsed is None:
        return state
    if job.dest.stat().st_size > JSON_LIMIT:
        raise bulk.Bad("json_size")
    payload = job.dest.read_bytes()
    doc = json.loads(payload)
    if doc["zip_sha256"] != digest(raw):
        raise bulk.Stop("local_zip_conflict")
    json_sha = objects.put(receipt, "json", payload)
    db.execute(
        """insert into finote_archive.extractions(receipt,version,json_sha,candidates,signals)
                  values (%s,%s,%s,%s,%s) on conflict do nothing""",
        (receipt, ver, json_sha, Jsonb(doc["candidates"]), Jsonb(doc["signals"])),
    )
    if lookup(db, receipt, ver)[2] != json_sha:
        raise bulk.Stop("extraction_conflict")
    return state


def restore_one(db, objects, row, ver, cache):
    code, _, _, receipt = row[:4]
    record = lookup(db, receipt, ver)
    if not record:
        raise bulk.Stop("source_missing")
    check_source(record, code)
    _, zip_sha, json_sha = record
    job = bulk.Job(receipt, cache / (receipt + ".zip"), cache / (receipt + ".json"), row[:4])
    raw = objects.read(object_key(receipt, zip_sha, "zip"), zip_sha, collect.LIMIT)
    cache_raw(job, raw)
    if json_sha:
        payload = objects.read(object_key(receipt, json_sha, "json"), json_sha, JSON_LIMIT)
        doc = json.loads(payload)
        if (doc["code"], doc["receipt"], doc["zip_sha256"]) != (code, receipt, zip_sha):
            raise bulk.Stop("extraction_mismatch")
        if job.dest.exists() and digest(job.dest.read_bytes()) != json_sha:
            raise bulk.Stop("local_json_conflict")
        if not job.dest.exists():
            bulk.atomic(job.dest, payload)
        return "restored"
    return "raw_only"


def download(receipt):
    key = os.getenv("DART_API_KEY", "").strip()
    if not re.fullmatch("[a-zA-Z0-9]{40}", key):
        raise bulk.Stop("key_missing_or_invalid")
    return collect.fetch(receipt, key)


def run(args, db, objects):
    if args.action == "check":
        rights = db.execute("""
            select bool_and(has_table_privilege(t, 'SELECT')
                        and has_table_privilege(t, 'INSERT')
                        and not has_table_privilege(t, 'UPDATE')
                        and not has_table_privilege(t, 'DELETE'))
            from unnest(array['finote_archive.filings','finote_archive.extractions',
                              'finote_archive.attempts']) as names(t)""").fetchone()[0]
        if not rights:
            raise bulk.Stop("unexpected_database_privileges")
        lookup(db, "00000000000000", "0" * 64)
        objects.put("probe", "json", b'{"finote":1}')
        print("R2 write/read and PostgreSQL grants OK")
        return 0
    rows = collect.select(args.input, args.codes)
    # Preload completed and held versions instead of a remote lookup per skipped filing.
    done, held = set(), set()
    if args.action == "sync":
        ids = [row[3] for row in rows]
        done = set(
            db.execute(
                """select f.ticker, e.receipt, e.version from finote_archive.extractions e
                                 join finote_archive.filings f using (receipt)
                                 where e.receipt = any(%s)""",
                (ids,),
            ).fetchall()
        )
        if not args.retry_failed:
            held = set(
                db.execute(
                    """select receipt, version from finote_archive.attempts
                                      where receipt = any(%s) and needs_review""",
                    (ids,),
                ).fetchall()
            )
    run_id = uuid.uuid4()
    failed = processed = reused = blocked = 0
    with bulk.session(args) as budget:
        for row in rows:
            receipt = row[3]
            ver = version(row)
            if args.action == "restore":
                print(row[0], restore_one(db, objects, row, ver, args.cache))
                continue
            if (row[0], receipt, ver) in done:
                reused += 1
                continue
            if (receipt, ver) in held:
                blocked += 1
                continue
            if processed >= args.limit:
                break
            start = budget.count
            stop = needs_review = False
            try:
                state = sync_one(db, objects, row, ver, args.cache, download)
            except (bulk.Stop, bulk.Bad) as exc:
                state = str(exc)
                stop = isinstance(exc, bulk.Stop)
                needs_review = isinstance(exc, bulk.Bad)
            except Exception as exc:
                state = "storage_error"
                print("storage_error", type(exc).__name__, file=sys.stderr)
                stop = True
            if state == "reused":
                reused += 1
                continue
            processed += 1
            if state not in ("review", "no_candidates") and not stop:
                needs_review = True
            db.execute(
                """insert into finote_archive.attempts(run_id,receipt,version,state,requests,needs_review)
                          values (%s,%s,%s,%s,%s,%s)""",
                (run_id, receipt, ver, state, budget.count - start, needs_review),
            )
            print(row[0], state, flush=True)
            failed += state not in ("review", "no_candidates")
            if stop:
                break
        if args.action == "sync":
            print(
                "처리",
                processed,
                "재사용",
                reused,
                "오류",
                failed,
                "검토 보류",
                blocked,
                "미확인",
                len(rows) - processed - reused - blocked,
                "DART 요청",
                budget.count,
            )
    return 2 if failed or blocked else 0


def setting(name):
    value = os.getenv(name, "").strip()
    if not value:
        raise bulk.Stop("missing_" + name)
    return value


def postgres_options(url):
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    if (
        parsed.scheme not in ("postgres", "postgresql")
        or not re.fullmatch(r"[a-z0-9-]+\.pooler\.supabase\.com", host)
        or not re.fullmatch(r"finote_collector\.[a-z0-9]+", parsed.username or "")
        or not parsed.password
        or parsed.port != 5432
        or parsed.path != "/postgres"
        or parsed.query
        or parsed.fragment
    ):
        raise bulk.Stop("invalid_session_pooler_url")
    return dict(
        host=host,
        port=5432,
        user=parsed.username,
        password=unquote(parsed.password),
        dbname="postgres",
        sslmode="verify-full",
        sslrootcert="system",
        connect_timeout=15,
        autocommit=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("check", "sync", "restore"))
    parser.add_argument("--codes", default="005930")
    parser.add_argument("--input", type=Path, default=ROOT / "inputs.jsonl")
    parser.add_argument("--cache", type=Path, default=Path("cache"))
    parser.add_argument("--limit", type=int, default=1)
    parser.add_argument("--max-requests", type=int, default=3)
    parser.add_argument("--retry-failed", action="store_true")
    args = parser.parse_args()
    args.out = args.cache
    args.delay = 1
    if args.limit < 1:
        parser.error("limit must be positive")
    import boto3
    import psycopg
    from botocore.config import Config

    account = setting("R2_ACCOUNT_ID")
    if not re.fullmatch("[a-f0-9]{32}", account):
        raise bulk.Stop("invalid_r2_account")
    client = boto3.client(
        "s3",
        endpoint_url=f"https://{account}.r2.cloudflarestorage.com",
        region_name="auto",
        aws_access_key_id=setting("R2_ACCESS_KEY_ID"),
        aws_secret_access_key=setting("R2_SECRET_ACCESS_KEY"),
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
            retries={"total_max_attempts": 3, "mode": "standard"},
        ),
    )
    objects = Objects(client, setting("R2_BUCKET"))
    with psycopg.connect(**postgres_options(setting("SUPABASE_DB_URL"))) as db:
        return run(args, db, objects)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (bulk.Stop, bulk.Bad) as exc:
        sys.exit(str(exc))
    except Exception as exc:
        # Database and SDK exceptions can contain connection details or source content.
        sys.exit("archive_error: " + type(exc).__name__)

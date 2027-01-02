"""Private NARU preview and CLI. Static exports remain usable without this service."""
import argparse
import csv
import functools
import hashlib
import http.server
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
import unicodedata
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
ENDPOINT = '/api/naru-survey/v1'
DAYS = 30
DAY = 86400
MAX_BYTES = 4096
CHOICES = ('yes', 'unsure', 'no')
FIELDS = ('business', 'value', 'again')


def catalog(build, version='active'):
    entries = {}
    retired = set(json.loads((ROOT/'landing/lib/unavailable.json').read_bytes()))
    for code, meta in json.loads((ROOT/'landing/lib'/f'{version}-catalog.json').read_bytes()).items():
        digest = meta['digest']
        # Only retire explicit historical pairs. Never skip or remap a missing live file.
        if f'{code}-{digest}' in retired:
            if version == 'active':
                raise ValueError('retired active version')
            continue
        data = json.loads((build/'engine/studies'/f'{code}-{digest}.json').read_bytes())
        questions = {q['id']: q['question'] for q in data['questions']}
        if (data['code'], data['inputDigest'], len(questions)) != (code, digest, meta['questions']):
            raise ValueError('catalog mismatch')
        profile = data.get('peerProfile')
        if profile and profile['methods']:
            questions['peer'] = profile['question']
        questions['none'] = '어려운 질문은 없었어요'
        entries[code, digest] = (data['name'], questions)
    return entries


def preview_catalog(build):
    entries = {}
    for version in ('q519', 'q520', 'q527', 'q532', 'active'):
        entries.update(catalog(build, version))
    return entries


def connect(path):
    db = sqlite3.connect(path, timeout=4)
    db.execute('PRAGMA secure_delete=ON')
    db.execute('CREATE TABLE IF NOT EXISTS responses (key TEXT PRIMARY KEY, code TEXT, digest TEXT, question TEXT, expires INTEGER NOT NULL)')
    return db


def expire(db):
    with db:
        db.execute('DELETE FROM responses WHERE expires <= ?', (int(time.time()),))


def ensure_extra(db):
    # The beta server can open old databases directly. Install atomically on first v2
    # receipt. Both triggers also cover expiration and withdrawal by a v1 server.
    db.execute("""CREATE TABLE IF NOT EXISTS response_extra (
        key TEXT PRIMARY KEY, business TEXT, value TEXT, again TEXT, comment TEXT)""")
    db.execute("""CREATE TRIGGER IF NOT EXISTS survey_expired AFTER DELETE ON responses
        BEGIN DELETE FROM response_extra WHERE key=OLD.key; END""")
    db.execute("""CREATE TRIGGER IF NOT EXISTS survey_removed AFTER INSERT ON responses
        WHEN NEW.code IS NULL BEGIN DELETE FROM response_extra WHERE key=NEW.key; END""")


def forget(db, key, now):
    # Retain only the original one-day retry barrier, even for repeated withdrawal.
    db.execute("""INSERT OR REPLACE INTO responses SELECT ?,NULL,NULL,NULL,?
                  WHERE NOT EXISTS (SELECT 1 FROM responses WHERE key=? AND code IS NULL)""",
               (key, now + DAY, key))


def valid_comment(text):
    if not 1 <= len(text) <= 160 or not text.strip():
        return False
    if any(unicodedata.category(c) in ('Cc', 'Cs', 'Cf') and c not in '\n\t\u200d'
           for c in text):
        return False
    plain = unicodedata.normalize('NFKC', text)
    return not re.search(r'(?:[0-9][ .()-]*){8}|@|https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b',
                         plain, re.I | re.ASCII)


def valid_extra(extra):
    return (type(extra) is dict and extra.keys() <= {*FIELDS, 'comment'}
            and all(type(v) is str and (valid_comment(v) if k == 'comment' else v in CHOICES)
                    for k,v in extra.items()))


def receive(db, entries, body):
    if type(body) is not dict or any(type(x) is not str for k,x in body.items() if k != 'extra'):
        return 400, 'invalid'
    token = body.get('token', '')
    if not re.fullmatch('[0-9a-f]{64}', token):
        return 400, 'invalid'
    key = hashlib.sha256(bytes.fromhex(token)).hexdigest()
    with db:
        db.execute('BEGIN IMMEDIATE')
        now = int(time.time())
        if set(body) == {'action', 'token'} and body['action'] == 'withdraw':
            forget(db, key, now)
            return 200, 'removed'
        fields = {'action', 'token', 'code', 'digest', 'id'}
        extra = None
        if body.get('action') == 'consent-v2':
            if (set(body) != fields | {'extra'} or not valid_extra(body['extra'])
                    or not (body['id'] or body['extra'])):
                return 400, 'invalid'
            extra = tuple(body['extra'].get(k) for k in (*FIELDS, 'comment'))
        elif set(body) != fields or body['action'] != 'consent-v1':
            return 400, 'invalid'
        code, digest, question = (body[k] for k in ('code','digest','id'))
        if ((code, digest) not in entries or
                ((question or extra is None) and question not in entries[code, digest][1])):
            return 422, 'unknown'
        old = db.execute('SELECT code,digest,question,expires FROM responses WHERE key=?', (key,)).fetchone()
        if old:
            if old[:3] != (code,digest,question) or old[3] <= now:
                return 409, 'conflict'
            prior = None
            if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='response_extra'").fetchone():
                prior = db.execute('SELECT business,value,again,comment FROM response_extra WHERE key=?',
                                   (key,)).fetchone()
            if prior != extra:
                return 409, 'conflict'
            return 200, 'accepted'
        db.execute('INSERT INTO responses VALUES (?,?,?,?,?)', (key, code, digest, question, now + DAYS*DAY))
        if extra is not None:
            ensure_extra(db)
            db.execute('INSERT INTO response_extra VALUES (?,?,?,?,?)', (key, *extra))
        return 201, 'accepted'


def totals(db):
    # Keep the original report's denominator: explicit answers, including 'none'.
    rows = db.execute("""SELECT code,digest,question,count(*) FROM responses
                         WHERE code IS NOT NULL AND question <> '' AND expires>?
                         GROUP BY code,digest,question""", (int(time.time()),))
    return {(c,d,q): n for c,d,q,n in rows}


def report(db, entries, file):
    counts = totals(db)
    writer = csv.writer(file)
    writer.writerow(['기업명','종목코드','질문 버전','문항 ID','문항','선택 수','전체 응답 수','선택 비중(%)'])
    groups = {}
    for c,d,q in counts:
        groups.setdefault((c,d), []).append(q)
    for group, ids in sorted(groups.items()):
        name, questions = entries.get(group, ('이전 버전', {}))
        total = sum(counts[*group,q] for q in ids)
        for q in sorted(ids, key=lambda i:(-counts[*group,i],i)):
            n = counts[*group,q]
            writer.writerow([name,*group,q,questions.get(q,'이전 문항'),n,total,round(100*n/total,2)])


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('duplicate JSON field')
    return obj


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Do not log client IPs, headers or response content.

    def list_directory(self, path):
        self.send_error(404)

    def send_head(self):
        if urlsplit(self.path).path.startswith('/api/'):
            self.send_error(404)
            return
        path = Path(self.translate_path(self.path)).resolve()
        if not any(path.is_relative_to(p) for p in self.server.static_roots):
            self.send_error(404)
            return
        return super().send_head()

    def reply(self, status, result):
        data = json.dumps({'status':result}).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path != ENDPOINT:
            return self.reply(404, 'missing')
        h = self.headers
        if (any(len(h.get_all(name, [])) != 1 for name in ('Origin','X-Naru-Survey','Content-Type','Content-Length'))
                or h.get('Origin') not in self.server.origins or h.get('X-Naru-Survey') != '1'
                or h.get('Sec-Fetch-Site', 'same-origin') != 'same-origin'):
            return self.reply(403, 'denied')
        if h.get_content_type() != 'application/json' or 'Transfer-Encoding' in h or 'Content-Encoding' in h:
            return self.reply(415, 'invalid')
        size = h.get('Content-Length','')
        if not re.fullmatch('[0-9]{1,4}',size) or not 0 < int(size) <= MAX_BYTES:
            return self.reply(413, 'invalid')
        self.connection.settimeout(5)
        try:
            raw = self.rfile.read(int(size))
            if len(raw) != int(size):
                raise ValueError('incomplete request')
            body = json.loads(raw.decode(), object_pairs_hook=unique)
        except (ValueError, OSError, RecursionError):
            return self.reply(413 if int(size) > 512 else 400, 'invalid')
        if int(size) > 512 and (type(body) is not dict or body.get('action') != 'consent-v2'):
            return self.reply(413, 'invalid')
        try:
            db = connect(self.server.database)
            try:
                status, result = receive(db, self.server.entries, body)
            finally:
                db.close()
        except sqlite3.Error:
            return self.reply(503, 'retry')
        self.reply(status, result)


class Server(http.server.ThreadingHTTPServer):
    next_cleanup = 0

    def service_actions(self):
        if time.monotonic() >= self.next_cleanup:
            self.next_cleanup = time.monotonic() + 60
            try:
                db = connect(self.database)
                try:
                    expire(db)
                finally:
                    db.close()
            except sqlite3.Error:
                print('survey cleanup unavailable',file=sys.stderr)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command',choices=['serve','report'])
    parser.add_argument('--db',type=Path,required=True)
    parser.add_argument('--build',type=Path,default=ROOT/'landing/out')
    parser.add_argument('--root',type=Path)
    parser.add_argument('--origin',action='append',default=[])
    parser.add_argument('--bind',default='127.0.0.1')
    parser.add_argument('--port',type=int,default=3519)
    a = parser.parse_args()
    os.umask(0o077)
    static = (a.root or a.build).resolve()
    roots = [static] + [p.resolve() for p in static.iterdir() if p.is_symlink() and p.is_dir()]
    dbpath = a.db.resolve()
    if any(dbpath.is_relative_to(p) for p in roots+[ROOT,a.build.resolve()]):
        parser.error('Use a private database outside the static directories and checkout')
    entries = preview_catalog(a.build)
    dbpath.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    if a.command == 'report' and not dbpath.is_file():
        parser.error('Missing database')
    db = connect(dbpath)
    expire(db)
    if a.command == 'report':
        report(db, entries, sys.stdout)
        db.close()
        return
    db.close()
    with Server((a.bind, a.port), functools.partial(Handler, directory=str(static))) as httpd:
        httpd.database, httpd.static_roots, httpd.entries = dbpath, roots, entries
        httpd.origins = {f'http://127.0.0.1:{a.port}',f'http://localhost:{a.port}',*a.origin}
        httpd.serve_forever()


if __name__ == '__main__':
    main()

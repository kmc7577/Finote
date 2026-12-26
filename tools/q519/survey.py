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
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
ENDPOINT = '/api/naru-survey/v1'
DAYS = 30
DAY = 86400


def catalog(build, version='active'):
    entries = {}
    for code, meta in json.loads((ROOT/'landing/lib'/f'{version}-catalog.json').read_bytes()).items():
        digest = meta['digest']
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


def connect(path):
    db = sqlite3.connect(path, timeout=4)
    db.execute('PRAGMA secure_delete=ON')
    db.execute('CREATE TABLE IF NOT EXISTS responses (key TEXT PRIMARY KEY, code TEXT, digest TEXT, question TEXT, expires INTEGER NOT NULL)')
    return db


def expire(db):
    with db:
        db.execute('DELETE FROM responses WHERE expires <= ?', (int(time.time()),))


def receive(db, entries, body):
    if type(body) is not dict or any(type(x) is not str for x in body.values()):
        return 400, 'invalid'
    token = body.get('token', '')
    if not re.fullmatch('[0-9a-f]{64}', token):
        return 400, 'invalid'
    key = hashlib.sha256(bytes.fromhex(token)).hexdigest()
    now = int(time.time())
    with db:
        db.execute('BEGIN IMMEDIATE')
        if set(body) == {'action', 'token'} and body['action'] == 'withdraw':
            # Forget the answer immediately. Block a late delivery of the same request.
            db.execute('INSERT OR REPLACE INTO responses VALUES (?,NULL,NULL,NULL,?)', (key, now + DAY))
            return 200, 'removed'
        if set(body) != {'action', 'token', 'code', 'digest', 'id'} or body['action'] != 'consent-v1':
            return 400, 'invalid'
        code, digest, question = (body[k] for k in ('code','digest','id'))
        if (code, digest) not in entries or question not in entries[code, digest][1]:
            return 422, 'unknown'
        old = db.execute('SELECT code,digest,question,expires FROM responses WHERE key=?', (key,)).fetchone()
        if old:
            if old[:3] != (code,digest,question) or old[3] <= now:
                return 409, 'conflict'
            return 200, 'accepted'
        db.execute('INSERT INTO responses VALUES (?,?,?,?,?)', (key, code, digest, question, now + DAYS*DAY))
        return 201, 'accepted'


def totals(db):
    rows = db.execute('SELECT code,digest,question,count(*) FROM responses WHERE code IS NOT NULL AND expires>? GROUP BY code,digest,question', (int(time.time()),))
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
        if (h.get('Origin') not in self.server.origins or h.get('X-Naru-Survey') != '1'
                or h.get('Sec-Fetch-Site', 'same-origin') != 'same-origin'):
            return self.reply(403, 'denied')
        if h.get_content_type() != 'application/json' or 'Transfer-Encoding' in h:
            return self.reply(415, 'invalid')
        size = h.get('Content-Length','')
        if not re.fullmatch('[0-9]{1,4}',size) or not 0 < int(size) <= 512:
            return self.reply(413, 'invalid')
        self.connection.settimeout(5)
        try:
            body = json.loads(self.rfile.read(int(size)))
        except (ValueError, OSError):
            return self.reply(400, 'invalid')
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
    entries = {**catalog(a.build, 'q519'), **catalog(a.build, 'q520'), **catalog(a.build)}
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

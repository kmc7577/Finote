"""Invite-only NARU rehearsal. Loopback only. Requires a trusted TLS proxy outside tests."""
import argparse
from base64 import b64encode
from collections import deque
from contextlib import closing
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import sqlite3
import sys
from threading import Lock
from urllib.parse import urlsplit
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'q519'))
import survey
import progress

COOKIE = '__Host-naru-beta'
INVITE_SECONDS = 15*60
SESSION_SECONDS = 30*60
CATALOG = survey.ROOT/'landing/lib/active-catalog.json'


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('duplicate JSON field')
    return obj


class Export:
    """Serve only an immutable snapshot. Never resolve request paths against the filesystem."""
    def __init__(self, build, catalog=CATALOG, base_path='', *, local=False):
        if not re.fullmatch(r'(/[-a-zA-Z0-9_]+)*', base_path) or build.is_symlink():
            raise ValueError('invalid export root or base path')
        self.base = base_path
        self.root = build.resolve(strict=True)
        self.files = {}
        manifest = {}
        for path in self.root.rglob('*'):
            name = path.relative_to(self.root).as_posix()
            if path.is_symlink() or not re.fullmatch(r'[\w./-]+', name, re.ASCII) or any(
                    part.startswith('.') for part in Path(name).parts):
                raise ValueError('hidden or linked file in export')
            if path.is_dir():
                continue
            if not path.is_file() or (not local and path.stat().st_nlink != 1) or not re.fullmatch(
                    r'((404/|analyze/|_not-found/)?(index|404|__next[.\w-]*)\.(html|txt)|icon\.svg|'
                    r'_next/static/.+\.(css|js|woff2|svg)|engine/.+\.(json|js|css))', name):
                raise ValueError('unexpected file in export')
            data = path.read_bytes()
            self.files[base_path + '/' + name] = data
            manifest[name] = sha256(data).hexdigest()
        self.start = base_path + '/analyze/'
        if self.start + 'index.html' not in self.files or base_path + '/index.html' not in self.files:
            raise ValueError('missing export pages')
        catalog_bytes = catalog.read_bytes()
        manifest['@catalog'] = sha256(catalog_bytes).hexdigest()
        manifest['@base'] = base_path
        self.fingerprint = sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()
        self.entries = {}
        for code, meta in json.loads(catalog_bytes, object_pairs_hook=unique).items():
            digest = meta['digest']
            if not re.fullmatch('[0-9]{6}', code) or not re.fullmatch('[a-f0-9]{16}', digest):
                raise ValueError('invalid study key')
            study = json.loads(self.files[f'{base_path}/engine/studies/{code}-{digest}.json'])
            qs = {q['id']: q['question'] for q in study['questions']}
            if (study['code'] != code or study['inputDigest'] != digest or not qs
                    or len(qs) != len(study['questions']) or len(qs) != meta['questions']
                    or {'none','peer'} & qs.keys()):
                raise ValueError('catalog mismatch')
            if (study.get('peerProfile') or {}).get('methods'):
                qs['peer'] = study['peerProfile']['question']
            qs['none'] = '어려운 질문은 없었어요'
            self.entries[code,digest] = (study['name'], qs)
        if not self.entries:
            raise ValueError('empty catalog')
        self.codes = {c for c,d in self.entries}

    def permitted(self, path):
        prefix = self.base + '/engine/'
        if not path.startswith(prefix):
            return True
        name = path[len(prefix):]
        if name.startswith('studies/'):
            m = re.fullmatch(r'studies/([0-9]{6})-([0-9a-f]{16})[.]json', name)
            return bool(m and m.groups() in self.entries)
        m = re.match(r'(?:company|products|insights|overview)/([0-9]{6})[.-]', name)
        return not m or m[1] in self.codes


def hashed(secret):
    return sha256(secret.encode('ascii')).hexdigest()


class Storage:
    def __init__(self, directory, *, initialize=False, withdrawal_only=False):
        self.root = directory.resolve()
        self.withdrawal_only = withdrawal_only
        if directory.is_symlink() or self.root.is_relative_to(survey.ROOT):
            raise ValueError('use a separate private directory outside the checkout')
        self.access = self.root/'access.sqlite'
        self.responses = self.root/'survey.sqlite'
        if initialize:
            self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        if self.root.stat().st_mode & 0o077:
            raise ValueError('private directory required (0700)')
        if initialize:
            if any(self.root.iterdir()):
                raise ValueError('initialize only a new, empty directory')
            for file in (self.access, self.responses):
                file.touch(mode=0o600, exist_ok=False)
            with self.connect(self.access) as db:
                db.execute('CREATE TABLE grants (kind TEXT, key TEXT PRIMARY KEY, expires INTEGER)')
            with closing(survey.connect(self.responses)):
                pass
        self.purge()

    def connect(self, file):
        if file.is_symlink() or file.stat().st_nlink != 1 or file.stat().st_mode & 0o077:
            raise ValueError('private database required (0600)')
        db = sqlite3.connect(file.as_uri()+'?mode=rw', uri=True, timeout=3)
        db.execute('PRAGMA secure_delete=ON')
        return closing(db)

    def invite(self):
        if self.withdrawal_only:
            raise ValueError('intake closed')
        code = secrets.token_urlsafe(24)
        with self.connect(self.access) as db, db:
            db.execute("INSERT INTO grants VALUES ('invite',?,?)",
                       (hashed(code), int(time.time()) + INVITE_SECONDS))
        return code

    def exchange(self, code):
        if not isinstance(code, str) or not re.fullmatch(r'[A-Za-z0-9_-]{32}', code):
            return None
        with self.connect(self.access) as db, db:
            db.execute('BEGIN IMMEDIATE')
            now = int(time.time())
            used = db.execute("DELETE FROM grants WHERE kind='invite' AND key=? AND expires>?",
                              (hashed(code),now))
            if used.rowcount != 1:
                return None
            session = secrets.token_hex(32)
            db.execute("INSERT INTO grants VALUES ('session',?,?)",
                       (hashed(session),now + SESSION_SECONDS))
        return session

    def active(self, session):
        if not re.fullmatch('[a-f0-9]{64}',session):
            return False
        with self.connect(self.access) as db:
            return bool(db.execute("SELECT 1 FROM grants WHERE kind='session' AND key=? AND expires>?",
                                   (hashed(session),int(time.time()))).fetchone())

    def withdraw(self, body, active):
        # The original receipt is a deletion capability even after the beta closes.
        # Never create records for arbitrary unauthenticated requests or renew a tombstone.
        token = body.get('token')
        if set(body) != {'action','token'} or not isinstance(token,str) or not re.fullmatch('[0-9a-f]{64}',token):
            return 400, 'invalid'
        key = sha256(bytes.fromhex(token)).hexdigest()
        with self.connect(self.responses) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT code FROM responses WHERE key=?',(key,)).fetchone()
            if not row and not active:
                return 403, 'denied'
            if not row or row[0] is not None:
                survey.forget(db,key,int(time.time()))
        return 200, 'removed'

    def purge(self):
        with self.connect(self.responses) as db:
            survey.expire(db)
            with db:
                progress.expire(db)
        try:
            with self.connect(self.access) as db, db:
                db.execute('DELETE FROM grants WHERE expires<=?', (int(time.time()),))
        except (sqlite3.Error, OSError, ValueError):
            if not self.withdrawal_only:
                raise
            print('beta access cleanup failed, withdrawals still available',file=sys.stderr,flush=True)


class Server(ThreadingHTTPServer):
    request_queue_size = 32

    def __init__(self, storage, export, *, collect=False, measure=False, origin=None, port=0):
        if origin is not None:
            if (not re.fullmatch(r'https://[a-z0-9-]+(\.[a-z0-9-]+)*(:[1-9][0-9]{0,4})?', origin)
                    or urlsplit(origin).port == 443):
                raise ValueError('one canonical HTTPS origin required')
        if storage.withdrawal_only and export:
            raise ValueError('intake closed')
        self.storage, self.export = storage, export
        self.collect = bool(export and collect)
        self.measure = bool(export and measure)
        self.limits = {'invite':deque(), 'submit':deque(), 'withdraw':deque(), 'progress':deque()}
        self.lock = Lock()
        self.cleanup_at = time.monotonic()+60
        self.invitation = (HERE/'invite.html').read_bytes()
        self.withdrawal = (HERE/'withdraw.html').read_bytes()
        super().__init__(('127.0.0.1',port), Handler)
        self.origin = origin or f'http://127.0.0.1:{self.server_port}'

    def invite(self):
        if not self.export:
            raise ValueError('intake closed')
        return self.storage.invite()

    def allowed(self, kind):
        # Small cohort, single instance. Limit independently without tracking participants.
        with self.lock:
            hits = self.limits[kind]
            now = time.monotonic()
            while hits and hits[0] <= now-60:
                hits.popleft()
            if len(hits) >= {'invite':24,'progress':600}.get(kind,90):
                return False
            hits.append(now)
            return True

    def service_actions(self):
        if time.monotonic() >= self.cleanup_at:
            self.cleanup_at = time.monotonic()+60
            try:
                self.storage.purge()
            except (sqlite3.Error, OSError, ValueError):
                self.collect = False
                self.export = None
                print('beta cleanup failed, intake closed', file=sys.stderr, flush=True)

    def handle_error(self, request, client_address):
        print('beta request failed', file=sys.stderr, flush=True)


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        pass

    def send_error(self, code, *args):
        self.status(code, 'denied')

    def status(self, code, result, **extra):
        self.reply(code,json.dumps({'status':result, **extra}).encode(),'application/json')

    def reply(self, code, data, mime='text/html', *, session=None, app=False):
        self.send_response_only(code)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','private, no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('X-Robots-Tag','noindex, nofollow')
        scripts = ["'self'"]
        if mime == 'text/html':
            if app:
                scripts.append("'unsafe-eval'")  # landing/lib/engine.ts reads legacy globals
            for inline in re.findall(rb'<script\b[^>]*>(.*?)</script>',data,re.S):
                if inline:
                    scripts.append("'sha256-" + b64encode(sha256(inline).digest()).decode() + "'")
        self.send_header('Content-Security-Policy',
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
            "form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; "
            "frame-src 'none'; connect-src 'self'; worker-src 'self'; script-src " + ' '.join(scripts))
        if session:
            self.send_header('Set-Cookie', f'{COOKIE}={session}; Path=/; Max-Age={SESSION_SECONDS}; Secure; HttpOnly; SameSite=Strict')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def single(self, key):
        values = self.headers.get_all(key,[])
        return values[0] if len(values)==1 else ''

    def active(self):
        sessions = [c.strip()[len(COOKIE)+1:] for c in self.single('Cookie').split(';')
                    if c.strip().startswith(COOKIE+'=')]
        return len(sessions)==1 and self.server.storage.active(sessions[0])

    def active_for_withdrawal(self):
        # Existing receipts authorize deletion independently. Only a valid live
        # session may reserve a new key to stop a submission still in flight.
        try:
            return self.active()
        except (sqlite3.Error, OSError, ValueError):
            return False

    def dispatch(self):
        origin = self.server.origin
        if (self.single('Host') != origin.split('://')[1]
                or (origin.startswith('https:') and self.single('X-Forwarded-Proto') != 'https')):
            return self.status(403,'denied')
        try:
            if self.command == 'POST':
                return self.post()
            return self.get()
        except (sqlite3.Error, OSError, ValueError):
            return self.status(503,'retry')

    do_GET = do_HEAD = do_POST = dispatch

    def get(self):
        export = self.server.export
        if self.path == '/withdraw':
            return self.reply(200,self.server.withdrawal)
        if self.path == '/invite' and export:
            return self.reply(200,self.server.invitation)
        if not export or not self.active():
            if 'text/html' in self.single('Accept'):
                message = '참여하려면 새 초대가 필요해요. 초대는 /invite 에서 확인해 주세요.' if export else '베타 참여가 끝났어요.'
                message += ' 보낸 설문과 이용 기록은 같은 브라우저에서 이 사이트의 /withdraw 로 접속해 삭제할 수 있어요.'
                return self.reply(403,message.encode(),'text/plain; charset=utf-8')
            return self.status(403,'denied')
        path, sep, query = self.path.partition('?')
        if sep and not ((path == export.base+'/icon.svg' and re.fullmatch(r'icon\.[\w-]+\.svg',query))
                        or (path.endswith('.txt') and re.fullmatch(r'_rsc=[\w-]{1,16}',query))):
            return self.status(404,'missing')
        if path.endswith('/'):
            path += 'index.html'
        if path not in export.files or not export.permitted(path):
            return self.status(404,'missing')
        self.reply(200,export.files[path],mimetypes.guess_type(path)[0],app=True)

    def post(self):
        invite = self.path == '/invite'
        if not invite and self.path != survey.ENDPOINT:
            return self.status(404,'missing')
        if (self.single('Origin') != self.server.origin
                or self.single('X-Naru-Invite' if invite else 'X-Naru-Survey') != '1'
                or ('Sec-Fetch-Site' in self.headers and self.single('Sec-Fetch-Site') != 'same-origin')):
            return self.status(403,'denied')
        if (self.single('Content-Type') != 'application/json' or
                any(h in self.headers for h in ('Transfer-Encoding','Content-Encoding','Expect'))):
            return self.status(415,'invalid')
        size = self.single('Content-Length')
        if not re.fullmatch('[1-9][0-9]{0,3}',size) or int(size)>(512 if invite else survey.MAX_BYTES):
            return self.status(413,'invalid')
        raw = self.rfile.read(int(size))
        try:
            body = json.loads(raw.decode(),object_pairs_hook=unique)
            if len(raw)!=int(size) or type(body) is not dict:
                raise ValueError()
        except (ValueError,RecursionError):
            return self.status(413 if int(size)>512 else 400,'invalid')
        if int(size)>512 and body.get('action') not in ('consent-v2','progress-v1'):
            return self.status(413,'invalid')
        export = self.server.export
        if invite:
            if not export or set(body)!={'code'}:
                return self.status(403,'denied')
            if not self.server.allowed('invite'):
                return self.status(429,'retry')
            session = self.server.storage.exchange(body['code'])
            if not session:
                return self.status(403,'denied')
            return self.reply(200,json.dumps({'start':export.start}).encode(),'application/json',session=session)
        if body.get('action') in ('progress-v1','progress-withdraw'):
            remove = body['action']=='progress-withdraw'
            active = bool(export and self.server.measure and (self.active_for_withdrawal() if remove else self.active()))
            if not remove and not active:
                return self.status(403,'denied')
            if not self.server.allowed('withdraw' if remove else 'progress'):
                return self.status(429,'retry')
            with self.server.storage.connect(self.server.storage.responses) as db:
                return self.status(*progress.receive(db,export.entries if export else {},body,active=active))
        if body.get('action') == 'withdraw':
            if not self.server.allowed('withdraw'):
                return self.status(429,'retry')
            active = bool(export and self.server.collect and self.active_for_withdrawal())
            return self.status(*self.server.storage.withdraw(body, active))
        if not export or not self.server.collect or not self.active():
            return self.status(403,'denied')
        if not self.server.allowed('submit'):
            return self.status(429,'retry')
        with self.server.storage.connect(self.server.storage.responses) as db:
            self.status(*survey.receive(db, export.entries, body))


def local_server(build, directory, *, collect=False, measure=False, base_path='', catalog=CATALOG):
    """Mock data only. Requires an empty private directory and always uses a random port."""
    export = Export(build,catalog,base_path,local=True)
    if directory.resolve().is_relative_to(export.root) or export.root.is_relative_to(directory.resolve()):
        raise ValueError('separate the state from the export')
    return Server(Storage(directory,initialize=True),export,collect=collect,measure=measure)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command',required=True)
    for name in ('inspect','init','issue','purge','report','serve','withdraw-only'):
        command = sub.add_parser(name)
        if name != 'inspect':
            command.add_argument('--state',type=Path,required=True)
        if name in ('inspect','report','serve'):
            command.add_argument('--build',type=Path,required=True)
            command.add_argument('--catalog',type=Path,required=True)
            command.add_argument('--base-path',default='')
            if name != 'inspect':
                command.add_argument('--approved-sha256',required=True)
        if name in ('serve','withdraw-only'):
            command.add_argument('--origin',required=True)
            command.add_argument('--port',type=int,default=3523)
        if name == 'serve':
            command.add_argument('--collect',action='store_true')
            command.add_argument('--measure',action='store_true')
    args = parser.parse_args()
    export = None
    if hasattr(args,'build'):
        if args.build.resolve().is_relative_to(survey.ROOT):
            parser.error('copy the reviewed export outside the checkout')
        export = Export(args.build,args.catalog,args.base_path)
        if args.command == 'inspect':
            print(export.fingerprint)
            return
        if (args.approved_sha256 != export.fingerprint or args.state.resolve().is_relative_to(export.root)
                or export.root.is_relative_to(args.state.resolve())):
            parser.error('check export approval and separate private storage')
    storage = Storage(args.state,initialize=args.command=='init',withdrawal_only=args.command=='withdraw-only')
    if args.command == 'issue':
        if not sys.stdout.isatty():
            parser.error('use a private interactive terminal with recording disabled')
        print(storage.invite())
    if args.command == 'report':
        with storage.connect(storage.responses) as db:
            survey.report(db,export.entries,sys.stdout)
    if args.command in ('serve','withdraw-only'):
        with Server(storage,export,collect=getattr(args,'collect',False),
                    measure=getattr(args,'measure',False),origin=args.origin, port=args.port) as server:
            server.serve_forever()


if __name__=='__main__':
    main()

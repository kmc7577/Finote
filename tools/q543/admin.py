"""나루 베타 설문·진행 집계 전용 로컬 관리자 서버. 비공개 터미널에서만 실행하세요."""
from base64 import b64encode
from collections import deque
import csv
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import sys
from threading import Lock
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'q526'))
import dashboard

CODE_SECONDS = 5 * 60
SESSION_SECONDS = 30 * 60
COOKIE = '__Secure-naru-admin'
READ_ERRORS = (OSError, ValueError, TypeError, KeyError, sqlite3.Error, RecursionError)


def csv_bytes(data):
    output = io.StringIO(newline='')
    writer = csv.writer(output, quoting=csv.QUOTE_ALL)
    for i, row in enumerate(dashboard.csv_rows(data)):
        if i:
            row[0] = data['kind'] + ' · ' + row[0]
        writer.writerow(map(dashboard.safe, row))
    return output.getvalue().encode('utf-8-sig')


class Server(ThreadingHTTPServer):
    """One operator, a single-use code and one revocable in-memory session per process."""

    def __init__(self, read, *, demo=False, port=0):
        self.read = read
        self.kind = '가상 예시' if demo else '비공개 집계'
        self.page = (HERE/'admin.html').read_text(encoding='utf8').encode()
        scripts = re.findall(rb'<script\b[^>]*>(.*?)</script>', self.page, re.S)
        hashes = ' '.join("'sha256-" + b64encode(sha256(s).digest()).decode() + "'" for s in scripts)
        self.policy = ("default-src 'none'; connect-src 'self'; img-src data:; style-src 'unsafe-inline'; "
                       "base-uri 'none'; frame-ancestors 'none'; form-action 'none'; script-src " + hashes)
        self.lock = Lock()
        self.attempts = deque()
        self.code = secrets.token_urlsafe(24)
        self.code_until = time.monotonic() + CODE_SECONDS
        self.session = None
        self.session_until = 0
        super().__init__(('127.0.0.1', port), Handler)
        self.host = f'127.0.0.1:{self.server_port}'
        self.origin = 'http://' + self.host

    def handle_error(self, request, client_address):
        # Never log request data, local filenames or database errors.
        print('관리자 요청을 처리하지 못했어요.', file=sys.stderr)

    def login(self, code):
        with self.lock:
            now = time.monotonic()
            while self.attempts and self.attempts[0] <= now - 60:
                self.attempts.popleft()
            if len(self.attempts) >= 10:
                return 429, None
            self.attempts.append(now)
            if (not self.code or now >= self.code_until or not isinstance(code, str)
                    or not code.isascii() or not secrets.compare_digest(self.code, code)):
                return 401, None
            self.code = None
            self.session = secrets.token_hex(32)
            self.session_until = now + SESSION_SECONDS
            return 200, self.session

    def authorize(self, cookie, *, revoke=False):
        with self.lock:
            if (not self.session or time.monotonic() >= self.session_until or not cookie.isascii()
                    or not secrets.compare_digest(self.session, cookie)):
                return False
            if revoke:
                self.session = None
            return True


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        pass

    def send_error(self, code, *args):
        self.status(code)

    def reply(self, code, data, mime, *, cookie=None):
        self.send_response_only(code)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'private, no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', self.server.policy)
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Robots-Tag', 'noindex, nofollow')
        if cookie is not None:
            age = SESSION_SECONDS if cookie else 0
            self.send_header('Set-Cookie', f'{COOKIE}={cookie}; Path=/api/; Max-Age={age}; '
                             'Secure; HttpOnly; SameSite=Strict')
        if mime == 'text/csv':
            self.send_header('Content-Disposition', 'attachment; filename="summary.csv"')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def status(self, code, *, cookie=None):
        result = 'ok' if code == 200 else 'retry' if code in (429, 503) else 'denied'
        self.reply(code, json.dumps({'status': result}).encode(), 'application/json', cookie=cookie)

    def single(self, key):
        values = self.headers.get_all(key, [])
        return values[0] if len(values) == 1 else ''

    def session(self):
        matches = [part.strip().partition('=')[2] for part in self.single('Cookie').split(';')
                   if part.strip().startswith(COOKIE + '=')]
        return matches[0] if len(matches) == 1 else ''

    def dispatch(self):
        if (self.single('Host') != self.server.host
                or ('Origin' in self.headers and self.single('Origin') != self.server.origin)
                or any(k in self.headers for k in ('Forwarded', 'X-Forwarded-For', 'X-Forwarded-Host',
                                                    'X-Forwarded-Proto'))):
            return self.status(403)
        if self.path == '/' and self.command == 'GET':
            return self.reply(200, self.server.page, 'text/html')
        if self.path not in ('/api/login', '/api/logout', '/api/summary', '/api/summary.csv'):
            return self.status(404)
        if (self.single('X-Naru-Admin') != '1'
                or ('Sec-Fetch-Site' in self.headers and self.single('Sec-Fetch-Site') != 'same-origin')):
            return self.status(403)
        if self.command == 'POST':
            return self.post()
        if self.path not in ('/api/summary', '/api/summary.csv'):
            return self.status(405)
        cookie = self.session()
        if not self.server.authorize(cookie):
            return self.status(401)
        try:
            data = dict(self.server.read(), kind=self.server.kind)
            csv_file = self.path.endswith('.csv')
            body = csv_bytes(data) if csv_file else json.dumps(data, ensure_ascii=False).encode()
        except READ_ERRORS:
            return self.status(503)
        # A concurrent logout or timeout can occur while reading SQLite.
        if not self.server.authorize(cookie):
            return self.status(401)
        self.reply(200, body, 'text/csv' if csv_file else 'application/json')

    do_GET = do_POST = dispatch

    def post(self):
        if self.path not in ('/api/login', '/api/logout'):
            return self.status(405)
        if self.single('Origin') != self.server.origin:
            return self.status(403)
        if (self.single('Content-Type') != 'application/json'
                or any(k in self.headers for k in ('Transfer-Encoding', 'Content-Encoding', 'Expect'))):
            return self.status(415)
        length = self.single('Content-Length')
        if not re.fullmatch('[1-9][0-9]{0,2}', length) or int(length) > 256:
            return self.status(413)
        raw = self.rfile.read(int(length))
        try:
            body = json.loads(raw.decode(), object_pairs_hook=dashboard.beta.unique)
        except (ValueError, RecursionError):
            return self.status(400)
        if len(raw) != int(length) or not isinstance(body, dict):
            return self.status(400)
        if self.path == '/api/login' and set(body) == {'code'}:
            status, session = self.server.login(body['code'])
            return self.status(status, cookie=session)
        if self.path == '/api/logout' and body == {}:
            if not self.server.authorize(self.session(), revoke=True):
                return self.status(401)
            return self.status(200, cookie='')
        self.status(400)


def main():
    os.umask(0o077)
    parser = dashboard.PrivateParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('demo', 'serve'):
        command = commands.add_parser(name)
        command.add_argument('--port', type=int, default=0)
        if name == 'serve':
            for field in ('state', 'build', 'catalog'):
                command.add_argument('--' + field, type=Path, required=True)
            command.add_argument('--base-path', default='')
            command.add_argument('--approved-sha256', required=True)
    args = parser.parse_args()
    if not (sys.stdin.isatty() and sys.stdout.isatty()):
        parser.exit(2, '녹화·기록을 끈 비공개 터미널에서 실행하세요.\n')
    if not 0 <= args.port <= 65535:
        parser.error('invalid port')
    demo = args.command == 'demo'
    # Q5.26 checks permissions and build approval and opens a fresh read-only
    # transaction. Never construct beta.Storage here, even at startup (it purges).
    read = dashboard.demo if demo else lambda: dashboard.read(args)
    try:
        read()  # Fail closed before displaying a login code.
        with Server(read, demo=demo, port=args.port) as server:
            print(f'{server.kind} · {server.origin}/\n관리자 일회용 코드 (5분)  {server.code}\n'
                  '로그인 후 30분간 사용할 수 있어요. 종료하려면 Ctrl+C를 누르세요.', flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except READ_ERRORS:
        parser.exit(2, '비공개 경로·권한, 승인된 빌드, DB와 로컬 포트를 확인하세요.\n')


if __name__ == '__main__':
    main()

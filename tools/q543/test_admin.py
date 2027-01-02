"""Loopback HTTP, fictional companies and isolated temporary storage only."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stderr, redirect_stdout
import csv
from http.client import HTTPConnection
import io
import json
import os
from pathlib import Path
import sys
import tempfile
from threading import Event, Thread
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import admin
from admin import dashboard

SUMMARY = '/api/summary'
CSV = SUMMARY + '.csv'
LOGIN = '/api/login'
LOGOUT = '/api/logout'


class TestAdmin(unittest.TestCase):
    def start(self, read=dashboard.demo):
        self.server = self.enterContext(admin.Server(read, demo=read is dashboard.demo))
        thread = Thread(target=self.server.serve_forever, args=(0.01,), daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.code = self.server.code

    def request(self, path=SUMMARY, body=None, cookie='', headers=None, extra=()):
        h = {'Host': self.server.host, 'X-Naru-Admin': '1', 'Sec-Fetch-Site': 'same-origin'}
        if body is not None:
            if not isinstance(body, bytes):
                body = json.dumps(body).encode()
            h.update({'Origin': self.server.origin, 'Content-Type': 'application/json',
                      'Content-Length': str(len(body))})
        if cookie:
            h['Cookie'] = cookie
        h.update(headers or {})
        con = HTTPConnection('127.0.0.1', self.server.server_port, timeout=4)
        try:
            con.putrequest('GET' if body is None else 'POST', path, skip_host=True)
            for key, value in [*h.items(), *extra]:
                if value is not None:
                    con.putheader(key, value)
            con.endheaders(body)
            response = con.getresponse()
            return response.status, response.read(), response.headers
        finally:
            con.close()

    def login(self):
        code, data, headers = self.request(LOGIN, {'code': self.code})
        self.assertEqual((code, json.loads(data)), (200, {'status': 'ok'}))
        self.assertNotIn(self.code, str(headers))
        for flag in ('HttpOnly', 'SameSite=Strict', 'Secure', 'Max-Age=1800', 'Path=/api/'):
            self.assertIn(flag, headers['Set-Cookie'])
        self.assertNotIn('Domain=', headers['Set-Cookie'])
        return headers['Set-Cookie'].split(';')[0]

    def test_public_shell_and_protected_routes(self):
        self.start()
        self.assertEqual(self.server.server_address[0], '127.0.0.1')
        with redirect_stderr(io.StringIO()) as log:
            for path, expected in [('/', 200), (SUMMARY, 401), (CSV, 401), ('/invite', 404),
                                   ('/api/naru-survey/v1', 404), ('/survey.sqlite', 404),
                                   (SUMMARY + '?code=' + self.code, 404)]:
                status, data, headers = self.request(path)
                self.assertEqual(status, expected)
                self.assertIn('no-store', headers['Cache-Control'])
                self.assertIn("frame-ancestors 'none'", headers['Content-Security-Policy'])
                self.assertNotIn('Access-Control-Allow-Origin', headers)
                self.assertNotIn('Set-Cookie', headers)
                self.assertNotIn(self.code.encode(), data)
                self.assertNotIn('가상제과'.encode(), data)
            self.assertEqual(log.getvalue(), '')

    def test_reject_ambiguous_and_cross_origin_requests(self):
        self.start()
        valid = {'code': self.code}
        for header in [{'Host': 'another.invalid'}, {'Origin': None}, {'Origin': 'null'},
                       {'Origin': 'https://beta.invalid'}, {'X-Naru-Admin': None},
                       {'Sec-Fetch-Site': 'same-site'}, {'X-Forwarded-Proto': 'https'}]:
            self.assertEqual(self.request(LOGIN, valid, headers=header)[0], 403)
        for key in ('Host', 'Origin', 'X-Naru-Admin', 'Content-Type', 'Content-Length', 'Transfer-Encoding'):
            self.assertIn(self.request(LOGIN, valid, extra=[(key, '1')])[0], (403, 413, 415))
        for body in [b'{"code":"x","code":"y"}', b'[]', b'\xff', dict(valid, extra=True)]:
            self.assertEqual(self.request(LOGIN, body)[0], 400)
        self.assertEqual(self.request(LOGIN, b'x' * 257)[0], 413)
        cookie = self.login()
        for header in [{'Origin': 'null'}, {'Host': 'localhost'}, {'Sec-Fetch-Site': 'cross-site'},
                       {'X-Naru-Admin': None}]:
            self.assertEqual(self.request(CSV, cookie=cookie, headers=header)[0], 403)
        self.assertEqual(self.request(cookie=cookie, extra=[('Cookie', cookie)])[0], 401)
        self.assertEqual(self.request(cookie=cookie + '; ' + cookie)[0], 401)
        self.assertEqual(self.request(LOGOUT, {}, cookie, {'Origin': None})[0], 403)
        self.assertEqual(self.request(cookie=cookie)[0], 200)

    def test_brute_force_limit_and_code_expiry(self):
        self.start()
        for _ in range(10):
            self.assertEqual(self.request(LOGIN, {'code': 'invalid'})[0], 401)
        self.assertEqual(self.request(LOGIN, {'code': self.code})[0], 429)
        self.server.attempts.clear()
        self.server.code_until = time.monotonic()
        self.assertEqual(self.request(LOGIN, {'code': self.code})[0], 401)

    def test_single_use_and_session_expiry(self):
        self.start()
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.request(LOGIN, {'code': self.code}), range(4)))
        self.assertEqual(sorted(status for status, _, _ in results), [200, 401, 401, 401])
        cookie, = [h['Set-Cookie'].split(';')[0] for status, _, h in results if status == 200]
        self.server.session_until = time.monotonic()
        for path in (SUMMARY, CSV):
            self.assertEqual(self.request(path, cookie=cookie)[0], 401)

    def test_demo_and_revocation(self):
        self.start()
        cookie = self.login()
        status, raw, _ = self.request(cookie=cookie)
        data = json.loads(raw)
        self.assertEqual((status, data['kind']), (200, '가상 예시'))
        self.assertEqual(sum(g['surveys'] for g in data['groups']), 11)
        self.assertEqual(sum(sum(g['hard'].values()) for g in data['groups']), 9)
        self.assertEqual(sum(g['done'] for g in data['groups']), 10)
        self.assertEqual(sum(g['runs'] for g in data['groups']), 16)
        status, _, headers = self.request(LOGOUT, {}, cookie)
        self.assertEqual(status, 200)
        self.assertIn('Max-Age=0', headers['Set-Cookie'])
        self.assertEqual(self.request(LOGIN, {'code': self.code})[0], 401)
        for path in (SUMMARY, CSV):
            self.assertEqual(self.request(path, cookie=cookie)[0], 401)

    def test_logout_during_snapshot(self):
        started, resume = Event(), Event()

        def delayed_read():
            started.set()
            resume.wait(3)
            return dashboard.demo()

        self.start(delayed_read)
        cookie = self.login()
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(self.request, CSV, cookie=cookie)
            try:
                self.assertTrue(started.wait(2))
                self.assertEqual(self.request(LOGOUT, {}, cookie)[0], 200)
            finally:
                resume.set()
            status, data, headers = pending.result()
            self.assertEqual(status, 401)
            self.assertNotIn('Content-Disposition', headers)
            self.assertNotIn('가상제과'.encode(), data)

    def test_live_read_only_counts_csv_and_privacy(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        store = dashboard.beta.Storage(root/'private', initialize=True)
        build = root/'approved'
        (build/'analyze').mkdir(parents=True)
        (build/'engine/studies').mkdir(parents=True)
        for page in ('index.html', 'analyze/index.html'):
            (build/page).write_text('fake')
        code, digest = '000001', 'f'*16
        catalog = root/'catalog.json'
        catalog.write_text(json.dumps({code: dict(digest=digest, questions=1)}))
        study = dict(code=code, inputDigest=digest, name='가상회사',
                     questions=[dict(id='price', question='＝2+2')])
        (build/f'engine/studies/{code}-{digest}.json').write_text(json.dumps(study))
        export = dashboard.beta.Export(build, catalog)
        args = SimpleNamespace(command='serve', state=store.root, build=build, catalog=catalog,
                               base_path='', approved_sha256=export.fingerprint)
        self.start(lambda: dashboard.read(args))
        cookie = self.login()

        def groups():
            status, data, _ = self.request(cookie=cookie)
            self.assertEqual(status, 200)
            return json.loads(data)['groups']

        self.assertEqual(groups(), [])
        message = dict(action='consent-v2', token='a'*64, code=code, digest=digest, id='price',
                       extra=dict(comment='숨겨야 하는 가상 의견', business='yes'))
        run = dict(action='progress-v1', token='b'*64, code=code, digest=digest, seq=1,
                   stage='report', states={'price': 'skip'})
        with store.connect(store.responses) as db:
            receive = dashboard.survey.receive
            progress = dashboard.progress.receive
            with patch('time.time', return_value=time.time()-30*86400):
                self.assertEqual(receive(db, export.entries, dict(message, token='c'*64))[0], 201)
                self.assertEqual(progress(db, export.entries, dict(run, token='d'*64), active=True)[0], 201)
            self.assertEqual(receive(db, export.entries, message)[0], 201)
            self.assertEqual(receive(db, export.entries, dict(message, token='e'*64, id=''))[0], 201)
            self.assertEqual(progress(db, export.entries, run, active=True)[0], 201)
            before = store.responses.read_bytes()
            group, = groups()
            self.assertEqual((group['surveys'], group['hard'], group['comments'], group['runs'],
                              group['done']), (2, {'price': 1}, 2, 1, 1))
            status, raw, headers = self.request(CSV, cookie=cookie)
            self.assertEqual(status, 200)
            self.assertIn('attachment', headers['Content-Disposition'])
            self.assertTrue(raw.startswith(b'\xef\xbb\xbf'))
            rows = list(csv.reader(io.StringIO(raw.decode('utf-8-sig'))))
            self.assertIn(['선택', 'price', "'＝2+2", '1', '1', '100.0'], [r[-6:] for r in rows])
            self.assertIn(['미응답', '', '', '1', '2', '50.0'], [r[-6:] for r in rows])
            keys = [k for k, in db.execute('SELECT key FROM responses UNION ALL SELECT key FROM progress')]
            for secret in [*keys, message['token'], run['token'], message['extra']['comment'], 'expires']:
                self.assertNotIn(secret, raw.decode() + json.dumps(group, ensure_ascii=False))
            self.assertEqual(before, store.responses.read_bytes())
            self.assertEqual(store.withdraw({'action': 'withdraw', 'token': message['token']}, False)[0], 200)
            self.assertEqual(progress(db, {}, dict(action='progress-withdraw', token=run['token']),
                                      active=False)[0], 200)
            group, = groups()
            self.assertEqual((group['surveys'], group['hard'], group['runs']), (1, {}, 0))
            self.assertNotIn(b'price', self.request(CSV, cookie=cookie)[1])
        store.responses.chmod(0o644)
        self.assertEqual(self.request(cookie=cookie)[0], 503)
        store.responses.chmod(0o600)
        args.approved_sha256 = 'wrong'
        self.assertEqual(self.request(CSV, cookie=cookie)[0], 503)

    def test_cli_rejects_redirected_output(self):
        self.addCleanup(os.umask, os.umask(0o077))
        with patch.object(sys, 'argv', ['admin.py', 'demo']), redirect_stdout(io.StringIO()) as out, \
                redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as exc:
            admin.main()
        self.assertEqual(exc.exception.code, 2)
        self.assertFalse(out.getvalue())


if __name__ == '__main__':
    unittest.main()

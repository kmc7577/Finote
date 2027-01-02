"""Temporary databases, a two-company mock export and loopback sockets only."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, redirect_stderr, redirect_stdout
import csv
from http.client import HTTPConnection
import io
import json
from pathlib import Path
import secrets
import sys
import tempfile
from threading import Thread
import time
import unittest
from unittest.mock import patch

import beta

URL = beta.survey.ENDPOINT
CODE = '000001'
DIGEST = 'f'*16
STUDY = f'/engine/studies/{CODE}-{DIGEST}.json'
ORIGIN = 'https://beta.invalid'


@contextmanager
def running(server):
    with server:
        thread = Thread(target=server.serve_forever,args=(0.02,),daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


class TestBeta(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.out = self.root/'out'
        (self.out/'analyze').mkdir(parents=True)
        (self.out/'index.html').write_text('home')
        (self.out/'analyze/index.html').write_text('company selector')
        (self.out/'engine/studies').mkdir(parents=True)
        self.catalog = self.root/'catalog.json'
        codes = [CODE,'000002']
        self.catalog.write_text(json.dumps({c:{'digest':DIGEST,'questions':1} for c in codes}))
        for code in codes:
            study = dict(name='연습회사',code=code,inputDigest=DIGEST,
                         questions=[dict(id='test',question='더 많이 팔릴까요?')])
            if code == CODE:
                study['peerProfile'] = {'methods':['PER'],'question':'비교해 볼까요?'}
            (self.out/f'engine/studies/{code}-{DIGEST}.json').write_text(json.dumps(study))
        self.storage = beta.Storage(self.root/'db',initialize=True)
        self.export = beta.Export(self.out,self.catalog,base_path='/q524')
        self.body = dict(action='consent-v1',code=CODE,digest=DIGEST,id='test',token=secrets.token_hex(32))
        self.remove = dict(action='withdraw',token=self.body['token'])

    def start(self,**options):
        server = beta.Server(self.storage,self.export,origin=ORIGIN,**options)
        self.enterContext(running(server))
        self.server = server

    def request(self,path=URL,body=None,cookie='',headers=None,extra=(),method=None):
        h = {'Host':'beta.invalid','X-Forwarded-Proto':'https'}
        if cookie:
            h['Cookie'] = cookie
        if body is not None:
            if not isinstance(body,bytes):
                body = json.dumps(body).encode()
            h.update({'Origin':ORIGIN,'X-Naru-Invite' if path=='/invite' else 'X-Naru-Survey':'1',
                      'Content-Type':'application/json','Content-Length':str(len(body))})
        h.update(headers or {})
        con = HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        try:
            con.putrequest(method or ('POST' if body is not None else 'GET'),path,skip_host=True)
            for k,v in [*h.items(),*extra]:
                if v is not None:
                    con.putheader(k,v)
            con.endheaders(body)
            response = con.getresponse()
            return response.status,response.read(),response.headers
        finally:
            con.close()

    def login(self):
        code = self.server.invite()
        status,data,h = self.request('/invite',{'code':code})
        self.assertEqual(status,200)
        self.assertEqual(json.loads(data),{'start':'/q524/analyze/'})
        for attr in ('Secure','HttpOnly','SameSite=Strict','Path=/','Max-Age=1800'):
            self.assertIn(attr,h['Set-Cookie'])
        self.assertNotIn('Domain=',h['Set-Cookie'])
        return h['Set-Cookie'].split(';')[0]

    def counts(self):
        with self.storage.connect(self.storage.responses) as db:
            return beta.survey.totals(db)

    def flow(self,**overrides):
        event=dict(action='progress-v1',code=CODE,digest=DIGEST,token=self.body['token'],
                   stage='questions',states={'test':'unknown'},seq=2)
        return dict(event,**overrides)

    def test_separate_permissions(self):
        self.start(collect=True)
        c=self.login()
        self.assertEqual(self.request(body=self.flow(),cookie=c)[0],403)
        self.assertEqual(self.request(body=self.body,cookie=c)[0],201)
        self.assertEqual(self.request(body=self.flow(action='progress-withdraw'),cookie=c)[0],400)
        self.assertEqual(sum(self.counts().values()),1)

    def test_progress_payload_and_concurrent_order(self):
        self.start(measure=True)
        self.assertEqual(self.request(body=self.flow())[0],403)
        c=self.login()
        send=lambda **kw:self.request(body=self.flow(**kw),cookie=c)[0]
        self.assertEqual(self.request(body=self.body,cookie=c)[0],403)
        for extra in [dict(memo='no'),dict(price=100),dict(seq=True),dict(seq=0),dict(stage='extra')]:
            self.assertEqual(send(**extra),400)
        for extra in [dict(states={'peer':'answer'}),dict(states={'test':5}),
                      dict(stage='report',states={}),dict(stage='intro'),
                      dict(states={'x':'skip'}),dict(digest='a'*16)]:
            self.assertEqual(send(**extra),422)
        with ThreadPoolExecutor(4) as pool:
            self.assertEqual(sorted(pool.map(lambda _:send(),range(4))),[200,200,200,201])
        self.assertEqual(send(stage='intro',seq=1,states={}),200)
        self.assertEqual(send(states={'test':'skip'}),409)
        self.assertEqual(send(seq=3,states={}),409)
        self.assertEqual(send(seq=4,stage='report',states={'test':'skip'}),200)
        self.assertEqual(send(seq=5,stage='intro',states={}),409)
        self.assertEqual(send(seq=6,code='000002'),409)
        with self.storage.connect(self.storage.responses) as db:
            self.assertEqual(db.execute('select seq,stage,states from progress').fetchall(),[(4,'report','{"test":"skip"}')])
        withdraw={'action':'progress-withdraw','token':self.body['token']}
        self.assertEqual(self.request(body=withdraw)[0],200)
        self.assertEqual(self.request(body=withdraw)[0],200)
        self.assertEqual(send(seq=7),409)
        with self.storage.connect(self.storage.responses) as db:
            self.assertEqual(db.execute('select code,digest,seq,stage,states,updated from progress').fetchall(),[(None,)*6])

    def test_progress_expiry_and_survey_isolation(self):
        self.start(measure=True,collect=True)
        c=self.login()
        self.assertEqual(self.request(body=self.flow(),cookie=c)[0],201)
        self.assertEqual(self.request(body=self.body,cookie=c)[0],201)
        with self.storage.connect(self.storage.responses) as db,db:
            self.assertFalse(db.execute('select * from progress join responses using(key)').fetchall())
            db.execute('update progress set expires=0')
        self.storage.purge()
        with self.storage.connect(self.storage.responses) as db:
            self.assertEqual(db.execute('select count(*) from progress').fetchone(),(0,))
        self.assertEqual(sum(self.counts().values()),1)

    def test_extra_after_invite_and_withdrawal(self):
        self.start(collect=True)
        c=self.login()
        body=dict(self.body,action='consent-v2',id='',extra=dict(value='unsure',comment='자료 근거가 궁금해요'))
        self.assertEqual(self.request(body=body,cookie=c)[0],201)
        self.assertEqual(self.request(body=body,cookie=c)[0],200)
        self.assertEqual(self.request(body=dict(body,extra=dict(value='no')),cookie=c)[0],409)
        self.assertFalse(self.counts())
        self.assertEqual(self.request(body=self.remove)[0],200)
        with self.storage.connect(self.storage.responses) as db:
            self.assertFalse(db.execute('select * from response_extra').fetchall())

    def test_gate_origin_static_and_cookie(self):
        self.start()
        home = '/q524/analyze/'
        for path in (home, '/q524'+STUDY, '/q524/',URL,'/api/report'):
            self.assertEqual(self.request(path)[0],403)
            self.assertEqual(self.request(path,method='HEAD')[0],403)
        for h in ({'X-Forwarded-Proto':None},{'X-Forwarded-Proto':'http'},{'Host':'other.invalid'}):
            self.assertEqual(self.request('/invite',headers=h)[0],403)
        for path in ('/invite?code=test','/withdraw?k=test'):
            self.assertEqual(self.request(path)[0],403)
        self.assertEqual(self.request('/invite')[0],200)
        self.assertEqual(self.request('/withdraw')[0],200)
        self.assertEqual(self.request(body=self.body)[0],403)
        cookie = self.login()
        code,data,h = self.request(home,cookie=cookie)
        self.assertEqual((code,data),(200,b'company selector'))
        self.assertIn("connect-src 'self'",h['Content-Security-Policy'])
        self.assertIn('no-store',h['Cache-Control'])
        self.assertEqual(h['Referrer-Policy'],'no-referrer')
        self.assertNotIn('Access-Control-Allow-Origin',h)
        self.assertEqual(self.request('/q524'+STUDY,cookie=cookie)[0],200)
        self.assertEqual(self.request(home,cookie=cookie+'; '+cookie)[0],403)
        self.assertEqual(self.request(home,cookie=cookie,extra=[('Cookie',cookie)])[0],403)
        for path in ('/q524/../catalog.json','/q524/%2e%2e/db/access.sqlite','/q524/engine/',
                     '/q524/.git/config','/q524/analyze/?key=x','/api/report',URL):
            self.assertEqual(self.request(path,cookie=cookie)[0],404)
        self.assertEqual(self.request(body=self.body,cookie=cookie)[0],403)  # collection off
        self.assertEqual(self.request(URL,self.remove,cookie)[0],403)
        self.assertFalse(self.counts())

    def test_single_use_concurrent_and_expired_grants(self):
        self.start(collect=True)
        invitation = self.server.invite()
        def exchange(_):
            return self.request('/invite',{'code':invitation})[0]
        with ThreadPoolExecutor(5) as workers:
            statuses = list(workers.map(exchange,range(5)))
        self.assertEqual(sorted(statuses),[200,403,403,403,403])
        cookie = self.login()
        self.assertNotIn(invitation.encode(),self.storage.access.read_bytes())
        self.assertNotIn(cookie.split('=')[1].encode(),self.storage.access.read_bytes())
        unused = self.server.invite()
        with patch('time.time',return_value=time.time()+beta.SESSION_SECONDS):
            self.assertEqual(self.request('/invite',{'code':unused})[0],403)
            self.assertEqual(self.request('/q524/',cookie=cookie)[0],403)
            self.assertEqual(self.request(body=self.body,cookie=cookie)[0],403)
            self.storage.purge()
            with self.storage.connect(self.storage.access) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM grants').fetchone(),(0,))

    def test_validation_and_no_logging(self):
        self.start(collect=True)
        cookie = self.login()
        with redirect_stderr(io.StringIO()) as logs:
            for header in ({'Origin':None},{'Origin':'https://unexpected.invalid'},{'X-Naru-Survey':'0'},
                           {'Sec-Fetch-Site':'cross-site'},{'Content-Type':'text/plain'},
                           {'Transfer-Encoding':'chunked'},{'Content-Encoding':'gzip'},
                           {'Content-Length':None}):
                self.assertIn(self.request(URL,self.body,cookie,header)[0],(403,413,415))
            for k in ('Content-Length','Origin','Host','X-Naru-Survey','Content-Type'):
                self.assertIn(self.request(URL,self.body,cookie,extra=[(k,'1')])[0],(403,413,415))
            self.assertEqual(self.request(URL+'?code=x',self.body,cookie)[0],404)
            self.assertEqual(self.request(URL,b'x'*513,cookie)[0],413)
            for body in (b'\xff',b'{"id":1,"id":2}',[],{},True):
                self.assertEqual(self.request(URL,body,cookie)[0],400)
            for field in ({'memo':'private'},{'value':1},{'id':''},{'action':'send'},
                          {'token':'bad'},{'id':'peer','code':'000002'},{'digest':'0'*16}):
                self.assertIn(self.request(URL,{**self.body,**field},cookie)[0],(400,422))
            self.assertEqual(logs.getvalue(),'')
        self.assertFalse(self.counts())

    def test_retry_aggregate_restart_and_retention(self):
        self.start(collect=True)
        cookie = self.login()
        def submit(_):
            return self.request(URL,self.body,cookie)[0]
        with ThreadPoolExecutor(5) as workers:
            self.assertEqual(sorted(workers.map(submit,range(5))),[200,200,200,200,201])
        self.assertEqual(self.request(URL,dict(self.body,id='none'),cookie)[0],409)
        for code,q in ((CODE,'none'),(CODE,'peer'),('000002','test')):
            msg = dict(self.body,id=q,code=code,token=secrets.token_hex(32))
            self.assertEqual(self.request(URL,msg,cookie)[0],201)
        self.storage = beta.Storage(self.storage.root)
        with self.storage.connect(self.storage.responses) as db:
            self.assertEqual([r[1] for r in db.execute('PRAGMA table_info(responses)')],
                             ['key','code','digest','question','expires'])
            csv_file = io.StringIO()
            beta.survey.report(db,self.export.entries,csv_file)
            rows = list(csv.reader(csv_file.getvalue().splitlines()))
            self.assertEqual(len(rows),5)
            self.assertEqual([r[-3:] for r in rows[1:]],3*[['1','3','33.33']]+[['1','1','100.0']])
            self.assertNotIn(self.body['token'],csv_file.getvalue())
            self.assertNotIn(self.body['token'].encode(),self.storage.responses.read_bytes())
            self.assertNotIn(cookie.split('=')[1].encode(),self.storage.responses.read_bytes())
            with patch('time.time',return_value=time.time()+29*86400):
                self.assertEqual(beta.survey.receive(db,self.export.entries,self.body)[0],200)
            with patch('time.time',return_value=time.time()+30*86400):
                self.assertFalse(self.counts())
                self.server.cleanup_at = 0
                self.server.service_actions()
                self.assertEqual(db.execute('SELECT count(*) FROM responses').fetchone(),(0,))

    def test_withdrawal_after_session_and_shutdown(self):
        self.start(collect=True)
        cookie = self.login()
        self.assertEqual(self.request(body=self.remove)[0],403)
        self.assertEqual(self.request(URL,self.body,cookie)[0],201)
        self.server.export = None
        with patch('time.time',return_value=time.time()+3600):
            self.assertEqual(self.request('/withdraw')[0],200)
            self.assertEqual(self.request('/invite')[0],403)
            self.assertEqual(self.request(URL,self.body,cookie)[0],403)
            self.assertEqual(self.request(body=self.remove)[:2],(200,b'{"status": "removed"}'))
            self.assertFalse(self.counts())
            self.assertEqual(self.request(body=self.remove)[0],200)
            self.assertEqual(self.request(body=dict(self.remove,memo='private'))[0],400)
            with self.storage.connect(self.storage.responses) as db:
                self.assertEqual(db.execute('SELECT code,digest,question FROM responses').fetchone(),(None,None,None))
                self.assertEqual(beta.survey.receive(db,self.export.entries,self.body)[0],409)
        with patch('time.time',return_value=time.time()+3600+86400):
            self.storage.purge()
            self.assertEqual(self.request(body=self.remove)[0],403)

    def test_withdraw_before_arrival_and_cleanup_failure(self):
        self.start(collect=True)
        cookie = self.login()
        self.assertEqual(self.request(URL,self.remove,cookie)[0],200)
        self.assertEqual(self.request(URL,self.body,cookie)[0],409)
        with patch.object(self.storage,'purge',side_effect=OSError),redirect_stderr(io.StringIO()) as logs:
            self.server.cleanup_at = 0
            self.server.service_actions()
            self.assertIn('intake closed',logs.getvalue())
        self.assertFalse(self.server.collect)
        self.assertEqual(self.request(body=self.remove)[0],200)
        self.assertEqual(self.request('/q524/',cookie=cookie)[0],403)

    def test_rate_and_recovery(self):
        self.start()
        with patch('time.monotonic',return_value=1000):
            for _ in range(24):
                self.assertTrue(self.server.allowed('invite'))
            self.assertEqual(self.request('/invite',{'code':'invalid'})[0],429)
            self.assertTrue(self.server.allowed('withdraw'))
        with patch('time.monotonic',return_value=1060):
            self.assertTrue(self.server.allowed('invite'))

    def test_delete_during_access_outage_with_cookie(self):
        self.start(collect=True, measure=True)
        cookie=self.login()
        survey=dict(self.body,action='consent-v2',extra=dict(comment='가상 의견'))
        for event in (survey,self.flow()):
            self.assertEqual(self.request(body=event,cookie=cookie)[0],201)
        self.storage.access.rename(self.root/'offline')
        for event in (survey,self.flow()):
            self.assertEqual(self.request(body=event,cookie=cookie)[0],503)
        for event in (self.remove,dict(self.remove,action='progress-withdraw')):
            self.assertEqual(self.request(body=event,cookie=cookie)[0],200)
            self.assertEqual(self.request(body=dict(event,token=secrets.token_hex(32)),cookie=cookie)[0],403)
        with self.storage.connect(self.storage.responses) as db:
            for table in ('responses','progress'):
                self.assertEqual(db.execute(f'SELECT code FROM {table}').fetchall(),[(None,)])
            self.assertFalse(db.execute('SELECT * FROM response_extra').fetchall())
        self.assertFalse(self.storage.access.exists())

    def test_missing_database_and_withdrawal_only_restart(self):
        self.start(collect=True)
        self.assertEqual(self.request(URL,self.body,self.login())[0],201)
        self.storage.access.rename(self.root/'offline')
        with redirect_stderr(io.StringIO()) as logs:
            isolated = beta.Storage(self.storage.root,withdrawal_only=True)
            self.assertIn('withdrawals still available',logs.getvalue())
        with self.assertRaises(ValueError):
            isolated.invite()
        self.server = self.enterContext(running(beta.Server(isolated,None,origin=ORIGIN)))
        self.assertEqual(self.request(body=self.remove)[0],200)
        self.assertFalse(self.counts())
        self.storage.responses.rename(self.root/'missing')
        self.assertEqual(self.request(body=self.remove)[0],503)
        self.assertFalse(self.storage.responses.exists())

    def test_export_snapshot_and_cli(self):
        args = ['beta.py','inspect','--catalog',str(self.catalog),'--build',str(self.out),'--base-path','/q524']
        with patch.object(sys,'argv',args), redirect_stdout(io.StringIO()) as out:
            beta.main()
            self.assertEqual(out.getvalue().strip(),self.export.fingerprint)
        (self.out/'index.html').write_text('changed')
        self.assertEqual(self.export.files['/q524/index.html'],b'home')
        args[1]='serve'
        args.extend(['--approved-sha256',self.export.fingerprint,'--origin',ORIGIN,'--state',str(self.storage.root)])
        with patch.object(sys,'argv',args),redirect_stderr(io.StringIO()),self.assertRaises(SystemExit):
            beta.main()
        with self.assertRaises(ValueError):
            beta.Server(self.storage,self.export,origin='http://beta.invalid')
        with self.assertRaises(ValueError):
            beta.local_server(self.out,self.out/'db',catalog=self.catalog)
        with self.assertRaises(ValueError):
            beta.Storage(self.storage.root,initialize=True)
        self.catalog.write_text(json.dumps({CODE:{'digest':DIGEST,'questions':2}}))
        with self.assertRaises(ValueError):
            beta.Export(self.out,self.catalog)
        (self.out/'engine/bad.json').symlink_to(self.catalog)
        with self.assertRaisesRegex(ValueError,'linked'):
            beta.Export(self.out,self.catalog)


if __name__ == '__main__':
    unittest.main()

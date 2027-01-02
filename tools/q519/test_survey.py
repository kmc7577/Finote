"""Isolated checks. Never connect to the preview storage."""
from concurrent.futures import ThreadPoolExecutor
import csv
import io
import json
import os
import json
from pathlib import Path
import secrets
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from threading import Thread
import survey as api


class Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.build = Path(os.environ.get('NARU_TEST_BUILD',api.ROOT/'landing/out'))
        cls.entries = api.catalog(cls.build)

    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.path = Path(self.folder.name)/'fixture.db'
        self.db = api.connect(self.path)
        self.group = next(k for k in self.entries if k[0]=='005930')
        self.body = dict(action='consent-v1',code=self.group[0],digest=self.group[1],id='005930-Q52-04',token=secrets.token_hex(32))
        self.remove = dict(action='withdraw',token=self.body['token'])

    def tearDown(self):
        self.db.close()
        self.folder.cleanup()

    def send(self,body):
        return api.receive(self.db,self.entries,body)[0]

    def test_catalog(self):
        self.assertEqual(len(self.entries),200)
        for (code,digest),(_,options) in self.entries.items():
            for q in options:
                body=dict(self.body,code=code,digest=digest,id=q,token=secrets.token_hex(32))
                self.assertEqual(self.send(body),201)
                self.assertEqual(self.send(body),200)
        self.assertEqual(len(api.totals(self.db)),sum(len(v[1]) for v in self.entries.values()))

    def test_previous_preview_versions(self):
        build = self.build
        entries = api.preview_catalog(build)
        retired = set(json.loads((api.ROOT/'landing/lib/unavailable.json').read_bytes()))
        for version in ('q519','q520','q527','q532','active'):
            prior = api.catalog(build,version)
            meta=json.loads((api.ROOT/'landing/lib'/f'{version}-catalog.json').read_bytes())
            self.assertEqual(len(meta),200)
            expected={(c,m['digest']) for c,m in meta.items() if c+'-'+m['digest'] not in retired}
            self.assertEqual(set(prior),expected)
            self.assertTrue(prior.keys() <= entries.keys())
        self.assertEqual(self.send(self.body),201)
        self.assertEqual(api.receive(self.db,entries,self.remove)[0],200)

    def test_retired_entries_cannot_submit_but_can_withdraw(self):
        entries=api.preview_catalog(self.build)
        for key in json.loads((api.ROOT/'landing/lib/unavailable.json').read_bytes()):
            code,digest=key.split('-')
            self.assertNotIn((code,digest),entries)
        retired=dict(self.body,code=code,digest=digest,id='none')
        self.assertEqual(api.receive(self.db,entries,retired)[0],422)
        # A receipt that predates retirement remains usable without a company file.
        self.assertEqual(api.receive(self.db,{(code,digest):('가상 회사',{'none':'없음'})},retired)[0],201)
        self.assertEqual(api.receive(self.db,entries,self.remove)[0],200)
        self.assertFalse(api.totals(self.db))

    def test_missing_live_file_is_an_error(self):
        with self.assertRaises(FileNotFoundError):
            api.catalog(Path(self.folder.name))

    def test_concurrent_and_restart(self):
        def call(_):
            db=api.connect(self.path)
            try: return api.receive(db,self.entries,self.body)[0]
            finally: db.close()
        with ThreadPoolExecutor(max_workers=5) as pool:
            statuses=list(pool.map(call,range(10)))
        self.assertEqual(statuses.count(201),1)
        self.assertEqual(statuses.count(200),9)
        self.assertEqual(self.send(dict(self.body,id='none')),409)
        self.db.close()
        self.db=api.connect(self.path)
        self.assertEqual(sum(api.totals(self.db).values()),1)
        self.assertNotIn(self.body['token'].encode(),self.path.read_bytes())

    def test_aggregate_and_remove(self):
        self.assertEqual(self.send(self.body),201)
        self.assertEqual(self.send(dict(self.body,id='none',token=secrets.token_hex(32))),201)
        file=io.StringIO()
        api.report(self.db,self.entries,file)
        rows=list(csv.reader(io.StringIO(file.getvalue())))
        self.assertEqual(len(rows),3)
        self.assertEqual(rows[1][-3:],['1','2','50.0'])
        self.assertNotIn(self.body['token'],file.getvalue())
        self.assertEqual(self.send(self.remove),200)
        self.assertEqual(self.send(self.remove),200)
        self.assertEqual(self.send(self.body),409)
        self.assertEqual(api.totals(self.db),{(*self.group,'none'):1})
        self.assertEqual(self.db.execute("SELECT count(*) FROM responses WHERE question IS NULL AND code IS NULL AND digest IS NULL").fetchone(),(1,))

    def test_late_delivery_and_expiration(self):
        self.assertEqual(self.send(self.remove),200)
        self.assertEqual(self.send(self.body),409)
        fresh=dict(self.body,token=secrets.token_hex(32))
        self.assertEqual(self.send(fresh),201)
        with patch('survey.time.time',return_value=time.time()+29*86400):
            self.assertEqual(self.send(fresh),200)
            api.expire(self.db)
            self.assertEqual(len(api.totals(self.db)),1)
        with patch('survey.time.time',return_value=time.time()+31*86400):
            self.assertFalse(api.totals(self.db))
            api.expire(self.db)
            self.assertEqual(self.db.execute('SELECT count(*) FROM responses').fetchone(),(0,))

    def test_reject(self):
        for extra in [dict(memo='private'),dict(value='123'),dict(answers=[]),dict(id=''),dict(digest='old'),dict(id='fake'),dict(token='bad'),dict(code='000660'),dict(action='save'),dict(id=None)]:
            self.assertIn(self.send(dict(self.body,**extra)),[400,422])
        self.assertFalse(api.totals(self.db))

    def test_http(self):
        with api.Server(('127.0.0.1',0),api.Handler) as server:
            server.database=self.path
            server.entries=self.entries
            server.origins={'https://preview.invalid'}
            server.static_roots=[]
            thread=Thread(target=server.serve_forever,daemon=True)
            thread.start()
            def call(headers=None,path=api.ENDPOINT,data=json.dumps(self.body).encode()):
                h={'Origin':'https://preview.invalid','Content-Type':'application/json','X-Naru-Survey':'1'}
                h.update(headers or {})
                req=Request(f'http://127.0.0.1:{server.server_port}'+path,headers=h,data=data)
                try:
                    with urlopen(req,timeout=3) as res:
                        self.assertEqual(res.headers['Cache-Control'],'no-store')
                        return res.status
                except HTTPError as e: return e.code
            try:
                self.assertEqual(call(data=None),404)
                self.assertEqual(call(path='/api/report'),404)
                self.assertEqual(call({'Origin':'https://unexpected.invalid'}),403)
                self.assertEqual(call({'Sec-Fetch-Site':'cross-site'}),403)
                self.assertEqual(call({'X-Naru-Survey':'0'}),403)
                self.assertEqual(call({'Content-Type':'text/plain'}),415)
                self.assertEqual(call(data=b'{}'*300),413)
                self.assertEqual(call(data=b'not json'),400)
                self.assertEqual(call(),201)
            finally:
                server.shutdown()
                thread.join()


if __name__=='__main__':
    unittest.main()

"""Only fictional companies and private temporary databases."""
from concurrent.futures import ThreadPoolExecutor
import csv
import io
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import tempfile

import dashboard as app
from dashboard import beta, survey, progress

CODE = '000001'
VERSION = 'a'*16
GROUP = CODE,VERSION
ENTRIES = {GROUP:('가상제과',{'price':'과자 가격이 오를까요?', 'none':'없음'})}
NOW = 1_800_000_000
V1 = dict(action='consent-v1',token='a'*64,code=CODE,digest=VERSION,id='price')
BODY = dict(V1,action='consent-v2',token='b'*64,
            extra=dict(business='yes',value='no',again='unsure',comment='가상 의견 한 줄'))
REMOVE = dict(action='withdraw',token=BODY['token'])


class TestSurvey(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch('time.time',return_value=NOW))
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.storage = beta.Storage(self.root/'private',initialize=True)
        self.db = self.enterContext(self.storage.connect(self.storage.responses))

    def submit(self, msg):
        return survey.receive(self.db,ENTRIES,msg)[0]

    def snapshot(self, now=NOW):
        return app.snapshot(self.db,ENTRIES,now)

    def test_legacy_and_mixed(self):
        self.assertEqual(self.submit(V1),201)
        self.assertIsNone(app.table(self.db,'response_extra'))
        self.assertFalse(self.snapshot()['progress'])
        self.assertEqual(self.snapshot()['groups'][0]['surveys'],1)
        self.assertEqual(self.submit(dict(BODY,id='none')),201)
        self.assertEqual(self.submit(dict(BODY,id='',token='c'*64,extra={'again':'no'})),201)
        self.assertEqual(self.submit(V1),200)
        report = io.StringIO()
        survey.report(self.db,ENTRIES,report)
        rows = list(csv.reader(io.StringIO(report.getvalue())))
        self.assertEqual([row[-3:] for row in rows[1:]],2*[['1','2','50.0']])
        self.assertEqual(len(rows[0]),8)
        g, = self.snapshot()['groups']
        self.assertEqual((g['surveys'],g['comments'],g['hard']),(3,1,{'price':1,'none':1}))
        self.assertEqual(g['choices']['again'],{'no':1,'unsure':1})
        self.assertEqual(g['choices']['business'],{'yes':1})

    def test_private_preview_aggregates(self):
        state=self.root/'personal'
        state.mkdir(mode=0o700)
        args=SimpleNamespace(command='preview',state=state,out=state/'review')
        path=state/'feedback.sqlite'
        path.touch(mode=0o600)
        db=survey.connect(path)
        self.addCleanup(db.close)
        self.assertEqual(survey.receive(db,ENTRIES,BODY)[0],201)
        before=path.read_bytes()
        with patch.object(survey,'catalog',return_value=ENTRIES):
            data=app.read(args)
            self.assertFalse(data['progress'])
            self.assertEqual(data['groups'][0]['surveys'],1)
            app.write(data,args.out)
            self.assertNotIn(BODY['extra']['comment'],(args.out/'dashboard.html').read_text())
            self.assertEqual(path.read_bytes(),before)
            args.out=self.root/'outside'
            with self.assertRaises(ValueError):
                app.read(args)

    def test_validate(self):
        for extra in [{},None,[],{'memo':'anything'},{'again':True},{'business':{}},{'value':'YES'},
                      *({'comment':t} for t in [123,'',' ','🧭'*161,'\udfff','\r','\0','\u202e',
                         '전화 000-0000-0000','연락 a@b','주소abc.example','ＷＷＷ．예','１２３４５６７８'])]:
            self.assertEqual(self.submit(dict(BODY,id='',extra=extra)),400)
        for change in [dict(id='other'),dict(code='fake'),dict(digest='old'),dict(memo='abc'),
                       dict(action='consent-v1'),dict(id=1),dict(token='no')]:
            self.assertIn(self.submit(dict(BODY,**change)),(400,422))
        self.assertFalse(self.snapshot()['groups'])
        self.assertEqual(self.submit(dict(BODY,id='',extra=dict(comment='🧭'*160))),201)
        self.assertEqual(self.submit(dict(BODY,token='d'*64,extra={})),201)
        with self.assertRaises(ValueError):
            json.loads('{"extra":{"value":"yes","value":"no"}}',object_pairs_hook=survey.unique)

    def test_concurrent_retry_and_withdrawal(self):
        def send(_):
            with self.storage.connect(self.storage.responses) as db:
                return survey.receive(db,ENTRIES,BODY)[0]
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sorted(pool.map(send,range(6))),[200]*5+[201])
        self.assertEqual(self.submit(dict(BODY,extra=dict(BODY['extra'],comment='새 내용'))),409)
        self.assertEqual(self.submit(dict(V1,token=BODY['token'])),409)
        self.assertEqual(self.storage.withdraw(REMOVE,False)[0],200)
        self.assertEqual(self.db.execute('SELECT count(*) FROM response_extra').fetchone(),(0,))
        self.assertEqual(self.submit(BODY),409)
        self.assertFalse(self.snapshot()['groups'])
        with patch('time.time',return_value=NOW+600):
            self.assertEqual(self.submit(REMOVE),200)
        self.assertEqual(self.db.execute('SELECT expires FROM responses').fetchone(),(NOW+survey.DAY,))
        for t in (BODY['token'],BODY['extra']['comment']):
            self.assertNotIn(t.encode(),self.storage.responses.read_bytes())

    def test_expire_and_rollback(self):
        self.assertEqual(self.submit(BODY),201)
        end = NOW+30*survey.DAY
        with patch('time.time',return_value=end-1):
            self.assertEqual(self.submit(BODY),200)
        self.assertTrue(self.snapshot(end-1)['groups'])
        self.assertFalse(self.snapshot(end)['groups'])
        with patch('time.time',return_value=end):
            survey.expire(self.db)
        self.assertEqual(self.db.execute('SELECT count(*) FROM response_extra').fetchone(),(0,))
        self.assertEqual(self.submit(BODY),201)
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO responses SELECT key,NULL,NULL,NULL,expires FROM responses")
        self.assertEqual(self.db.execute('SELECT count(*) FROM response_extra').fetchone(),(0,))

    def test_distinct_denominators_and_cutoff(self):
        self.assertEqual(self.submit(BODY),201)
        for i,(age,stage,states) in enumerate([(1800,'questions',{'price':'unknown'}),
                (1799,'questions',{}),(6000,'report',{'price':'skip'}),(30*survey.DAY,'intro',{})]):
            msg=dict(action='progress-v1',code=CODE,digest=VERSION,seq=1,stage=stage,states=states,token=f'{i:064x}')
            with patch('time.time',return_value=NOW-age):
                self.assertEqual(progress.receive(self.db,ENTRIES,msg,active=True)[0],201)
        data = self.snapshot()
        g, = data['groups']
        self.assertEqual((g['runs'],g['done'],g['surveys'],g['stops']),(3,1,1,{'questions':1}))
        self.assertEqual(g['states'],{'price':{'skip':1,'unknown':1}})
        self.assertIn(['모름','price',ENTRIES[GROUP][1]['price'],1,2,50.0],
                      [row[-6:] for row in app.csv_rows(data)])
        progress.receive(self.db,ENTRIES,dict(action='progress-withdraw',token='0'*64),active=False)
        self.assertEqual(self.snapshot()['groups'][0]['runs'],2)
        self.assertEqual(self.snapshot()['groups'][0]['surveys'],1)

    def test_private_export(self):
        self.assertEqual(self.submit(BODY),201)
        data = self.snapshot()
        g, = data['groups']
        g['name'] = '\t＝2+2'
        g['labels']['price'] = '</script><img src=x>'
        dest = self.root/'export'
        app.write(data,dest)
        for path in dest.iterdir():
            self.assertEqual(path.stat().st_mode & 0o777,0o600)
            for text in (BODY['token'],BODY['extra']['comment'],'expires'):
                self.assertNotIn(text,path.read_text())
        self.assertNotIn('</script><img',(dest/'dashboard.html').read_text())
        self.assertIn("' ＝2+2",(dest/'summary.csv').read_text())
        with self.assertRaises(ValueError):
            app.write(data,dest)
        with patch('sys.stdout',io.StringIO()), self.assertRaises(ValueError):
            app.show_comments(self.db,NOW)
        with patch('sys.stdin.isatty',return_value=True), patch('sys.stdout',io.StringIO()) as out:
            out.isatty = lambda:True
            app.show_comments(self.db,NOW)
            self.assertEqual(json.loads(out.getvalue()),BODY['extra']['comment'])
            out.seek(0)
            out.truncate()
            self.submit(REMOVE)
            app.show_comments(self.db,NOW)
            self.assertFalse(out.getvalue())

    def test_read_only_path_and_old_version(self):
        build = self.root/'static'
        (build/'engine/studies').mkdir(parents=True)
        (build/'analyze').mkdir()
        for page in ('index.html','analyze/index.html'):
            (build/page).write_text('test')
        cat = self.root/'catalog.json'
        digest = 'b'*16
        cat.write_text(json.dumps({CODE:dict(digest=digest,questions=1)}))
        (build/f'engine/studies/{CODE}-{digest}.json').write_text(json.dumps(dict(
            code=CODE,name='가상',inputDigest=digest,questions=[dict(id='price',question='다른 질문')])))
        args = SimpleNamespace(command='export',build=build,catalog=cat,base_path='',state=self.storage.root,
                            approved_sha256=beta.Export(build,cat).fingerprint,out=self.storage.root/'summary')
        self.assertEqual(self.submit(BODY),201)
        with self.db:
            self.db.execute("INSERT INTO responses VALUES ('unused',NULL,NULL,NULL,?)",(NOW-1,))
        before = self.storage.responses.read_bytes()
        group, = app.read(args)['groups']
        self.assertEqual(group['labels']['price'],'이전 문항')
        self.assertEqual(before,self.storage.responses.read_bytes())
        args.out = build/'bad'
        with self.assertRaises(ValueError):
            app.read(args)
        args.out = self.storage.root/'bad'
        args.out.symlink_to(build)
        with self.assertRaises(ValueError):
            app.write(app.read(args),args.out)
        args.approved_sha256 = 'wrong'
        with self.assertRaises(ValueError):
            app.read(args)


if __name__=='__main__':
    unittest.main()

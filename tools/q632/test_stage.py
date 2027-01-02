"""Local fixtures only. Deliberately use a non-December fiscal year and a loss."""
import copy
import sqlite3
from pathlib import Path
import tempfile
import unittest

import stage


class Staging(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""
        CREATE TABLE filings(code,receipt,period_ym,report_type,filed_date,eligible_calendar_date,revision);
        CREATE TABLE facts(receipt,field,amount,currency,scope,basis,role,period_start,period_end);
        INSERT INTO filings VALUES
         ('x','A','2025-03','사업보고서','2025-05-02','2025-05-03','initial'),
         ('x','B','2024-06','분기보고서','2024-08-02','2024-08-03','initial'),
         ('x','C','2025-06','분기보고서','2025-08-02','2025-08-03','initial'),
         ('x','D','2025-06','분기보고서','2025-08-04','2025-08-05','첨부정정');
        """)
        for r,role,start,end,sums in [
            ('A','current','2024-04-01','2025-03-31',(100,10,0)),
            ('B','current','2024-04-01','2024-06-30',(25,9,3)),
            ('C','current','2025-04-01','2025-06-30',(20,-4,3)),
            ('C','comparative','2024-04-01','2024-06-30',(25,9,3))]:
            for f,v in zip(stage.REQUIRED,sums):
                self.db.execute('INSERT INTO facts VALUES(?,?,?,?,?,?,?,?,?)',
                    (r,f,v,'KRW','CFS','fiscal_year' if r=='A' else 'year_to_date',role,start,end))
        self.history=stage.filings(self.db,'2025-08-04')['x']

    def test_time_scope_loss_zero(self):
        early=stage.filings(self.db,'2025-08-02')['x']
        self.assertEqual(stage.candidate(self.db,early,'CFS')['end'],'2025-03-31')
        actual=stage.candidate(self.db,self.history,'CFS')
        self.assertEqual(actual['won'],dict(sales=95,operating_income=-3,net_income=0))
        self.assertEqual(actual['restated'],[])
        with self.assertRaisesRegex(ValueError,'OFS'):
            stage.candidate(self.db,self.history,'OFS')

    def test_never_drop_attachment_correction(self):
        after=stage.filings(self.db,'2025-08-05')['x']
        with self.assertRaisesRegex(ValueError,'첨부정정'):
            stage.candidate(self.db,after,'CFS')

    def test_restated(self):
        self.db.execute("UPDATE facts SET amount=29 WHERE role='comparative' AND field='sales'")
        company=dict(code='x',name='fixture',inputDigest='test',engineScope='CFS',
                     engineEnd='2025-03-31',engineOpWon=10,engineSalesWon=100)
        result=stage.inspect(self.db,company,self.history)
        self.assertEqual(result['status'],'전기 비교액 변경')
        self.assertEqual(result['financial']['restated'],['sales'])
        self.assertEqual(result['financial']['won']['sales'],91)

    def test_required_currency_period_precision(self):
        for col,invalid in [('amount',12.9),('currency','USD'),('period_end','2025-06-29')]:
            with self.subTest(col):
                self.db.execute("SAVEPOINT check_row")
                self.db.execute(f"UPDATE facts SET {col}=? WHERE receipt='C'",(invalid,))
                with self.assertRaises(ValueError):stage.candidate(self.db,self.history,'CFS')
                self.db.execute("ROLLBACK TO check_row")

    def test_different_values(self):
        self.db.execute("INSERT INTO facts SELECT receipt,field,amount+1,currency,scope,basis,role,period_start,period_end FROM facts WHERE receipt='C'")
        with self.assertRaisesRegex(ValueError,'금액 불일치'):
            stage.candidate(self.db,self.history,'CFS')

    def test_peer_changes(self):
        a=dict(basisMonth='202611',peers=['y'],methods={'per':dict(value=10,warning='check')})
        b=dict(basisMonth='202611',members={'x':['y']},groups={'x':copy.deepcopy(a['methods'])})
        self.assertEqual(stage.peer_status('x',a,b),'일치')
        b['groups']['x']['per'].pop('warning')
        self.assertEqual(stage.peer_status('x',a,b),'설명 보존')
        b['groups']['x']['per']['value']=11
        self.assertEqual(stage.peer_status('x',a,b),'비교 기간·배수 검토')
        b['members']['x']=['z']
        self.assertEqual(stage.peer_status('x',a,b),'비교기업 변경 검토')
        b['basisMonth']='202610'
        self.assertEqual(stage.peer_status('x',a,b),'과거 버전')

    def test_read_only_and_repeat(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            result={'version':'abc','mode':'review-only'}
            dest=stage.persist(folder,result)
            self.assertEqual(stage.persist(folder,result),dest)
            with self.assertRaises(ValueError):
                stage.persist(folder,{**result,'status':'other'})
            path=folder/'db.sqlite'
            with sqlite3.connect(path) as db:
                db.execute('CREATE TABLE fixture(x)')
            db.close()
            with stage.snapshot(path) as ro:
                with self.assertRaises(sqlite3.OperationalError):
                    ro.execute("INSERT INTO fixture VALUES(1)")
            with self.assertRaises(ValueError):
                stage.persist(stage.ROOT,result)


if __name__=='__main__':
    unittest.main()

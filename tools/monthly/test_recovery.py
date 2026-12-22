import gzip
import json
import unittest
from recovery import Receipts,compare,weighted,verify,equity_after_hybrid


class Tests(unittest.TestCase):
    def setUp(self):
        self.audit=Receipts(':memory:')
        self.addCleanup(self.audit.db.close)
        self.rc='20250310100001'
        self.rec=dict(code='000001',method='pbr',price=100,receipt=self.rc,day='20250331',
                      shares=90,issued=100,treasury=10,source='verified table',reason='book',
                      parent=900,value=10)
        self.raw=dict(receipt=self.rc,x=[None,None],period='2024-12')
        self.quote=(100,100,10000,1)
        self.filing=('000001','20250310','2024-12')

    def store(self, rc, amount):
        raw=dict(status='000',list=[dict(rcept_no=rc,stock_code='000001',amount=amount)])
        self.audit.store('000001','2024-12','CFS',gzip.compress(json.dumps(raw).encode()),'sample')

    def query(self,rc,t):
        return self.audit.exact('000001','2024-12','CFS',rc,rc[:8],t)

    def test_restatement(self):
        r='20250512000001'
        self.store(self.rc,10)
        self.store(r,12)
        self.assertIsNone(self.query(r,'20250331'))
        self.assertIsNone(self.query(r,'20250512'))
        self.assertEqual(self.query(r,'20250513')['list'][0]['amount'],12)
        self.assertEqual(self.query(self.rc,'20250331')['list'][0]['amount'],10)

    def test_conflict(self):
        self.store(self.rc,10)
        self.store(self.rc,10)
        self.assertTrue(self.query(self.rc,'20250331'))
        self.store(self.rc,11)
        self.assertIsNone(self.query(self.rc,'20250331'))

    def test_empty_receipt(self):
        with self.assertRaises(ValueError):
            self.audit.store('000001','2024-12','S',gzip.compress(b'{"status":"013"}'),'empty')

    def test_capital(self):
        self.assertEqual(equity_after_hybrid(1200,[200,500,300],200),1000)
        with self.assertRaises(ValueError):
            equity_after_hybrid(1000,[200,500,300],200)

    def test_stock(self):
        self.assertEqual(verify(self.rec,self.raw,self.quote,self.filing),10)
        liability=dict(self.rec,preferred=7,preferredLiability=500)
        self.assertEqual(verify(liability,self.raw,self.quote,self.filing),10)
        for change in [dict(value=11),dict(shares=95),dict(preferred=7),dict(day='20250310'),
                       dict(shareReceipt='20250412000012'),dict(price=-1)]:
            with self.assertRaises(ValueError):
                verify(dict(self.rec,**change),self.raw,self.quote,self.filing)

    def test_invalid_market_and_existing(self):
        for q in [(100,100,10000,0),(100,100,10001,1)]:
            with self.assertRaises(ValueError):
                verify(self.rec,self.raw,q,self.filing)
        with self.assertRaises(ValueError):
            verify(self.rec,dict(self.raw,x=[None,10]),self.quote,self.filing)

    def test_eps(self):
        r=dict(self.rec,method='per',annualEps=8,currentEps=4,priorEps=2,eps=10)
        self.assertEqual(verify(r,self.raw,self.quote,self.filing),10)
        for eps in [-2,0,12]:
            with self.assertRaises(ValueError):
                verify(dict(r,eps=eps),self.raw,self.quote,self.filing)

    def test_intersection(self):
        a,b='20250131','20250228'
        self.assertIsNone(compare([{a:20},{b:15},{b:9}],[a,b]))
        row=compare([{a:20,b:100},{a:15},{a:9,b:1}],[a,b])
        self.assertEqual(row['dates'],[a])
        for choice,v in [(None,15.2),(0,15.8),(1,14.6),(None,15.2)]:
            self.assertAlmostEqual(weighted(row,choice),v)

    def test_missing_or_invalid(self):
        for v in [-1,0,float('nan')]:
            with self.assertRaises(ValueError):
                compare([{'20260130':x} for x in [v,3,9]],['20260130'])
        with self.assertRaises(ValueError):
            compare([{}, {}, {}],['20250103','20250131'])

    def test_three_peers(self):
        x=compare([{'20260130':v} for v in [10,20,12,8]],['20260130'])
        self.assertAlmostEqual(weighted(x,0),13)

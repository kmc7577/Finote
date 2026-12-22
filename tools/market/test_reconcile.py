import unittest
from reconcile import capital_event, share_table, book_ratio, debt_with_leases, trailing_amortization

class Checks(unittest.TestCase):
    def test_shares(self):
        rows=[dict(se=k,rcept_no='20250505123456',istc_totqy=n,tesstk_co=t,distb_stock_co=v) for k,n,t,v in
              [('의결권 있는\n주식수',100,5,95),('의결권 없는 주식수',0,'-',0),('합계',100,5,95)]]
        z=share_table(rows)
        self.assertEqual(book_ratio('20250506','20250504',z,100,10,950,1000),1)
        self.assertIsNone(book_ratio('20250505','20250504',z,100,10,950,1000))
        self.assertIsNone(book_ratio('20250506','20250504',z,101,10,950,1010))
        self.assertIsNone(book_ratio('20250506','20250504',dict(z,preferred_outstanding=1),100,10,950,1000))
        rows[2]['distb_stock_co']=94
        self.assertIsNone(share_table(rows))
    def test_actions(self):
        self.assertEqual(capital_event(20,40,'split',2),(2,0))
        self.assertEqual(capital_event(20,10,'consolidation',.5),(.5,0))
        self.assertEqual(capital_event(20,30,'bonus',1.5),(1.5,0))
        self.assertEqual(capital_event(20,30,'paid',cash=25,new_treasury=0),(1,25))
        self.assertIsNone(capital_event(20,30,'paid'))
        self.assertIsNone(capital_event(20,30,'merger'))
    def test_ev(self):
        self.assertEqual(debt_with_leases([('단기',20)],2,40),22)
        self.assertEqual(debt_with_leases([('총액',20)],2,40,included=True),20)
        self.assertIsNone(debt_with_leases([('단기',2)]*2,1,30))
        self.assertEqual(trailing_amortization({'a':10},{'a':4},{'a':2}),12)
        self.assertIsNone(trailing_amortization({'a':10},{'b':2},{'a':1}))

import unittest
from verify import protection_products, check_schedule, check_observations, cash_periods, bank_cost, checked_rates, close, delta, reconcile_products


class Tests(unittest.TestCase):
    def test_margin_and_linked_cost(self):
        rule = {'ok': True, 'rule': 'margin'}
        self.assertEqual(delta(rule, 100, 10, 10), 1)
        self.assertEqual(delta(rule, 100, -10, 10), -1)
        rule = dict(ok=True, rule='linked', variableBaseWon=100, variableWon=70)
        self.assertEqual(delta(rule, 100, 10, 10), 3)
        with self.assertRaises(ValueError):
            delta({**rule, 'variableBaseWon': 0}, 100, 10, 10)

    def test_price_volume_interaction(self):
        # Synthetic unit-cost case from the protocol, independent of live calibrations.
        def effect(count, price):
            sales = count*price - 1_000_000
            return sales, sales-(count-100)*6000
        self.assertEqual(effect(105, 10000), (50000, 20000))
        self.assertEqual(effect(100, 10500), (50000, 50000))
        self.assertEqual(effect(105, 10500), (102500, 72500))

    def test_target_period_working_capital(self):
        # First-year actual, target-year forecast, recurring terminal earnings.
        self.assertEqual(cash_periods(100,120,.25,10,'Q4.9'), (75,80,90))
        self.assertEqual(cash_periods(100,120,.25,10,None), (65,90,90))
        self.assertEqual(cash_periods(100,-20,.25,-10,'Q4.9'), (75,-10,-20))

    def test_bank(self):
        self.assertEqual(bank_cost('자체 대출'), (2025637000000,1581073098459))
        self.assertEqual(bank_cost('결제 수수료'), (172964000000,133883044623))
        self.assertEqual(bank_cost('타사 대출 연결'), (43690000000,41524333586))

    def test_missing_is_distinct_from_zero(self):
        self.assertFalse(close(None, 0, 1))
        self.assertTrue(close(None, None, 1))
        self.assertFalse(close(1, 2, 1))

    def test_product_units(self):
        row = dict(code='271560', scale=1, questions=[dict(group='과자',base_won=3327818352000)])
        reconcile_products(row)
        row['questions'][0]['base_won'] /= 1000
        with self.assertRaises(ValueError):
            reconcile_products(row)

    def test_consolidated_product_does_not_include_merchandise(self):
        data = dict(receipt='20260323000631',engineScope='CFS',scale=1,
                    cost=dict(ok=True,rule='margin'),parentWon=2002088660,
                    questions=[{'base_won':18324635000}])
        self.assertEqual(protection_products(data), (19276312943,2138726082,2469480300,467391640))
        with self.assertRaises(ValueError):
            protection_products({**data,'questions':[{'base_won':17440000000}]})

    def test_schedule_is_not_an_observation(self):
        c = dict(n=0,down=0,up=0,years=[],rates=[-.25,-1/12,0,1/12,.25,0,0])
        check_schedule(dict(id='annual',calibration=c))
        with self.assertRaises(ValueError):
            check_schedule(dict(id='094820-Y29-5',calibration=c))

    def test_overlapping_windows_and_sign_pooling(self):
        # The two intervening end dates overlap a selected two-year change.
        history = [[24012,.1],[24024,.9],[24048,.2],[24060,.8],[24084,.3]]
        picked = [history[0],history[2],history[4]]
        fact = dict(horizon=24, source='synthetic', observations=history, nonoverlap=picked)
        c = dict(horizon=24, source='synthetic', n=3, years=[2000,2003,2006],
                 parts=1, pooled=[-1], down=0, up=3,
                 rates=[(1.2*1.3)**(-.5)-1,(1.1*1.2)**(-.5)-1,0,.15,.25,0,0])
        check_observations(c,fact)
        with self.assertRaises(ValueError):
            check_observations({**c,'pooled':[]},fact)
        with self.assertRaises(ValueError):
            check_observations(c,{**fact,'nonoverlap':history})

    def test_bad_calibration_rejected(self):
        c = dict(why='a', source='b', method='c', version='d', horizon=15,
                 rates=[-.17,-.08,0,.06,.16,0,0])
        checked_rates({'calibration': c},15)
        for invalid in [dict(source=''), dict(horizon=24), dict(rates=[-.1,-.1,0,.06,.16,0,0]),
                        dict(rates=[-.17,-.08,0,.06,.16,.1,0])]:
            with self.assertRaises(ValueError):
                checked_rates({'calibration': {**c,**invalid}},15)


if __name__ == '__main__':
    unittest.main()

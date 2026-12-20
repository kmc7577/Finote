import runpy
import unittest
from pathlib import Path

mod=runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/business-evidence.py'))

def row(name):
    return ['123456','20260310002810',name,'예시','제품',1,2,'품목','','']

class Evidence(unittest.TestCase):
    def test_sale_model_requires_a_consistent_business(self):
        match=mod['sale_model']
        intro='당사는철강제품을생산해판매합니다.'
        self.assertEqual(match('24',intro,[row('열연 강판')]),('supply','금속 소재'))
        self.assertIsNone(match('24',intro,[row('경영자문')]))
        self.assertIsNone(match('24',intro+'수주잔고',[row('열연')]))
        self.assertIsNone(match('261',intro,[row('열연')]))
        self.assertEqual(match('58','당사는사용자당월요금으로서비스를제공합니다.',[]),('seat','업무용 프로그램'))
        self.assertIsNone(match('58','당사는기업용프로그램을판매합니다.',[]))

    def test_fuel_cell(self):
        self.assertEqual(mod['classify'](row('건물용 연료전지'),'28')[1][1],'연료전지')
        self.assertNotEqual(mod['classify'](row('EV용 배터리'),'28')[1][1],'연료전지')

    def test_overview(self):
        classify=mod['overview']
        self.assertEqual(classify('당사는화장품ODM전문기업입니다','20423'),('supply','화장품'))
        self.assertEqual(classify('당사는화장품원료를제조','20423'),('supply','화장품 원료'))
        self.assertEqual(classify('당사는화장품을판매','20423'),('repeat','화장품'))
        self.assertIsNone(classify('당사의사업은크게화장품제조및판매,골판지생산','17'))
        self.assertIsNone(classify('산업의특성화장품생산','20423'))
        self.assertIsNone(classify('당사는화장품ODM전문기업입니다','511'))

    def test_ship_parts(self):
        self.assertEqual(mod['classify'](row('정밀계측 시스템'),'31114')[1][0],'supply')
        self.assertIsNone(mod['classify'](row('선박 수리조선소'),'31114')[1])
        self.assertEqual(mod['classify'](row('선박'),'3111')[1][0],'orders')

    def test_only_late_match(self):
        rows=[row('모니터'),row('반도체')]
        matches={mod['classify'](rows[1],'26')[1]:[1,2]}
        self.assertFalse(mod['representative'](rows,matches,'26',[]))
        self.assertTrue(mod['representative'](rows[1:],matches,'26',[]))
        self.assertFalse(mod['representative'](rows[1:],matches,'26',[['2025','주석','표 1','연결 부문표','기타','100','천원',100]]))

    def test_camera_is_not_a_chip(self):
        items=[row('네트워크 카메라'),row('반도체')]
        matches={mod['classify'](r,'26')[1]:[1,2] for r in items}
        self.assertEqual(len(matches),2)
        self.assertFalse(mod['representative'](items,matches,'26',[]))

    def test_no_internal_or_unbalanced_sum(self):
        rows=[['2025','주석','표 1','연결 외부매출',n,v,'억원',100] for n,v in [('라면',60),('스낵',40)]]
        self.assertEqual(len(mod['breakdown'](rows)[2]),2)
        rows[0][5]=61
        self.assertIsNone(mod['breakdown'](rows))
        rows[0][5]=60
        rows[1][3]='연결 조정 전'
        self.assertIsNone(mod['breakdown'](rows))

if __name__=='__main__':
    unittest.main()

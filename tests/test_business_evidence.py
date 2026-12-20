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

    def test_share_table_checks_date_units_and_treasury(self):
        calc=mod['share_count']
        table=('<TABLE-GROUP ACLASS="TOT_STK"><TU AUNIT="BASE_DT" AUNITVALUE="20251231"></TU>'
               '<TU AUNIT="STOCKPERCENT" AUNITVALUE="1"></TU>'
               '<TE ACODE="SUM_ISU_STK3">1,200</TE><TE ACODE="SUM_TRS_STK">50</TE>'
               '<TE ACODE="SUM_FLT_STK">1,150</TE></TABLE-GROUP>')
        self.assertEqual(calc(table),['2025-12-31',1200,50,1150])
        self.assertEqual(calc(table.replace('>50<','>-<').replace('1,150','1,200'))[-1],1200)
        for wrong in (table*2,table.replace('>50<','>-<'),table.replace('>50<','>51<'),
                      table.replace('>50<','><'),table.replace('20251231',''),table.replace('"1"','"1000"')):
            self.assertIsNone(calc(wrong))

    def test_repeated_word_must_fit_seller_and_industry(self):
        match=mod['cross_section']
        data={'개요':'당사는 전자결제 서비스를 제공합니다.','제품':'주요 제품은 전자결제 서비스','매출':'가맹점 서비스'}
        self.assertEqual(match('582',data)[:3],['payment','전자결제 대행','전자결제'])
        self.assertIsNone(match('105',data))
        self.assertIsNone(match('582',dict(data,매출='')))
        self.assertIsNone(match('582',dict(data,개요='지주회사 '+data['개요'])))
        self.assertIsNone(match('462',{'개요':'당사 식음료 판매','제품':'주요 제품 식음료'}))

    def test_delivery_and_processing_require_two_sources(self):
        d={'개요':'당사에서 조명을 생산합니다','제품':'주요 제품은 램프','매출':'거래처에 납품'}
        self.assertEqual(mod['delivery']('284',d)[1],'조명 제품')
        for field in d:self.assertIsNone(mod['delivery']('284',{**d,field:''}))
        a={'개요':'반도체 후공정 전문기업','제품':'패키징','매출':'임가공 용역'}
        self.assertEqual(mod['specialist']('261',a)[0],'processing')
        self.assertIsNone(mod['specialist']('261',dict(a,제품='패키징 검사장비')))
        self.assertIsNone(mod['specialist']('261',dict(a,매출='')))

    def test_product_weights_need_reconciliation_and_separate_period(self):
        extract=mod['disclosed_products']
        def amounts(label,local,export):
            seq=lambda n:(f'{n:,}'+'1,0011,002')
            return label+'내수'+seq(local)+'수출'+seq(export)+'합계'+seq(local+export)
        text='별도기준(단위:백만원)2025년'+amounts('제품승용',5000,6000)+amounts('RV',3000,4000)+amounts('합계',15000,12000)
        self.assertEqual(extract('30121',{'매출':text}),['car',11000,7000,27000])
        for bad in (text.replace('별도','연결'),text.replace('11,000','12,000'),text.replace('2025','2024')):
            self.assertIsNone(extract('30121',{'매출':bad}))
        text='(단위:백만원,%)활명수류제품10,00010.00%판콜류제품15,00015.00%합계-100,000100.00일반의약품'
        self.assertEqual(extract('212',{'제품':text}),['otc',100000,['판콜',15000],['활명수',10000]])
        self.assertIsNone(extract('212',{'제품':text.replace('15.00%','19.00%')}))

    def test_test_socket_is_not_a_part_in_every_consumer_device(self):
        check=mod['factory_input']
        self.assertEqual(check('26',{'제품':'제품 반도체 검사 소켓'})[0],'반도체 검사 부품')
        self.assertIsNone(check('26',{'제품':'리드프레임 기타 테스트소켓'}))
        self.assertIsNone(check('21',{'제품':'검사 소켓'}))

if __name__=='__main__':
    unittest.main()

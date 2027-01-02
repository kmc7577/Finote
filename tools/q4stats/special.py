"""Contract timing scenarios and public annual allowance/credit series."""
# European Commission Common Auction Platform Q2 2025 report §1.1.1,
# general allowances only, yearly total and EUR volume-weighted price.
CAP='https://climate.ec.europa.eu/document/download/761233e2-0bce-4e7e-850b-3f38d84b87db_en?filename=cap_report_202506_en.pdf'
EUA_VOLUME=[530488000,335052000,413874000,474261000,648415500,642477000,460978500,560046500,482490000,398159000,426978000,508810000]
EUA_PRICE=[4.43,5.90,7.62,5.26,5.78,15.44,24.64,24.50,53.02,79.61,83.16,64.70]
# Ecosystem Marketplace, State of the Voluntary Carbon Market 2025,
# Figures 2 and 3, rounded annual value (million USD) and volume (MtCO2e).
EM='https://www.wald-klimaschutz.ch/wp-content/uploads/2025/06/Ecosystem-Marketplace-State-of-the-Voluntary-Carbon-Market-2025.pdf'
USD=[48,111,359,790,485,444,602,530,339,298,278,199,136,285,320,534,2100,1900,755,535]
TONS=[13,32,70,135,107,131,100,103,68,77,84,65,47,99,105,208,516,254,112,84]
CARBON={
    'EUAvolume':(2013,EUA_VOLUME,'유럽 공동경매 배출권 수량','EU 집행위 2025년 2분기 공동경매 보고서 1.1.1',CAP),
    'EUAprice':(2013,EUA_PRICE,'유럽 공동경매 낙찰가','EU 집행위 2025년 2분기 공동경매 보고서 1.1.1',CAP),
    'offsetVolume':(2005,TONS,'세계 자발적 탄소시장 거래량','Ecosystem Marketplace 2025 그림 3',EM),
    'offsetPrice':(2005,[v/q for v,q in zip(USD,TONS)],'세계 자발적 탄소시장 톤당 거래액','Ecosystem Marketplace 2025 그림 2·3',EM)
}

def contract(q,h,version):
    jan=q['id']=='094820-Y29-5'
    basis=21 if jan else 12
    small,large=(7,14) if jan else (1,3)
    reason=('1월 21일 납기까지의 작업을 고르게 나눠 1주와 2주 분량으로 봤어요.' if jan else
            '해마다 작업량이 고르다고 보고, 한 달과 한 분기 분량을 다른 해와 옮겼어요.')
    warning=('작년 말까지 한 일과 1월에 할 일을 맞바꾼 가정이에요.' if jan else
             '계약 총액은 그대로예요. 실제 공정별 금액과 다를 수 있어요.')
    return dict(rates=[v/basis for v in [-large,-small,0,small,large,0,0]],grade='가정',
                method='계약 일정에 따른 시점 이동',why=reason,limit=warning,n=0,source=q['source'],horizon=h,
                down=0,up=0,parts=1,version=version,pooled=[],years=[],series='schedule')

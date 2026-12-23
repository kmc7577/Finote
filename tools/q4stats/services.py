"""Public KOR series from the World Bank and OECD, BTS and BEA via FRED."""
from collect import download
import hashlib
import json
from pathlib import Path
import sys

WB={
    'IS.AIR.PSGR': '한국 항공사 여객 수',
    'IS.AIR.GOOD.MT.K1': '한국 항공사 화물 운송량(톤·km)',
    'IT.CEL.SETS':'한국 휴대전화 가입 건수',
    'IT.NET.BBND':'한국 고정 광대역 회선 수',
    'IS.SHP.GOOD.TU':'한국 항만 컨테이너 처리량',
    'ST.INT.ARVL':'한국 방문 외국인 수',
}
FRED={
    'KORSLRTTO01IXOBM':'국내 소매 판매량',
    'KORPROINDMISMEI':'국내 산업 생산량',
    'TSIFRGHT':'미국 화물 수송량',
    'TRUCKD11':'미국 트럭 운송량',
    'KORCPALTT01IXNBM':'국내 소비자물가',
    'PCESVC96':'미국 물가를 뺀 서비스 소비액',
    'BUSLOANS':'미국 은행 기업 대출 잔액',
    'TOTALSL':'미국 소비자 신용 잔액',
}
for digit,label in enumerate(('식품','술·담배','의류·신발','주거·광열','가구·가사용품','의료','교통','통신','여가·문화','교육','음식·숙박','기타 서비스'),1):
    FRED[f'KORCP{digit:02d}0000IXNBM']='국내 '+label+' 소비자물가'

def collect(dest):
    data={}
    for sid in WB|FRED:
        values={}
        if sid in WB:
            url='https://api.worldbank.org/v2/country/KOR/indicator/'+sid+'?format=json&per_page=100'
            raw=download(url)
            for r in json.loads(raw)[1]:
                if r['value'] is not None and 1999<=int(r['date'])<=2025:
                    values[int(r['date'])*12+12]=r['value']
            kind='annual'
        else:
            url='https://fred.stlouisfed.org/graph/fredgraph.csv?id='+sid
            raw=download(url)
            for line in raw.decode().splitlines()[1:]:
                d,x=line.split(',')
                if x and 1999<=int(d[:4])<=2025:
                    values[int(d[:4])*12+int(d[5:7])]=float(x)
            kind='monthly'
        data[sid]=dict(values=values,kind=kind,label=(WB|FRED)[sid],url=url,sha256=hashlib.sha256(raw).hexdigest())
        print(sid,len(values),flush=True)
        (dest/'extra.json').write_text(json.dumps(data,ensure_ascii=False))
if __name__=='__main__': collect(Path(sys.argv[1]))

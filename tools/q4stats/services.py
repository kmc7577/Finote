"""Collect World Bank and direct OECD series. Do not fetch retired intermediary series."""
from oecd_cpi import parse, URL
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
def collect(dest):
    data=parse(download(URL))
    for sid,label in WB.items():
        url='https://api.worldbank.org/v2/country/KOR/indicator/'+sid+'?format=json&per_page=100'
        raw=download(url)
        values={int(r['date'])*12+12:r['value'] for r in json.loads(raw)[1]
                if r['value'] is not None and 1999<=int(r['date'])<=2025}
        data[sid]=dict(values=values,kind='annual',label=label,url=url,sha256=hashlib.sha256(raw).hexdigest())
    with (dest/'extra.json').open('x',encoding='utf-8') as f:
        json.dump(data,f,ensure_ascii=False)
if __name__=='__main__': collect(Path(sys.argv[1]))

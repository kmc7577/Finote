"""Resolve short names to ECOS series. Annual, quarterly and monthly windows stay separate."""
from pathlib import Path
import json
import sys
from korea import retrieve

CODES={
    'P': ('404Y014','','국내 생산자 가격'),
    'V': ('403Y002','','한국 수출 물량'),
    'S': ('901Y038','/2','국내 실질 생산'),
    'R': ('901Y100','/T2','국내 실질 판매'),
    'T': ('901Y098','/I74B','국내 실질 판매'),
    'E': ('402Y016','/C','한국 수출 가격(계약 통화)'),
    'H': ('181Y002','','국내 차주당 가계대출 잔액'),
    'W': ('901Y019','','국내 전력 사용량'),
    'G': ('901Y071','','국내 전력 생산량'),
    'B': ('151Y001','','국내 가계대출 잔액'),
    'C': ('621Y007','','국내 체크카드 이용 건수'),
    'L': ('151Y002','','국내 예금취급기관 가계대출 잔액'),
}
def collect(dest,keys):
    dest.mkdir(parents=True,exist_ok=True)
    path=dest/'kseries.json'
    series=json.loads(path.read_text()) if path.exists() else {}
    for key in keys:
        if len(key)<3 or key in series: continue
        cycle,code,keypart=key[0],key[1],key[2:]
        table,suffix,label=CODES[code]
        interval={'A':'1999/2025','Q':'1999Q1/2025Q4','M':'199901/202512'}[cycle]
        query=f'/{table}/{cycle}/{interval}/{keypart}'+suffix
        rows=list(retrieve(dest,'StatisticSearch',query))
        if not rows: continue
        levels={}
        for row in rows:
            t=row['TIME']
            month=12 if cycle=='A' else int(t[-1])*3 if cycle=='Q' else int(t[-2:])
            if row['DATA_VALUE'] is not None:
                levels[int(t[:4])*12+month]=float(row['DATA_VALUE'])
        name=rows[0]['ITEM_NAME1']
        if code in 'HL':name=''
        if code=='C' and keypart=='B071_0000': label='국내 체크카드 발급 매수'
        if code=='C':name=''
        print(key,rows[0]['ITEM_NAME1'],len(levels),flush=True)
        series[key]=dict(values=levels,kind=cycle,label=(name+' '+label).strip(),query=query,unit=rows[0]['UNIT_NAME'])
        tmp=path.with_suffix('.part')
        tmp.write_text(json.dumps(series,ensure_ascii=False,separators=(',',':')))
        tmp.replace(path)

if __name__=='__main__': collect(Path(sys.argv[1]),sys.argv[2:])

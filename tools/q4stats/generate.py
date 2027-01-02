"""Generate versioned offline question widths and auditable comparison series."""
import csv
import hashlib
import json
import sys
from pathlib import Path
from collections import Counter
from math import expm1, log1p
from special import contract, CARBON
from calibration import observations, nonoverlap, widths, VERSION, P_KEYS


def load_series(dest):
    bank={}
    for path in sorted(dest.glob('*/kseries.json')):
        for key,record in json.loads(path.read_text()).items():
            if key in bank and bank[key]!=record: raise ValueError(key)
            bank[key]=record
    data=json.loads((dest/'series.json').read_text())
    other=json.loads((dest/'extra.json').read_text())
    def get(key,label=''):
        if key in CARBON:
            start,vs,name,source,url=CARBON[key]
            return name,{(start+i)*12+12:v for i,v in enumerate(vs)},12,source
        if key in bank:
            r=bank[key]
            return r['label'],r['values'],{'A':12,'Q':3,'M':1}[r['kind']],'한국은행 ECOS '+r['query'].strip('/')
        if key in other:
            r=other[key]
            if key.startswith(('IT.','IS.','ST.')):
                source='세계은행 '+key
            elif key.startswith('OECD-KOR-') and r['url'].startswith('https://sdmx.oecd.org/'):
                source='OECD 한국 소비자물가 '+key
            else:
                raise ValueError('Unverified third-party source '+key)
            return r['label'],r['values'],12 if r['kind']=='annual' else 1,source
        if key=='loanCount' or key=='uses':
            a,b=('AB1100000','AH0000') if key=='loanCount' else ('ACB072a0000','ACB071_0000')
            num,den=bank[a]['values'],bank[b]['values']
            name='국내 가계대출 총액을 1인당 잔액으로 나눈 값' if key=='loanCount' else '국내 체크카드 한 장당 결제 건수'
            return name,{k:num[k]/x for k,x in den.items() if x and num.get(k)},12,'한국은행 ECOS '+bank[a]['query']+' ÷ '+bank[b]['query']
        if key=='memory':
            a,b=bank['QE30911201AA']['values'],bank['QE30911202AA']['values']
            # An equal logarithmic blend of index relatives, never an estimate of market shares.
            name='국내 D램·플래시 수출 가격(같은 비중)'
            return name,{k:(a[k]*x)**.5 for k,x in b.items() if x and a.get(k)},3,'한국은행 ECOS 402Y016/Q/30911201AA·30911202AA/C'
        if key=='-':return None
        p=key[0].isdigit()
        sid='PCU'+key*2 if p else key
        if sid not in data['data']:raise ValueError(sid)
        return ('미국 '+label+(' 생산자 가격' if p else ' 생산량'),data['data'][sid],1,('미 노동통계국 ' if p else '미 연준 ')+sid)
    return get


def calc(q,raw,h,m,parts,key,since):
    if not raw:return None
    label,values,step,source=raw
    if h%step or m%step:raise ValueError((h,m,step))
    levels={int(k):v for k,v in values.items() if int(k)>since*12}
    obs=observations(levels,h,m,step)
    fit=widths(obs,h)
    if not fit:return None
    rates,counts,pooled=fit
    rates=[round(expm1(log1p(v)/parts),7) for v in rates]
    if not (-1<rates[0]<rates[1]<0<rates[3]<rates[4]):return None
    p=q['driver_key'] in P_KEYS
    explanation=f'{label}의 {h}개월 변화 폭을 참고했어요.'
    limitation='같은 제품의 실제 거래 가격과 다를 수 있어요.' if p else '시장 전체와 이 회사의 판매량은 다를 수 있어요.'
    if key.startswith('G') or key.startswith('N'):limitation='미국 생산량과 이 회사의 판매량은 다를 수 있어요.'
    if key.startswith('AV') or key.startswith('QV'):limitation='국내 판매와 해외 공장 물량은 빠져 있어요.'
    if key.startswith(('AE','QE')) or key=='memory':limitation='환율과 회사별 제품 차이는 반영하지 않았어요.'
    if key.startswith(('AS','QS','AT','QT','AR','QR')):limitation='물가를 뺀 업종 실적이라 실제 건수와는 달라요.'
    if key.startswith('IS.AIR'):limitation='노선 구성과 이용 거리, 항공사별 차이는 남아요.'
    if key in ('uses','ACB071_0000'):limitation='한 사람이 카드를 여러 장 쓸 수 있어요.'
    if key in ('AH0000','loanCount'):limitation='연말 잔액 기준이라 연평균과 다르고, 은행별 고객 구성도 달라요.'
    if key.startswith('EUA'): limitation='첫 경매와 회사의 재판매 조건은 달라요.'
    if key.startswith('offset'): limitation='감축 사업별 인증과 거래 조건은 달라요.'
    if key=='AP501212AA':limitation='운임이 급등했던 시기도 포함해 변동 폭이 커요.'
    if key in ('AV30921AA','AV309412AA','AV309112AA','QV309112AA'):limitation='성능 변화가 섞여 실제 판매 개수와 다를 수 있어요.'
    if parts>1: explanation+=f' 전체 폭을 넘지 않도록 {parts}가지에 나눴어요.'
    if pooled:
        limitation+=' '+{-1:'감소',1:'증가',0:'양쪽'}[sum(pooled)]+' 사례가 적어 양방향 변화 크기를 썼어요.'
    years=[(t-1)//12 for t,r in nonoverlap(obs,h)]
    return dict(rates=rates,grade='가정',method='겹치지 않는 구간의 25·75백분위',why=explanation,limit=limitation,
                n=sum(counts),source=source,horizon=h,down=counts[0],up=counts[1],parts=parts,
                version=VERSION,pooled=pooled,years=years,series=key),obs


def run(folder,batch_file,dest,stop=200):
    get=load_series(dest)
    mapping={row[0]:row[1:] for line in Path(__file__).with_name('mapping.txt').read_text().splitlines() if (row:=line.split())}
    aliases={row[0]:row[1:] for line in Path(__file__).with_name('aliases.txt').read_text().splitlines() if (row:=line.split())}
    results={}
    evidence={}
    for index,row in enumerate(csv.DictReader(batch_file.open(encoding='utf-8-sig'))):
        if index>=stop:break
        code=row['종목코드']
        if code not in mapping:raise ValueError(code)
        c=json.loads((folder/(code+'.json')).read_text())
        qs=c['questions']
        groups=dict(zip(dict.fromkeys(q['group'] for q in qs),mapping[code],strict=True))
        h=15 if '2026년 9월' in c['period'] else 24
        m=6 if '6월' in c['target_period'] else 12
        counts=Counter(q['group'] for q in qs if q['driver_key'] not in P_KEYS)
        for q in qs:
            token=groups[q['group']]
            volume,price,label=aliases.get(token,token.split('/'))
            p=q['driver_key'] in P_KEYS
            key=price if p else volume
            parts=1 if p else counts[q['group']]
            if code=='323410' and q['group']!='타사 대출 연결':
                key={'borrowers':'loanCount','principal':'AH0000','buyers':'ACB071_0000','frequency':'uses'}[q['driver_key']]
                parts=1
            since=2010 if key in ('ACB071_0000','uses','IT.CEL.SETS','IT.NET.BBND','QTI74VA','QV309512AA','QE30951201AA','AV30921AA','AV309412AA','AP309412AA','AE31013101AA') else 1999
            if key=='-':
                if q['id'] not in ('034020-Y29-4','034020-Y29-5','094820-Y29-5','099220-S291-01','028260-Y29-8','028260-Y29-9'):
                    raise ValueError('Unmapped question '+q['id'])
                results[q['id']]=contract(q,h,VERSION)
                continue
            raw=get(key,label)
            result=calc(q,raw,h,m,parts,key,since)
            if result:
                r,obs=result
                identifier=f'{key}-{h}-{m}'
                evidence[identifier]=dict(label=raw[0],source=raw[-1],step=raw[2],horizon=h,month=m,since=since,
                                          observations=obs,nonoverlap=nonoverlap(obs,h))
                results[q['id']]=r
            else:
                results[q['id']]=dict(rates=None,grade='참고',source=raw[-1] if raw else '',horizon=h,n=0,method='보류',
                                     why='비교할 수 있는 변화 폭이 부족해요.',limit='같은 기간과 단위로 비교할 수 있는 자료가 더 필요해요.')
                print('hold',q['id'],key)
    for name,content in [('rates',results),('evidence',evidence)]:
        path=dest/(name+'.json')
        temp=path.with_suffix('.part')
        temp.write_text(json.dumps(content,ensure_ascii=False,indent=1))
        temp.replace(path)

if __name__=='__main__':run(*map(Path,sys.argv[1:4]),*(int(x) for x in sys.argv[4:]))

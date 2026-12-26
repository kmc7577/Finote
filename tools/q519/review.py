"""Review all wide directions, including low coverage cases. No feedback or forecasts are inferred."""
import csv, json, sys, statistics as stats, math
from pathlib import Path
from collections import Counter
from source import reconstruct

ROOT=Path(__file__).resolve().parents[2]
source,out,archive=map(Path,sys.argv[1:4])
catalog=json.loads((ROOT/'landing/lib/active-catalog.json').read_bytes())
companies={c:json.loads((ROOT/'landing/out/engine/studies'/f"{c}-{v['digest']}.json").read_bytes()) for c,v in catalog.items()}
evidence=json.loads(source.read_bytes())
def observe(rows,h):
    kept=[]
    for t,x in reversed(rows):
        if not kept or kept[-1][0]-t>=h+12:kept.append((t,x))
    return kept[::-1]

def bounds(rows,h,sign,annual):
    unique=observe(rows,h)
    if len(unique)<3:return
    pool=rows if annual else unique
    side=[(t,x) for t,x in pool if x*sign>0]
    if len(observe(side,h))>=3:
        a,_,b=stats.quantiles([abs(x) for _,x in side],method='inclusive')
        if a<b:return a,b
    logs=[abs(math.log1p(x)) for _,x in pool if x]
    if len(logs)<2:return
    a,_,b=stats.quantiles(logs,method='inclusive')
    if a<b:return abs(math.expm1(sign*a)),abs(math.expm1(sign*b))

def write(name,rows):
    with (out/name).open('w',encoding='utf-8-sig',newline='') as f: csv.writer(f).writerows(rows)
def pct(x):return round(x*100,5)
def display(a,b):
    delta=max(0,b-a-max(.0604693285537647,2*a))
    return min(2*a,a+delta/8),b-delta/2

def omit_one(values,logs,sign,b):
    # Sensitivity only. Keep the direction, sample and pooling policy fixed.
    if not values:return None
    a,_,z=stats.quantiles(values,method='inclusive')
    if logs:a,z=abs(math.expm1(sign*a)),abs(math.expm1(sign*z))
    assert abs(display(a,z)[1]-b)<1e-6,(a,z,b)
    candidates=[]
    for i in range(len(values)):
        a,_,z=stats.quantiles(values[:i]+values[i+1:],method='inclusive')
        if logs:a,z=abs(math.expm1(sign*a)),abs(math.expm1(sign*z))
        candidates.append(display(a,z)[1])
    return max(abs(x-b) for x in candidates)*100

risk={}
wide=[]
series=set()
questions=set()
for code,d in companies.items():
    for q in d['questions']:
        assert q['id'] not in questions
        questions.add(q['id'])
        c=q['calibration']
        rates=c['rates']
        orig=c.get('spacing',{}).get('original',rates)
        assert -1<=rates[0]<rates[1]<rates[2]==rates[5]==rates[6]==0<rates[3]<rates[4]
        k=f"{c.get('series')}-{c['horizon']}-12"
        mode=c['version']=='Q5.1-pilot'
        record=evidence.get(k)
        eligible=False
        if record:
            for sign,i,j in [(-1,1,0),(1,3,4)]:
                pair=bounds(record['observations'],c['horizon'],sign,mode)
                if not pair or max(abs(pair[0]-sign*orig[i]),abs(pair[1]-sign*orig[j]))>1e-7:break
            else:
                eligible=True
                series.add((k,mode))
        for sign,i,j in [(-1,1,0),(1,3,4)]:
            a,b=sign*rates[i],sign*rates[j]
            if b-a<=.20+1e-10:continue
            status=c.get("status",[""]*7)[i]
            origin=c["fallback"] if status.startswith("이 방향") else c
            ref=f"{origin.get('series')}-{origin['horizon']}-12"
            raw=reconstruct(archive,q,sign,origin)
            logs=False
            if raw is None:
                market=evidence[ref]
                actual=bounds(market["observations"],origin["horizon"],sign,mode)
                sample=market['observations'] if mode else observe(market['observations'],origin['horizon'])
                logs=sign in origin.get('pooled',[])
                values=[abs(math.log1p(v)) for _,v in sample if v] if logs else [abs(v) for _,v in sample if sign*v>0]
                # Q5.3 reassembled two/three rounded input factors. Allow only their rounding error.
                if origin["version"]=="Q5.3":
                    parts=len(q["oldIds"])
                    if parts:
                        actual=tuple(sign*((1+round((1+sign*x)**(1/parts)-1,7))**parts-1) for x in actual)
            else:actual,values=raw
            risk[q['id'],sign]=omit_one(values,logs,sign,b)
            assert max(abs(orig[index]*sign-v) for index,v in zip((i,j),actual))<1e-7,(q["id"],actual,orig)
            s,l=actual
            if origin['n']:
                s,l=display(s,l)
            assert max(abs(a-s),abs(b-l))<2e-7,(q["id"],a,b,s,l)
            wide.append((d,q,sign,a,b,(ref,mode,sign) if ref in evidence else None,origin))

assert len(questions)==836 and len(wide)==112 and len(series)==206
# Each holdout is selected by its own earlier window. Never feed today's wide list into fitting.
records=[]
for year in range(2016,2026):
    widths=[]; tests=[]
    for k,mode in sorted(series):
        e=evidence[k]
        h=e['horizon']
        end=12*(year+1)
        history=[(t,x) for t,x in e['observations'] if t<=end-h]
        actual=dict(e['observations']).get(end)
        for sign in (-1,1):
            pair=bounds(history,h,sign,mode)
            if pair:
                a,b=pair
                widths.append(b-a)
                if actual and actual*sign>0:tests.append(((k,mode,sign),abs(actual),a,b))
    median=stats.median(widths)
    for key,y,s,l in tests:
        excess=max(0,l-s-max(2*s,median))
        a,b=min(2*s,s+excess/8),l-excess/2
        if b-a<=.20:continue
        def error(upper):
            return min(abs(y-a),abs(y-upper))*100
        records.append((year,key,error(b),error((a+.20+b)/2),error(a+.20)))
def result(rows):
    if not rows:return ['']*3
    return [round(stats.mean(row[i] for row in rows),3) for i in (2,3,4)]
rows=[]
for d,q,sign,a,b,key,c in wide:
    match=[r for r in records if r[1]==key]
    n=c.get('disjointUp' if sign>0 else 'disjointDown',c.get('up' if sign>0 else 'down'))
    if c['n']==0 or q.get('segments'):
        item='계약 일정 별도 유지'
    elif not key:item='개별 자료로 재산출 · 시장 비교 제외'
    elif key[:2] not in series:item='기존 시장 검증 표본 외'
    elif not match:item='과거 동일 방향·큰 간격 비교 없음'
    elif len(match)<3:item='과거 비교 1~2건'
    else:item='과거 비교 3건 이상'
    sensitivity=risk[q['id'],sign]
    rows.append([d['name'],d['code'],d['inputDigest'],q['id'],q['question'],'상승' if sign>0 else '하락',pct(sign*a),pct(sign*b),pct(b-a),
                 c['horizon'],c['n'],n,'예' if sign in c.get('pooled',[]) else '아니요',c['source'].split(' · 반대 방향 ')[0],c['limit'],item,len(match),*result(match),round(sensitivity,3) if sensitivity is not None else '', '시장 대체' if c is not q['calibration'] else '기본 자료'])
rows.sort(key=lambda r:-r[8])
write('wide-review.csv',[['기업명','종목코드','질문 버전','문항 ID','문항','방향','작은 폭(%)','큰 폭(%)','간격(%p)','목표까지 개월','자료 수','해당 방향 수(독립 표본 보장 안 됨)','양방향 혼합','출처','한계','검토 결과','시장 비교 건수','현재 평균 오차(%p)','초과 절반 축소 오차(%p)','간격 20%p 상한 오차(%p)','관측 하나 제외 시 큰 폭의 최대 차이(%p)','방향별 자료 선택'],*rows])
print('directional sources',Counter(r[-1]['version'] for r in wide),'fallback',sum(r[-1] is not r[1]['calibration'] for r in wide))
print('companies, questions, directions',len(set(r[1] for r in rows)),len(set(r[3] for r in rows)),len(rows))
print(Counter(r[15] for r in rows))
print('wide origins',Counter(r[5] for r in rows),'pooled',Counter(r[12] for r in rows))
print('same direction counts within wide review:',sum(r[11] is not None and r[11]<=3 for r in rows),'<=3')
print('reproducible series',len({r[-2][:2] for r in wide if r[-2]}))
def assess(name,rs):
    print(name,len(rs),'series',len({r[1][:2] for r in rs}),'mean error',result(rs),'median error',[round(stats.median(r[i] for r in rs),3) for i in (2,3,4)])
    print('20pp better, worse, tied',sum(r[4]<r[2]-1e-9 for r in rs),sum(r[4]>r[2]+1e-9 for r in rs),sum(abs(r[2]-r[4])<=1e-9 for r in rs))
assess('rolling',records)
assess('3-year stride',[r for r in records if (2025-r[0])%3==0])
print('Samsung memory',[(r[5:9],r[15:]) for r in rows if r[3]=='005930-Q52-04'])
print('omit one >10pp',sum(r[20]!='' and r[20]>10 for r in rows),'of',sum(r[20]!='' for r in rows))
for row in sorted(rows,key=lambda r:r[20] or 0,reverse=True)[:5]:print(row[0],row[5],row[8],row[20])

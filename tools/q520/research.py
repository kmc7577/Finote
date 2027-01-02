"""Evaluate annual endpoints against the original non-overlap sampling, with frozen Q5.19 data."""
import json,sys,csv,math,statistics as st
from pathlib import Path
from collections import Counter

ROOT=Path(__file__).resolve().parents[2]
def read(p):return json.loads(Path(p).read_bytes())
def save(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=1)+'\n')

def independent(rows,h):
    keep=[]
    for t,x in reversed(rows):
        if not keep or keep[-1][0]-t>=h+12:keep.append((t,x))
    return keep[::-1]

def quart(v,pooled,s):
    lo,_,hi=st.quantiles(v,method='inclusive')
    if pooled:lo,hi=abs(math.expm1(s*lo)),abs(math.expm1(s*hi))
    return lo,hi

def sample(rows,h,s,annual):
    unique=independent(rows,h)
    if len(unique)<3:return
    seq=rows if annual else unique
    side=[(t,x) for t,x in seq if s*x>0]
    count=len(independent(side,h))
    use=side if count>=3 else [(t,x) for t,x in seq if x]
    vals=[abs(x) if count>=3 else abs(math.log1p(x)) for t,x in use]
    if len(vals)<3:return
    a,b=quart(vals,count<3,s)
    if not 0<a<b:return
    return dict(raw=(a,b),n=len(use),ind=count,pooled=count<3,values=vals,
                years=[t//12-1 for t,x in use])

def spacing(pair,benchmark):
    a,b=pair
    diff=max(0,b-a-max(2*a,benchmark))
    return min(2*a,a+diff/8),b-diff/2

def assess(sample,s,bench):
    a,b=spacing(sample['raw'],bench)
    v=sample['values']
    omitted=[spacing(quart(v[:i]+v[i+1:],sample['pooled'],s),bench) for i in range(len(v))]
    return dict(near=a,far=b,spread=b-a,risk=max(abs(y-b) for x,y in omitted),
                nearRisk=max(abs(x-a) for x,y in omitted))

def decision(old,new):
    if not new or new['pooled'] or new['ind']<3 or new['n']<6:return '같은 방향 자료 부족'
    if new['risk']>=old['risk']-1e-6 or new['nearRisk']>old['nearRisk']+1e-6:return '두 보기의 안정성 개선 미확인'
    if new['spread']>old['spread']:return '간격 확대'
    return '연도별 관측 적용'

def stable(old,new):
    # Retain a widening only within the original measurement sensitivity, bounded by
    # the 10pp review trigger. Reject a widened gap if still sensitive to a single datum.
    reason=decision(old,new)
    if reason=='간격 확대':
        if max(new['risk'],new['nearRisk'])>.10:return '간격과 관측 민감도 동시 확인 필요'
        if new['spread']-old['spread']>min(.10,old['risk']):return '간격 과도 확대'
        return '연도별 관측 적용'
    return reason

def profile(case,s,benchmark):
    return {**{k:v for k,v in case.items() if k!='values'},**assess(case,s,benchmark)} if case else None

def thirds(new,s,m):
    if not new or new["pooled"] or new["n"]<6:return None
    v=new["values"]
    parts=lambda xs:st.quantiles(xs,n=3,method="inclusive")
    a,b=spacing(parts(v),m)
    if a>=b:return None
    trials=[spacing(parts(v[:i]+v[i+1:]),m) for i in range(len(v))]
    return dict(raw=parts(v),n=len(v),ind=new["ind"],pooled=False,years=new["years"],near=a,far=b,spread=b-a,
                risk=max(abs(y-b) for x,y in trials),nearRisk=max(abs(x-a) for x,y in trials))

def study(file,build,prior,out):
    evidence=read(file)
    catalog=read(ROOT/'landing/lib/q519-catalog.json')
    base={c:read(build/'engine/studies'/f"{c}-{e['digest']}.json") for c,e in catalog.items()}
    with prior.open(encoding='utf-8-sig') as f:
        flagged={(r[3],1 if r[5]=='상승' else -1):r for r in list(csv.reader(f))[1:] if r[20] and float(r[20])>10}
    cols=[];universe=set(); visited=set()
    for d in base.values():
        for q in d['questions']:
            c=q['calibration']
            orig=c.get('spacing',{}).get('original',c['rates'])
            annual=c['version']=='Q5.1-pilot'
            h=c['horizon']
            key=f"{c.get('series')}-{h}-12"
            if key in evidence:
                for s in (-1,1):
                    p=sample(evidence[key]['observations'],h,s,annual)
                    if not p or any(abs(v-abs(orig[2+s*i]))>1e-7 for i,v in enumerate(p['raw'],1)):break
                else:universe.add((key,annual))
            for s in (-1,1):
                focus=(q['id'],s)
                if focus not in flagged and q['id'] not in ['005930-Q52-03','005930-Q52-04']: continue
                old=flagged.get(focus)
                z=c['fallback'] if old and old[-1]=='시장 대체' else c
                spec=f"{z.get('series')}-{h}-12"
                item=dict(id=q['id'],code=d['code'],name=d['name'],sign=s,source=z['source'].split(' · 반대 방향 ')[0],axis=q['driver'],horizon=h,scope=q['scope'],target=bool(old),
                          current=[abs(c['rates'][2+s*j]) for j in (1,2)])
                if old:visited.add(focus)
                if spec in evidence:
                    xs=evidence[spec]['observations']
                    a,b=[profile(sample(xs,h,s,j),s,.0604693285537647) for j in (annual,True)]
                    assert a and abs(a['far']-item['current'][1])<1e-6 and abs(a['near']-item['current'][0])<1e-6
                    if old:assert abs(float(old[20])/100-a['risk'])<.00001
                    alt=thirds(sample(xs,h,s,True),s,.0604693285537647)
                    item.update(before=a,candidate=b,third=alt,series=spec,why=stable(a,b) if old else '별도 검토')
                else:
                    item.update(why='기존 품목별 자료 우선',before={'risk':float(old[20])/100})
                cols.append(item)
    assert visited==set(flagged) and len(visited)==87 and len(universe)==206
    save(out/'candidates.json',cols)
    print(Counter(i['why'] for i in cols))
    print('ss',[(i['axis'],i['sign'],round(i['before']['risk']*100,2)) for i in cols if not i['target']])
    folds=[]
    for y in range(2016,2026):
        train=[]; widths=[]
        for k,annual in sorted(universe):
            row=evidence[k]
            end=12*(y+1);h=row['horizon']
            past=[(t,r) for t,r in row['observations'] if t<=end-h]
            actual=dict(row['observations']).get(end)
            for s in (-1,1):
                a=sample(past,h,s,annual)
                if a:
                    widths.append(a['raw'][1]-a['raw'][0])
                    if actual and actual*s>0:train.append((k,s,abs(actual),a,sample(past,h,s,True)))
        m=st.median(widths)
        for k,s,target,a,b in train:
            old=profile(a,s,m);new=profile(b,s,m)
            if old['spread']<=.20 or old['risk']<=.10:continue
            def err(model):return min(abs(target-model[key]) for key in ('near','far'))*100
            alt=thirds(b,s,m)
            use=decision(old,new)=='연도별 관측 적용'
            tight=decision(old,alt)=='연도별 관측 적용'
            broad=new and not new['pooled'] and new['n']>=6 and new['risk']<old['risk'] and new['nearRisk']<=old['nearRisk']

            folds.append((k,y,err(old),err(new or old),err(new if use else old),err(alt if tight else old),err(new if use else alt if tight else old),err(new if broad else old),err(new if stable(old,new)=="연도별 관측 적용" else old),stable(old,new)=="연도별 관측 적용"))
    save(out/'folds.json',folds)
    for name,rows in [('2016-20',[f for f in folds if f[1]<2021]),('2021-25',[f for f in folds if f[1]>=2021]),('overall',folds),('stride',[f for f in folds if (2025-f[1])%3==0]),('applied',[f for f in folds if f[-1]])]:
        if rows:print(name,len(rows),len({r[0] for r in rows}),sum(r[-1] for r in rows),'old/annual/screened/thirds/hybrid/broad/stable MAE',*(round(st.mean(r[j] for r in rows),3) for j in range(2,9)))
if __name__=='__main__':study(*map(Path,sys.argv[1:]))

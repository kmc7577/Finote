"""Compare like-for-like direction quantiles. A year block includes both windows and any gap."""
from pathlib import Path
import json,sys,math,statistics as st
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools/q520'))
from research import read,save,sample,profile,stable,spacing,independent
GAP=.0604693285537647

def band(v,mode):
    if mode=='thirds':
        return st.quantiles(v,n=3,method='inclusive')
    if mode=='quartiles':
        return st.quantiles(v,n=4,method='inclusive')[::2]
    if mode=='middle':
        a=st.quantiles(v,n=10,method='inclusive')
        return [st.mean(a[1:4]),st.mean(a[5:8])]
    raise ValueError(mode)

def evaluate(d,s,h,mode,bench):
    if not d:return None
    seq=d['values']
    def measure(values):
        raw=band(values,mode)
        if d['pooled']:raw=[abs(math.expm1(s*v)) for v in raw]
        return raw,spacing(raw,bench)
    raw,(a,b)=measure(seq)
    if a<=0 or b<=a:return None
    single=[measure(seq[:j]+seq[j+1:])[1] for j in range(len(seq))]
    years=d['years']
    blocks=[]
    duration=(h+11)//12
    for year in range(min(years)-duration,max(years)+1):
        keep=[v for v,end in zip(seq,years) if not end-duration<=year<=end]
        if 3<=len(keep)<len(seq):
            blocks.append(measure(keep)[1])
    return dict(raw=raw,pair=[a,b],n=d['n'],ind=d['ind'],mixed=d['pooled'],years=years,
        risk=max(abs(v-b) for u,v in single),near=max(abs(u-a) for u,v in single),
        block=max((abs(v-b) for u,v in blocks),default=None),
        nearBlock=max((abs(u-a) for u,v in blocks),default=None),gap=b-a)

def accept(prior,new):
    if not new or new['mixed'] or new['n']<6 or new['ind']<3:return '적은 동방향 자료'
    if new['risk']>=prior['risk'] or new['near']>prior['near']+1e-8:return '한 건 제외 민감도'
    if new['block'] is None or prior['block'] is None or new['block']>prior['block']+1e-8 or new['nearBlock']>prior['nearBlock']+1e-8:return '한 해 제외 민감도'
    if new['gap']>prior['gap']+1e-8:return '간격 확대'
    if max(abs(a-b) for a,b in zip(new['pair'],prior['pair']))>prior['risk']:return '기존 민감도 초과 이동'
    return '후보'

def test(out,prior,market):
    evidence=read(market)
    focus=[r for r in read(prior/'dossier.json') if r['target'] and r['final']['risk']>.10]
    assert len(focus)==47
    options=['quartiles','thirds','middle']
    cases={}
    for row in focus:
        key=row.get('series')
        s=row['sign']
        if not key or (key,s) in cases:continue
        obs=evidence[key]['observations'];h=row['horizon']
        old=evaluate(sample(obs,h,s,row['final']['revised']),s,h,'quartiles',GAP)
        assert max(abs(old[k]-row['final'][k]) for k in ['n','risk'])<1e-6,key
        all_ends=sample(obs,h,s,True)
        case=cases[key,s]=dict(before=old)
        for m in options:
            p=evaluate(all_ends,s,h,m,GAP)
            case[m]=dict(after=p,result=accept(old,p))
        print(key,s,*(str([round(x*100,1) if x else 0 for x in [*p['pair'],p['risk'],p['near'],p['block'],p['nearBlock']]]) for p in [old,case['thirds']['after'],case['middle']['after']]),case['thirds']['result'],case['middle']['result'])
    save(out/'methods.json',{k+'|'+str(s):v for (k,s),v in cases.items()})

def rolling(out,market):
    # Reserve a full year between the last training endpoint and the comparison base.
    # This avoids relying on the prompt release of the latest observation.
    records=[]
    keys=read(market)
    for y in range(2016,2026):
        pending=[];gaps=[]
        for key,r in sorted(keys.items()):
            h=r['horizon']
            if h not in (15,24) or not key.endswith('-12'):continue
            stop=12*(y+1)
            past=[z for z in r['observations'] if z[0]<=stop-h-12]
            target=dict(r['observations']).get(stop)
            for s in [-1,1]:
                d=sample(past,h,s,False)
                if not d:continue
                gaps.append(d['raw'][1]-d['raw'][0])
                if target and target*s>0:pending.append((key,s,h,d,sample(past,h,s,True),abs(target)))
        m=st.median(gaps)
        for key,s,h,d,new,x in pending:
            a,b=[profile(v,s,m) for v in (d,new)]
            if a['spread']<=.20 or a['risk']<=.10:continue
            base=new if stable(a,b)=='연도별 관측 적용' else d
            old=evaluate(base,s,h,'quartiles',m)
            if old['risk']<=.10:continue
            def err(p):return 100*min(abs(z-x) for z in p['pair'])
            entry=dict(year=y,series=key,observed=x,base=err(old))
            for method in ('quartiles','thirds','middle'):
                p=evaluate(new,s,h,method,m)
                entry[method]=err(p) if accept(old,p)=='후보' else None
            # Retest the stability guard as well as the individual estimators.
            # This historical exercise cannot determine issuer-specific scope conflicts.
            candidates=[]
            for method in ('thirds','middle'):
                if entry[method] is None:continue
                p=evaluate(new,s,h,method,m)
                worst=max(p['near'],p['risk'])
                if worst<=.10:candidates.append((worst,entry[method]))
            entry['guarded']=min(candidates)[1] if candidates else None
            records.append(entry)
    save(out/'rolling.json',records)
    for group,sub in [('전체',records),('2016~20',[v for v in records if v['year']<=2020]),('2021~25',[v for v in records if v['year']>2020]),('3년간격',[v for v in records if (2025-v['year'])%3==0])]:
        if not sub:continue
        print(group,len(sub),len(set(v['series'] for v in sub)),round(st.mean(v['base'] for v in sub),3))
        for method in ['quartiles','thirds','middle','hybrid','guarded']:
            chosen=[(w['base'],w[method] if method!='hybrid' else w['thirds'] if w['thirds'] is not None else w['middle']) for w in sub]
            n=sum(z!=None for a,z in chosen)
            print(method,n,round(st.mean(a if z is None else z for a,z in chosen),3), 'better',sum(z is not None and z<a for a,z in chosen))

if __name__=='__main__':
    test(*map(Path,sys.argv[1:]))
    rolling(Path(sys.argv[1]),Path(sys.argv[3]))

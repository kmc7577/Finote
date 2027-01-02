"""Rebuild both signed pairs from archived observations independently of the JS pipeline."""
import csv,math,json,sys,statistics
from collections import Counter
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools/q519'))
from source import reconstruct
read=lambda p:json.loads(p.read_bytes())

def quantile(v,n):
    data=sorted(v)
    lo,mod=divmod(n*(len(data)-1),4)
    return (data[lo]*(4-mod)+data[min(lo+1,len(data)-1)]*mod)/4

def estimate(v,s,log):
    a,b=(quantile(v,n) for n in (1,3))
    if log:a,b=(s*(math.exp(i*s)-1) for i in (a,b))
    edge=max(a+.0604693285537647,3*a)
    if b>edge:return (min(2*a,a+(b-edge)*.125),(b+edge)*.5)
    return a,b

def disjoint(rows,h):
    last=math.inf
    for t,x in reversed(rows):
        if t+h+12<=last:
            yield t,x
            last=t

def verify(out,archive,market):
    active=read(ROOT/'landing/lib/active-catalog.json')
    old=read(ROOT/'landing/lib/q519-catalog.json')
    data=read(out/'dossier.json')
    moves=read(market)
    power=read(out/'filings/kepco.json')['series']
    expected={(x['id'],x['sign']):x for x in data}
    seen=set(); reviewed=set(); results=[]; count=Counter()
    for code,entry in active.items():
        load=lambda p,e:read(p/'engine/studies'/f"{code}-{e['digest']}.json")
        new=load(ROOT/'landing/out',entry)
        before=load(out/'previous',old[code])
        assert load(ROOT/'landing/out',old[code])==before
        assert new['code']==code and new['name']==before['name']
        count['companies']+=1
        count['newVersions']+=entry!=old[code]
        assert len(new['questions'])==len(before['questions'])
        for q,prev in zip(new['questions'],before['questions']):
            k=q['id']
            assert k not in seen and q['base_won']>0 and q['source'] and q['scope']
            seen.add(k)
            for key in set(prev)-{'question','lead','choices','relativeLabels','calibration'}:assert q[key]==prev[key]
            assert q['question'].endswith('?') and q['lead'].strip()
            count['edited']+=any(q[t]!=prev[t] for t in ['question','lead'])
            c=q['calibration'];oldc=prev['calibration']
            assert all(c[key]==oldc[key] for key in set(oldc)-{'rates'})
            rates=c['rates']
            assert len(set(q['choices']))==len(rates)==7
            assert -1<rates[0]<rates[1]<rates[2]==rates[5]==rates[6]==0<rates[3]<rates[4]
            for s,side in [(-1,'down'),(1,'up')]:
                count['pairs']+=1
                pair=[s*rates[2+j*s] for j in [1,2]]
                same=pair==[s*oldc['rates'][2+j*s] for j in [1,2]]
                count['changed']+=not same
                count['wideNow']+=pair[1]-pair[0]>.20+1e-10
                row=c.get('review520',{}).get(side)
                if not row:
                    assert same and (k,s) not in expected
                    continue
                item=expected[k,s];reviewed.add((k,s))
                assert row==item['final'] and row['revised']!=same
                h=row['horizon'];log=False;dated=[]
                if k in power:
                    levels=power[k]['values']
                    dated=[(12*(y+1),(levels[str(y)]-levels[str(y-2)])/levels[str(y-2)]) for y in range(2006,2026)]
                    dated=[r for r in dated if s*r[1]>0]
                elif item.get('series'):
                    sample=moves[item['series']]['observations']
                    if same and c['version']!='Q5.1-pilot':
                        sample=sorted(disjoint(sample,h))
                    direct=[v for v in sample if v[1]*s>0]
                    ind=len(list(disjoint(direct,h)))
                    assert ind==row['ind']
                    log=ind<3
                    dated=[(t,abs(math.log(1+v))) for t,v in sample if v] if log else direct
                if dated:
                    values=[abs(v) for t,v in dated]
                    assert log==row['pooled']
                else:
                    _,values=reconstruct(archive,q,s,c)
                assert len(values)==row['n'],k
                small,big=estimate(values,s,log)
                if same and c["version"]=="Q5.3" and q.get("oldIds"):
                    n=len(q["oldIds"])
                    small,big=[s*((1+round((1+s*x)**(1/n)-1,7))**n-1) for x in (small,big)]
                assert abs(pair[0]-small)<1e-7 and abs(pair[1]-big)<1e-7,(k,pair,small,big)
                risk=max(abs(estimate(values[:i]+values[i+1:],s,log)[1]-big) for i in range(len(values)))
                assert abs(row['risk']-risk)<.000006,(k,row['risk'],risk)
                block=[]
                # Delete every window touching a given calendar year, including intervening years.
                if dated:
                    for year in range(min(t for t,v in dated)//12-3,2026):
                        left=[abs(v) for t,v in dated if year*12>=t or (year+1)*12<=t-h-12]
                        if len(values)>len(left)>=3:block.append(abs(estimate(left,s,log)[1]-big))
                record=dict(id=k,name=new['name'],code=code,question=q['question'],sign=s,target=item['target'],
                            revised=not same,pair=pair,old=row['old'],risk=risk,was=row['was'],block=max(block,default=None))
                results.append(record)
    assert seen and len(seen)==836 and reviewed==set(expected)
    flagged=[r for r in results if r['target']]
    assert len(flagged)==87 and len(set(r['id'] for r in flagged))==84 and len(set(r['code'] for r in flagged))==57
    for field in ['risk','block']:
        for group in [flagged,[r for r in flagged if r['revised']]]:
            values=[r[field] for r in group if r[field]!=None]
            print(field,len(values),'above10',sum(v>.1 for v in values),'median',statistics.median(values)*100)
    for test in [lambda r:r['risk']>.1,lambda r:r['revised'],lambda r:r['risk']<=.1]:
        f=[r for r in flagged if test(r)]
        print('firms, questions, directions',len(set(r['code'] for r in f)),len(set(r['id'] for r in f)),len(f))
    print(count,'initial median',statistics.median(r['was'] for r in flagged)*100)
    (out/'checked.json').write_text(json.dumps(results,ensure_ascii=False,indent=1))
if __name__=='__main__':verify(*map(Path,sys.argv[1:]))

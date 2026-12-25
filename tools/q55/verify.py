"""Independent raw-panel reconstruction and seven-way comparison with built study files.
Run from repository root with the local audit directory as argv[1]."""
import json, math, sys
from pathlib import Path
from collections import Counter
from statistics import median
def read(p):
    return json.loads(Path(p).read_text())
def quant(data,p):
    v=sorted(data)
    i=(len(v)-1)*p
    f=i-int(i)
    return v[int(i)]*(1-f)+v[math.ceil(i)]*f

def windows(row):
    panels=row.get('panels') or [row['levels']]
    for y in range(2011,2026):
        changes=[]
        for panel in panels:
            if row.get('quarter'):
                a=[f'{y-2}Q4']+[f'{y-1}Q{q}' for q in (1,2,3)]
                b=[f'{y}Q{q}' for q in (1,2,3,4)]
            elif y>=2012:
                a,b=[str(y-2)],[str(y)]
            else:continue
            if set(a+b)<=panel.keys():
                old=sum(panel[x] for x in a)
                changes.append((sum(panel[x] for x in b)-old)/old)
        if len(changes)==len(panels):yield y,median(changes)

def main(folder):
    base=read(folder/'old.json')
    selected=read('tools/q55/selected.json')
    panels={r['id']:r for p in ['main','quarter','a/series','b/series','c/series'] for r in read(folder/(p+'.json'))}
    catalog=read('landing/lib/active-catalog.json')
    live={q['id']:q for code,entry in catalog.items() for q in read('landing/public/engine/studies/'+code+'-'+entry['digest']+'.json')['questions']}
    out={}; counts=Counter(); history=[]
    for k,(code,axis,version,horizon,hold,rates,product) in base.items():
        q=live[k]
        assert q['axis']==axis and q['base_won']>0
        expected=rates.copy()
        evidence=selected.get(k)
        if evidence:
            row=panels[evidence['ref']]
            assert k in row['qids'] and code==evidence['code'] and horizon==(15 if row.get('quarter') else 24)
            m=dict(windows(row))
            assert list(m)==evidence['years']
            for sign,key in [(1,'increase'),(-1,'decrease')]:
                sample={y:abs(r) for y,r in m.items() if sign*r>0}
                assert len(sample)==evidence['up' if sign==1 else 'down']
                v=list(sample.values())
                usable=len(v)>=3 and max(sample)>=2021
                if usable:
                    lo,hi=quant(v,.25),quant(v,.75)
                    usable=0<round(100*lo,2)<round(100*hi,2) and hi<1
                assert usable==bool(evidence[key]),k
                if not usable: continue
                counts[key]+=1
                expected[2+sign]=sign*lo
                expected[2+2*sign]=sign*hi
                for y,d in sample.items():
                    # Require three years of separation from the test end, even for 15m.
                    train=[a for yr,a in sample.items() if yr<=y-3]
                    if len(train)<3:continue
                    # Compare intervals using interval score, conditional on direction.
                    def score(l,u):
                        return (u-l)+4*max(0,l-d,d-u)
                    cur=score(quant(train,.25),quant(train,.75))
                    simple=score(.05,.10)
                    history.append([k,sign,y,cur,simple])
        actual=q['calibration']['rates']
        assert len(actual)==7 and all(math.isclose(x,y,abs_tol=1e-12) for x,y in zip(expected,actual)),k
        counts['rates']+=7
        out[k]=actual
    counts['questions']=len(base)
    counts['changed']=len(selected)
    counts['comparisons']=len(history)
    counts['historicalQuestions']=len({r[0] for r in history})
    counts['meanIntervalScore']=[sum(r[i] for r in history)/len(history) for i in [3,4]]
    (folder/'verified.json').write_text(json.dumps(out))
    (folder/'rate-check.json').write_text(json.dumps(counts,indent=2))
    (folder/'sensitivity.json').write_text(json.dumps(history))
    print(counts)
if __name__=='__main__':main(Path(sys.argv[1]))

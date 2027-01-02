"""Independent financial oracle plus Python percentile and split checks for automatic mode."""
from collections import Counter
from pathlib import Path
from statistics import quantiles
import json,sys,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q4verify'))
from verify import build,load_latest,close,TOL

def load(path):
    return json.loads(path.read_text())
def verify(engine,root):
    catalog=load(engine.parents[1]/'lib/active-catalog.json')
    refs=load(engine.parents[1]/'lib/study-catalog.json')
    obs=load(Path(__file__).with_name('observed.json'))
    latest=load_latest(engine)
    cases={(r['code'],r['id'],r['index']):r for r in load(root/'scenarios.json')}
    together={(r['code'],r['index']):r for r in load(root/'joint.json')}
    stats=load(root/'stats.json')
    assert len(catalog)==200 and len(cases)==stats['responses']==7*stats['questions']
    results={}
    count=Counter()
    for code,entry in catalog.items():
        def read(v):
            return load(engine/'studies'/f"{code}-{v['digest']}.json")
        test=read(entry)
        qs=test['questions']
        oracle=build(engine,test,latest)
        def check(row,changed):
            expected=oracle(changed)
            for k,v in expected.items():
                assert close(v,row[k],TOL[k]),(code,k,row[k],v)
            assert (expected['value'] is None)==bool(row['blocked'])
        if code=='271560':
            domestic=round(591666e6*1145838/1277439)
            total=3327818352000
            share=domestic/total
            home,other=[read(refs[code][k])['questions'] for k in ['study','focus']]
            def rate(j,i):
                return home[j]['calibration']['rates'][i],other[j]['calibration']['rates'][i]
        effective=0
        for j,q in enumerate(qs):
            values=[]
            c=q['calibration']
            if c['version']=='Q5.4':
                for sign in c['used']:
                    a=[abs(m['rate']) for m in obs[q['id']]['moves'] if sign*m['rate']>0]
                    assert len(a)>=3
                    small,_,big=quantiles(a,method='inclusive')
                    for size,n in [(small,2+sign),(big,2+sign*2)]:
                        previous=c.get('review520',{}).get('up' if sign>0 else 'down')
                        raw=c.get('spacing',{}).get('original',c['rates'])[n]
                        if previous and previous['revised']:
                            assert code=='015760' and sign==1
                            raw=previous['old'][n-3]
                        assert math.isclose(raw,sign*size,abs_tol=1e-14)
                    count['directions']+=1
            for i,r in enumerate(c['rates']):
                if code=='271560':
                    h,o=rate(j,i)
                    assert math.isclose(share*h+(1-share)*o,r,abs_tol=1e-14)
                row=cases.pop((code,q['id'],i))
                check(row,{q['id']:r})
                values.append(row['value'])
                count['individual']+=1
            effective+=len(set(values))>1
        for i in [0,1,3,4]:
            row=together.pop((code,i))
            if code=='271560':
                v,w=rate(0,i)
                p,s=rate(1,i)
                delta=share*(v+p+v*p)+(1-share)*(w+s+w*s)
                adjusted={qs[0]['id']:delta}
            else:
                adjusted={q['id']:q['calibration']['rates'][i] for q in qs}
            check(row,adjusted)
            count['joint']+=1
        results[code]=dict(n=len(qs),effective=effective,priced=oracle({})['value'] is not None)
    assert not cases and not together
    print(count,'priced',sum(x['priced'] for x in results.values()),'effective',sum(x['effective'] for x in results.values()))
    (root/'independent.json').write_text(json.dumps(results,indent=2))
if __name__=='__main__':
    if not __debug__:raise SystemExit('Enable assertions')
    verify(*map(Path,sys.argv[1:]))

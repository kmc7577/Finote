"""Compare all web answer paths to the independent statement/valuation model. Python 3.11+."""
import json
import math
from collections import Counter
import sys
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q4verify'))
from verify import build,load_latest,close,TOL


def load(path):
    return json.loads(path.read_text())


def main(engine,root):
    studies=load(engine.parents[1]/'lib/study-catalog.json')
    classic=load(engine.parents[1]/'lib/q4-catalog.json')
    assert len(classic)==200
    defaults={c:('focus' if 'focus' in studies.get(c,{}) else 'classic') for c in classic}
    latest=load_latest(engine)
    results={}
    for mode in ('study','focus','classic'):
        folder=root/mode
        directory='products' if mode=='classic' else 'studies'
        cases={(r['code'],r['id'],r['index']):r for r in load(folder/'scenarios.json')}
        together={(r['code'],r['index']):r for r in load(folder/'joint.json')}
        assert len(cases)==load(folder/'stats.json')['responses']
        summary=Counter()
        for code in classic:
            entry=classic[code] if mode=='classic' else studies.get(code,{}).get(mode)
            if not entry:
                continue
            base=load(engine/'products'/f"{code}-{classic[code]['digest']}.json")
            test=load(engine/directory/f"{code}-{entry['digest']}.json")
            oracle=build(engine,base,latest)
            old={q['id']:q for q in base['questions']}
            qs=test['questions']
            assert sorted(old)==sorted(i for q in qs for i in q.get('oldIds',[q['id']]))
            def check(row,changed):
                expected=oracle(changed)
                for k,v in expected.items():
                    assert close(v,row[k],TOL[k]),(mode,code,k,row[k],v)
                assert (expected['value'] is None)==bool(row['blocked'])
            def changes(q,i):
                ids=q.get('oldIds',[q['id']])
                rate=q['calibration']['rates'][i]
                if mode=='study' and code=='271560':
                    amount=round(591666e6*1145838/1277439)
                    assert q['base_won']==amount
                    return {ids[0]:rate*amount/old[ids[0]]['base_won']}
                if len(ids)>1 and code!='271560':
                    underlying={k:old[k]['calibration']['rates'][i] for k in ids}
                    assert abs(math.prod(1+v for v in underlying.values())-1-rate)<1e-12
                    return underlying
                assert old[ids[0]]['base_won']==q['base_won']
                return {ids[0]:rate}
            effective=0
            for q in qs:
                values=[]
                for i in range(7):
                    row=cases.pop((code,q['id'],i))
                    check(row,changes(q,i))
                    values.append(row['value'])
                    summary['individual']+=1
                if len(set(values))>1:
                    effective+=1
            for i in [0,1,3,4]:
                row=together.pop((code,i))
                if mode=='study' and code=='271560':
                    v,p=[q['calibration']['rates'][i] for q in qs]
                    adjusted={'271560-Q01':(v+p+v*p)*round(591666e6*1145838/1277439)/old['271560-Q01']['base_won']}
                else:
                    adjusted={k:v for q in qs for k,v in changes(q,i).items()}
                check(row,adjusted)
                summary['joint']+=1
            results.setdefault(code,{})[mode]=dict(n=len(qs),effective=effective,
                priced=oracle({})['value'] is not None,primary=mode==defaults[code])
        assert not cases and not together
        print(mode,summary)
    primary=[v[defaults[k]] for k,v in results.items()]
    print('defaults',Counter(x['n'] for x in primary),'priced',sum(x['priced'] for x in primary),
          'questions',sum(x['n'] for x in primary),'effective',sum(x['effective'] for x in primary))
    (root/'independent.json').write_text(json.dumps(results,indent=2))


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Enable assertions')
    main(*map(Path,sys.argv[1:]))

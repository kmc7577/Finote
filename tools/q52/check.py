"""Regenerate the study scales and financial outputs independently of the JS worker."""
import itertools
import json
import math
import statistics
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q4verify'))
from verify import build,load_latest,close,TOL

FIELDS = ['salesWon','opWon','pretaxWon','netWon','parentWon','commonWon','eps','bps','value']


def verify(out,engine,grid):
    latest = load_latest(engine)
    report = json.loads((out/'compare.json').read_text())
    assert report['study']=='Q5.2' and report['profiles'] and not report['publishable']
    stages = report['result']
    history = json.loads(Path(__file__).with_name('issuer.json').read_text())
    control = {s['code']:s['questions'] for s in stages if s['mode']=='pilot'}
    expected = {(c,m) for c in history for m in ['old','pilot','issuer']} | {('271560','scope')}
    assert len(stages)==7 and {(s['code'],s['mode']) for s in stages}==expected
    totals,errors = Counter(), Counter()
    def check(actual,expected):
        for k,v in actual.items():
            assert close(v,expected[k],TOL[k]),(code,mode,k,v,expected[k])
            if v is not None:
                errors[k]=max(errors[k],abs(v-expected[k]))
    for s in stages:
        code,mode,qs = s['code'],s['mode'],s['questions']
        h = history[code]
        file, = (engine/'products').glob(code+'-*.json')
        base = json.loads(file.read_text())
        assert base['modelVersion']=='Q4.9' and base['scale']==1
        old = {q['id']:q for q in base['questions']}
        assert list(old)==[i for q in qs for i in q['oldIds']]
        oracle = build(engine,base,latest)
        scoped = code=='271560' and mode in ('issuer','scope')
        for j,q in enumerate(qs):
            target = (236748+354918)*10**6*1145838/1277439 if scoped else old[q['oldIds'][0]]['base_won']
            assert abs(q['base']-target)<.5
            if mode not in ('issuer','scope'):
                continue
            ref = control[code][j]['calibration']['rates']
            rates = ref.copy()
            if j<2 and mode=='issuer':
                c = q['calibration']
                for sign,key,offset in [(-1,'down',0),(1,'up',3)]:
                    matches = [x for x in h['moves'] if sign*x[q['axis']]>0]
                    assert c[key]['observations']==len(matches)
                    # Brute-force subsets for non-overlap, separate from greedy algorithm.
                    n = max(k for k in range(len(matches)+1) if any(
                        all(b['quarter']-a['quarter']>=h['months']//3+4 for a,b in zip(sub,sub[1:]))
                        for sub in itertools.combinations(matches,k)))
                    assert c[key]['disjoint']==n
                    if len(matches)>=3:
                        lo,_,hi = statistics.quantiles([x[q['axis']] for x in matches],method='inclusive')
                        rates[offset:offset+2] = [round(lo,7),round(hi,7)]
                        totals['issuer_directions']+=1
                    else:
                        assert c[key]['pair'] is None
                        totals['control_directions']+=1
            assert q['calibration']['rates']==rates
        def predict(states):
            rates = [q['calibration']['rates'][i] for q,i in zip(qs,states,strict=True)]
            if scoped:
                # Express only the domestic incremental revenue in the old oracle's wider basis.
                v,p = rates
                dx = (v+p+v*p)*round(target)
                return oracle({'271560-Q01':dx/old['271560-Q01']['base_won']})
            return oracle({q['oldIds'][0]:v for q,v in zip(qs,rates)})
        names = {row['name'] for row in s['cases']}
        assert len(names)==len(s['cases'])
        assert all(f"{q['id']}/{i}" in names for q in qs for i in range(7))
        assert len([name for name in names if name.startswith('method/')])==16
        for row in s['cases']:
            exp = predict([row['answers'].get(q['id'],2) for q in qs])
            actual = dict(row['performance'])
            if row['method']==base['recommended']:
                if row['choice']!='default':
                    profile = base['peerProfile']
                    m = profile['methods'][row['method']]
                    values = m['values']+[m['values'][profile['peers'].index(row['choice'])]]
                    exp['value']=exp['bps' if code=='005930' else 'eps']*(.4*m['own']+.6*statistics.mean(values))
                actual['value']=row['value']
                totals['recommended']+=1
            check(actual,exp)
            for biz in row['businesses']:
                assert close(biz['quantityDelta']+biz['unitDelta']+biz['interaction'],biz['delta'],1)
                assert close(biz['delta']-biz['costDelta'],biz['opDelta'],1)
            totals['scenarios']+=1
        if grid and mode=='issuer':
            with (out/f'{code}-issuer.jsonl').open() as f:
                for i,line in enumerate(f):
                    digits,*vals = json.loads(line)
                    assert len(digits)==len(qs) and int(digits,5)==i
                    check(dict(zip(FIELDS,vals,strict=True)),predict(map(int,digits)))
                    totals['grid_'+code]+=1
            assert totals['grid_'+code]==5**len(qs)
    return dict(passed=totals,tolerance=TOL,maxAbsoluteError=errors)


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Enable assertions')
    print(json.dumps(verify(Path(sys.argv[1]),Path(sys.argv[2]),'--grid' in sys.argv),indent=2))

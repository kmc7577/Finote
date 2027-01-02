"""Recompute financial expectations from separate Python statement and valuation arithmetic."""
from pathlib import Path
import collections,json,sys
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'q4verify'))
from verify import build,load_latest,close,TOL
engine=HERE.parents[1]/'landing/public/engine'
catalog=json.loads((engine.parents[1]/'lib/active-catalog.json').read_bytes())
latest=load_latest(engine)
candidates,results=(json.loads(Path(p).read_bytes()) for p in sys.argv[1:3])
rates={(c['code'],c['id'],i):c[k] for c in candidates if c['status']=='candidate'
       for i,k in zip((3,4) if c['direction']=='up' else (1,0),('smallPct','largePct'))}
models={}
counts=collections.Counter()
for r in results:
    code=r['code']
    if code not in models:
        study=json.loads((engine/'studies'/(code+'-'+catalog[code]['digest']+'.json')).read_bytes())
        models[code]=(build(engine,study,latest),{q['id']:q for q in study['questions']})
    oracle,qs=models[code]
    i=r['index']
    assert rates.pop((code,r['id'],i))==r['pct']
    for col,rate in [('base',0),('old',qs[r['id']]['calibration']['rates'][i]),('now',r['pct']/100)]:
        expected=oracle({r['id']:rate})
        for k,v in expected.items():
            assert close(v,r[col][k],TOL[k]),(code,r['id'],i,col,k,v,r[col][k])
        assert (expected['value'] is None)==bool(r[col]['blocked'])
        counts[col]+=1
    counts['valueAvailable']+=int(r['now']['value'] is not None)
assert not rates and results and __debug__
print(json.dumps(dict(companies=len(models),questions=len({r['id'] for r in results}),choices=len(results),checks=counts)))

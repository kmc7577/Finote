"""Independent statistics and existing Python financial oracle. Inputs stay private."""
import json
import math
import statistics
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'q4verify'))
from verify import build, load_latest, close, TOL, check_observations


def derive(series, stop, parts):
    h = series['horizon']
    obs = [(t, r) for t, r in series['observations'] if t <= 12 * (stop + 1)]
    # Earliest finishes first, opposite traversal to the JS implementation.
    def count(rows):
        n, prev = 0, 0
        for end, _ in rows:
            if end - prev >= h + 12:
                prev = end
                n += 1
        return n
    result = []
    for sign in [-1, 1]:
        group = [(t, r) for t, r in obs if sign * r > 0]
        if count(group) >= 3:
            lo, _, hi = statistics.quantiles([abs(r) for _,r in group],method='inclusive')
        else:
            lo = hi = 0
        if lo == hi:
            lo, _, hi = statistics.quantiles([abs(math.log(1+r)) for _,r in obs if r],method='inclusive')
            pair = [math.exp(sign*v)-1 for v in (lo,hi)]
        else:
            pair = [sign*lo,sign*hi]
        result.extend(sorted(round((1+x)**(1/parts)-1,7) for x in pair))
    return [*result[:2],0,*result[2:],0,0]


def verify(report, engine, evidence):
    assert report['profiles'] and not report['publishable']
    totals = Counter()
    max_error = Counter()
    latest = load_latest(engine)
    seen = set()
    for stage in report['result']:
        code, mode = stage['code'], stage['mode']
        assert (code, mode) not in seen
        seen.add((code, mode))
        files = list((engine/'products').glob(code+'-*.json'))
        assert len(files)==1
        base = json.loads(files[0].read_text())
        assert base['modelVersion']=='Q4.9'
        if mode=='old':
            assert stage['digest']==base['inputDigest']
        oracle = build(engine,base,latest)
        qmap = {q['id']:q for q in base['questions']}
        assert list(qmap) == [i for q in stage['questions'] for i in q['oldIds']]
        rates = {}
        for q in stage['questions']:
            orig = qmap[q['oldIds'][0]]
            assert all(qmap[i]['group']==q['group'] and qmap[i]['base_won']==q['base']
                       and qmap[i]['axis']==q['axis'] for i in q['oldIds'])
            c = orig['calibration']
            series = evidence[f"{c['series']}-{c['horizon']}-12"]
            if mode=='old':
                check_observations(c,series)
                rr=c['rates']
            else:
                parts = 1 if mode=='pilot' else c['parts']
                rr = derive(series,2025,parts)
                cuts = [rr,derive(series,2024,parts),derive(series,2023,parts)]
                spans = [(max(v)-min(v))*100 for v in zip(*cuts)]
                assert all(abs(a-b)<1e-8 for a,b in zip(spans,q['calibration']['spanPP']))
            assert rr==q['calibration']['rates']
            rates[q['id']] = rr
        ids = {c['name'] for c in stage['cases']}
        assert len(ids)==len(stage['cases'])
        assert all(f'{q}/{i}' in ids for q in rates for i in range(7))
        for row in stage['cases']:
            changes = {}
            for q in stage['questions']:
                i = row['answers'].get(q['id'],2)
                # A single combined volume multiplier replaces all three old factors.
                changes[q['oldIds'][0]] = rates[q['id']][i]
            expected = oracle(changes)
            actual = dict(row['performance'])
            if row['method']==base['recommended']:
                if row['choice']!='default':
                    p=base['peerProfile']
                    m=p['methods'][base['recommended']]
                    pool=m['values']+[m['values'][p['peers'].index(row['choice'])]]
                    expected['value']=expected['bps' if code=='005930' else 'eps']*(.4*m['own']+.6*statistics.mean(pool))
                actual['value']=row['value']
                totals['recommended_value']+=1
            for field,v in actual.items():
                assert close(v,expected[field],TOL[field]),(code,mode,row['name'],field,v,expected[field])
                max_error[field]=max(max_error[field],abs(v-expected[field]))
            for biz in row['businesses']:
                delta = biz['quantityDelta'] + biz['unitDelta'] + biz['interaction']
                assert close(delta,biz['delta'],1)
            totals['profit_and_sales']+=1
            if row['name'].split('/')[0] in rates:
                totals[mode+'_individual']+=1
    assert len(seen)==6
    return dict(totals=totals,maximum_errors=max_error)


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Enable Python assertions')
    print(json.dumps(verify(json.loads(Path(sys.argv[1]).read_text()),Path(sys.argv[2]),
                            json.loads(Path(sys.argv[3]).read_text())),indent=2))

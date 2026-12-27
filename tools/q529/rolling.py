"""Conditional magnitude checks with a one-year publication buffer, using today's archived history."""
import statistics as st
import sys
from pathlib import Path
from review import GAP, MODES, offsets, select, evaluate, sample, read, save, accept
from compare import profile, stable


def records(evidence):
    for year in range(2016, 2026):
        end = 12*(year+1)
        pending, widths = [], []
        for key, item in sorted(evidence.items()):
            h = item['horizon']
            if h not in (15,24) or not key.endswith('-12'):
                continue
            past = [(t,x) for t,x in item['observations'] if t <= end-h-12]
            target = dict(item['observations']).get(end)
            for s in (-1,1):
                d = sample(past,h,s,False)
                if not d:
                    continue
                widths.append(d['raw'][1]-d['raw'][0])
                if target and s*target > 0:
                    pending.append((key,h,s,abs(target),past,d,sample(past,h,s,True)))
        gap = st.median(widths)
        for key,h,s,x,past,d,annual in pending:
            a, b = profile(d,s,gap), profile(annual,s,gap)
            flagged = a['spread'] > .20 and a['risk'] > .10
            qs = annual if flagged and stable(a,b) == '연도별 관측 적용' else d
            before = evaluate(qs,s,h,'quartiles',gap)
            flagged = flagged and before['risk'] > .10
            if flagged:
                # Reconstruct the Q5.21 choice using only the contemporary training fold.
                candidates = [evaluate(annual,s,h,m,gap) for m in ('thirds','middle')]
                keep = [p for p in candidates if accept(before,p) == '후보'
                        and max(p['near'],p['risk']) <= .1]
                old = min(keep,key=lambda p:max(p['near'],p['risk']),default=before)
            else:
                old = before
            changes = [(t//12-1,v) for t,v in past]
            options = {m:offsets(changes,h,s,gap,m) for m in MODES}
            eligible = 'pair' in options['middle']
            if not (flagged or eligible):
                continue
            choice = select(old,options) if flagged else None
            selected = options[choice] if choice else old

            def error(p):
                if 'pair' in p:
                    return 100*min(abs(y-x) for y in p['pair'])

            yield dict(year=year,series=key,horizon=h,sign=s,lastTrainingMonth=max(t for t,_ in past),
                       observed=x,flagged=flagged,eligible=eligible,base=error(before),q521=error(old),
                       q529=error(selected),choice=choice,**{m:error(p) for m,p in options.items()})


def summarize(rows):
    if not rows:
        return {'n':0}
    summary = {name:st.mean(r[name] for r in rows) for name in ['base','q521','q529',*MODES]
               if all(r[name] is not None for r in rows)}
    return dict(n=len(rows),series=len({r['series'] for r in rows}),mean=summary,
                changed=sum(bool(r['choice']) for r in rows),
                better=sum(r['q529'] < r['q521'] for r in rows),
                worse=sum(r['q529'] > r['q521'] for r in rows))


def endpoint_test(evidence):
    # Separate stability test for the adopted series. Hold the spacing benchmark fixed.
    obs = evidence['AV31213AA-24-12']['observations']
    trace = []
    for year in range(2015,2026):
        past = [(t,v) for t,v in obs if t <= (year+1)*12]
        original = evaluate(sample(past,24,1,False),1,24,'quartiles',GAP)
        alternate = offsets([(t//12-1,v) for t,v in past],24,1,GAP,'middle')
        trace.append(dict(year=year,original=original['pair'], alternate=alternate['pair']))
    def jumps(mode):
        return [100*max(abs(x-y) for x,y in zip(a[mode],b[mode]))
                for a,b in zip(trace, trace[1:])]
    return dict(trace=trace, **{mode:dict(maxPP=max(jumps(mode)),meanPP=st.mean(jumps(mode)))
                               for mode in ('original','alternate')})


def run(out, market, reference):
    evidence = read(market)
    save(out/'endpoints.json',endpoint_test(evidence))
    rows = list(records(evidence))
    assert all(r['lastTrainingMonth'] <= (r['year']+1)*12-r['horizon']-12 for r in rows)
    flagged = [r for r in rows if r['flagged']]
    frozen = read(reference)
    assert len(flagged) == len(frozen) == 100
    for r,v in zip(flagged,frozen):
        assert all(r[k] == v[k] for k in ('year','series','observed','base'))
        assert abs(r['q521'] - (v['guarded'] if v['guarded'] is not None else v['base'])) < 1e-8
    eligible = [r for r in rows if r['eligible']]
    groups = dict(high=flagged, applicable=[r for r in flagged if r['eligible']],
                  early=[r for r in flagged if r['year']<=2020], late=[r for r in flagged if r['year']>2020],
                  spaced=[r for r in flagged if (2025-r['year'])%3==0], broad=eligible,
                  auto=[r for r in eligible if r['series']=='AV31213AA-24-12' and r['sign']==1])
    summary = {k:summarize(v) for k,v in groups.items()}
    save(out/'rolling.json', rows)
    save(out/'comparison.json', summary)
    print(summary)


if __name__ == '__main__':
    run(*map(Path,sys.argv[1:]))

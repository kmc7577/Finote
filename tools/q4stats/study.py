"""Time-ordered candidate tests. Never use revised Korean proxies as vintage truth."""
import csv
import hashlib
import json
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean
from calibration import observations, nonoverlap, quantile, widths

METHODS=['quartiles','halves','terciles','legacy']
def scores(rates,actual):
    a,b=rates[3:5] if actual>0 else (-rates[1],-rates[0])
    y=abs(actual)
    def loss(q,x):
        return (q-(1 if y<x else 0))*(y-x)
    return loss(.25,a),loss(.75,b),min(abs(a-y),abs(b-y))


def assess(series,h,method,threshold):
    fit=widths(series,h,method,threshold)
    if not fit:return None
    base=fit[0]
    disjoint=nonoverlap(series,h)
    delta=[]
    for index in range(len(disjoint)):
        trial=widths(disjoint[:index]+disjoint[index+1:],h,method,threshold)
        if trial:delta.append(max(abs(x-y) for x,y in zip(base,trial[0])))
    return dict(values=base,looMax=max(delta) if delta else None,looValid=len(delta),pooled=fit[2])


def validate(root):
    panel=json.loads((root/'vintages.json').read_text())
    grouped=defaultdict(list)
    examples=[]
    for sid,record in panel.items():
        books=record['vintages']
        for year in range(1983,2026):
            close=year*12+12
            test=books[str(close)]
            targets={int(k):v for k,v in test['values'].items()}
            for h in [15,24]:
                train=books[str(close-h)]
                levels={int(k):v for k,v in train['values'].items()}
                if max(levels,default=0)>close-h or not all(k in targets for k in [close,close-h]):continue
                measured=dict(observations(targets,h,12,3,1947)).get(close)
                if not measured:continue
                # Past changes end in December. The origin is the first vintage after the base year/TTM.
                obs=observations(levels,h,12,3,1947)
                assert max((k for k,r in obs),default=0)<=close-h
                split='validation' if year<=2012 else 'holdout'
                fold=[sid,h,year,train['release'],test['release'],measured,len(nonoverlap(obs,h))]
                for threshold in [2,3,4,5]:
                    for method in METHODS:
                        if method=='legacy':
                            rates=[-.10,-.05,0,.05,.10,0,0]
                            result=dict(values=rates,looMax=0,pooled=[])
                        else:result=assess(obs,h,method,threshold)
                        if not result:continue
                        x=scores(result['values'],measured)
                        for group in [str(h)+'_'+('up' if measured>0 else 'down'),'all']:
                            grouped[split,group,threshold,method].append((*x,result['looMax'],bool(result['pooled'])))
                        if threshold==3:
                            examples.append(fold+[method,*result['values'][:5],*x])
    with (root/'pit-folds.csv').open('w') as fp:
        w=csv.writer(fp)
        w.writerow('series horizon target train_vintage test_vintage actual train_disjoint method low low_small neutral high_small high loss25 loss75 nearest'.split())
        w.writerows(examples)
    rows=[]
    for (stage,group,threshold,method),results in sorted(grouped.items()):
        q1,q3,nearest,loo,pool=zip(*results)
        rows.append(dict(stage=stage,group=group,threshold=threshold,method=method,n=len(results),loss25=mean(q1),loss75=mean(q3),
                         pinball=mean(q1+q3),nearest=mean(nearest),p90=quantile(nearest,.90),
                         instability=mean([x for x in loo if x is not None]),poolRate=mean(pool)))
    with (root/'pit.csv').open('w') as fp:
        w=csv.DictWriter(fp,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
    for r in rows:
        if r['group']=='all' and (r['threshold']==3 or r['method']=='quartiles'):
            print(r['stage'],r['threshold'],r['method'],r['n'],*(round(r[k]*100,3) for k in ['pinball','nearest','p90','instability','poolRate']))


def robustness(root):
    evidence=json.loads((root/'evidence.json').read_text())
    rows=[]
    for key,e in evidence.items():
        h=e['horizon']
        observations=e['observations']
        disjoint=e['nonoverlap']
        for method in METHODS[:-1]:
            for lower in [2,3,4,5]:
                r=assess(observations,h,method,lower)
                if r:
                    values=r['values']
                    rows.append([key,method,lower,len(observations),len(disjoint),len(r['pooled']),*values[:5],r['looMax'],r['looValid'],min(x[1] for x in disjoint),max(x[1] for x in disjoint)])
    with (root/'sensitivity.csv').open('w') as fp:
        w=csv.writer(fp)
        w.writerow('series method min_n overlapping_n disjoint_n assumed_signs low low_small neutral high_small high max_loo_delta successful_loo min_raw max_raw'.split())
        w.writerows(rows)
if __name__=='__main__':
    root=Path(sys.argv[1])
    validate(root)
    robustness(root)

"""Compare two displayed magnitudes, conditional on direction. Not issuer forecasts."""
import json,sys,math,csv,statistics as st
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q512'))
from audit import catalog
folder=Path(sys.argv[1])
evidence=json.loads((folder/'evidence.json').read_bytes())

def spaced(rows,h):
    keep=[]
    for t,x in rows[::-1]:
        if not keep or keep[-1][0]-t>=h+12:
            keep.append((t,x))
    return keep[::-1]

def pair(rows,h,sign,annual):
    unique=spaced(rows,h)
    if len(unique)<3:return
    pool=rows if annual else unique
    side=[(t,x) for t,x in pool if x*sign>0]
    if len(spaced(side,h))>=3:
        a,_,b=st.quantiles([abs(x) for _,x in side],method='inclusive')
        if a<b:return a,b
    logs=[abs(math.log1p(x)) for _,x in pool if x]
    if len(logs)<2:return
    a,_,b=st.quantiles(logs,method='inclusive')
    if a<b:return abs(math.expm1(sign*a)),abs(math.expm1(sign*b))

def alternatives(s,l,med):
    excess=max(0,l-max(3*s,s+med))
    return {'prior':(s,l),'Q518':(min(2*s,s+excess/8),l-excess/2),
            'upperOnly':(s,l-excess/2),'cap3':(s,min(l,3*s))}

def assess(label,cases):
    print(label,len(cases))
    for m in ('prior','Q518','upperOnly','cap3'):
        errors=[min(abs(a-i) for i in pairs[m])*100 for a,pairs in cases]
        print(m,'mean median P90 (pp)',*(round(v,4) for v in
            [st.mean(errors),st.median(errors),st.quantiles(errors,n=10,method='inclusive')[-1]]),
            'changed',sum(pairs[m]!=pairs['prior'] for a,pairs in cases))

series=set()
n=0
for d in catalog('q517').values():
    for q in d['questions']:
        c=q['calibration']
        key=f"{c.get('series')}-{c['horizon']}-12"
        if key not in evidence:continue
        annual=c['version']=='Q5.1-pilot'
        record=evidence[key]
        for sign,i,j in [(-1,1,0),(1,3,4)]:
            z=pair(record['observations'],record['horizon'],sign,annual)
            if not z or max(abs(c['rates'][i]*sign-z[0]),abs(c['rates'][j]*sign-z[1]))>1e-7:break
        else:
            n+=1
            series.add((key,annual))
print('matching questions, distinct series windows',n,len(series))
cases=[]
for year in range(2016,2026):
    widths=[]
    test=[]
    for key,annual in sorted(series):
        r=evidence[key]
        h=r['horizon']
        end=12*(year+1)
        # Use only periods ending by the start of the target change.
        history=[(t,v) for t,v in r['observations'] if t<=end-h]
        actual=dict(r['observations']).get(end)
        for sign in [-1,1]:
            z=pair(history,h,sign,annual)
            if z:
                widths.append(z[1]-z[0])
                if actual and sign*actual>0:test.append((abs(actual),*z))
    med=st.median(widths)
    cases.extend((year,a,alternatives(s,l,med)) for a,s,l in test)
assess('rolling, revised market series',[(a,v) for _,a,v in cases])
assess('three year stride',[(a,v) for y,a,v in cases if (2025-y)%3==0])
# Previously frozen US release-vintage folds. Fit a benchmark only from earlier training rows.
with (folder/'pit-folds.csv').open() as f:
    folds=[r for r in csv.DictReader(f) if r['method']=='quartiles']
def bounds(r):
    return [(abs(float(r['low_small'])),abs(float(r['low']))),(float(r['high_small']),float(r['high']))]
med=st.median(l-s for r in folds if int(r['target'])<2013 for s,l in bounds(r))
test=[]
for row in folds:
    if int(row['target'])<2013:continue
    a=float(row['actual'])
    test.append((abs(a),alternatives(*bounds(row)[int(a>0)],med)))
assess('US first release 2013-25, separate benchmark',test)
for y in [2023,2024,2025]:
    m=[row for row in evidence['memory-15-12']['observations'] if row[0]<=12*(y+1)]
    print('Memory through',y,'rises',sorted(round(x*100,3) for t,x in m if x>0),
          'nonoverlap',len(spaced([(t,x) for t,x in m if x>0],15)),
          'base and scenario',alternatives(*pair(m,15,1,True),.0604693285537647))

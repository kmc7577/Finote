"""Independent order-statistic, deletion and display checks, no generator/builder imports."""
import csv,json,math,sys
from decimal import Decimal as D
from pathlib import Path
HERE=Path(__file__).parent
def read(path):return json.loads(Path(path).read_bytes())
def close(a,b):assert abs(a-b)<1e-6,(a,b)

def separated(rows,h):
    out=[]
    for y,v in sorted(rows,reverse=True):
        if not out or 12*(out[-1][0]-y)>=h+12:out.append((y,v))
    return sorted(out)

def points(panel,side,s,issuer,updated):
    h=panel['horizon']
    rows=panel['changes']
    if not issuer and not side['revised']:rows=separated(rows,h)
    signed=[(y,v) for y,v in rows if s*v>0]
    count=len(separated(signed,h))
    both=not issuer and count<3
    assert both==side['pooled']
    data=[(y,abs(math.log(1+v))) for y,v in rows if v] if both else [(y,abs(v)) for y,v in signed]
    assert len(data)==side['n']
    if side['ind'] is not None:assert side['ind']==count
    def quantile(sample,i,denom):
        v=sorted(x for _,x in sample)
        a,b=divmod(i*(len(v)-1),denom)
        result=v[a] if not b else (v[a]*(denom-b)+v[a+1]*b)/denom
        return abs(math.exp(s*result)-1) if both else result
    def levels(points,raw=False):
        den=3 if updated else 4
        a,b=(quantile(points,i,den) for i in (1,den-1))
        if raw:return a,b
        ceiling=a+max(0.0604693285537647,2*a)
        if b<=ceiling:return a,b
        return min(2*a,(8*a+b-ceiling)/8),(ceiling+b)/2
    for x,y in zip(levels(data,True),side['raw']):close(x,y)
    pair=levels(data)
    single=[levels(data[:i]+data[i+1:]) for i in range(len(data))]
    blocks=[]
    for t in range(min(data)[0]-math.ceil(h/12),max(data)[0]+1):
        left=[(y,v) for y,v in data if t>y or y-t>math.ceil(h/12)]
        if 3<=len(left)<len(data):blocks.append(levels(left))
    def risk(pairs,i):return max((abs(row[i]-pair[i]) for row in pairs),default=None)
    # Direct Q5.20 entries store a sensitivity rounded to 0.001 percentage point.
    assert abs(side['risk']-risk(single,1))<=(5.01e-6 if issuer else 1e-7)
    return [*pair,risk(single,0),risk(single,1),risk(blocks,0),risk(blocks,1)]

def audit(folder):
    old,new=(read(f'landing/lib/{version}-catalog.json') for version in ['q520','active'])
    def index(entries):
        result={}
        for code,e in entries.items():
            d=read('landing/public/engine/studies/'+code+'-'+e['digest']+'.json')
            for q in d['questions']:
                assert q['id'] not in result
                result[q['id']]=(code,d['name'],q)
        return result
    first,second=index(old),index(new)
    assert first.keys()==second.keys() and len(first)==836
    changed=set();out=[]
    for key,panel in read(HERE/'panels.json').items():
        for k,s in panel['targets']:
            i=2+s;j=i+s
            which='up' if s>0 else 'down'
            steps=[]
            for idx in [first,second]:
                code,name,q=idx[k];c=q['calibration'];side=c['review520'][which]
                edited=c['rates'][i]!=first[k][2]['calibration']['rates'][i]
                a=points(panel,side,s,k==key,edited)
                steps.append(a)
                close(s*c['rates'][i],a[0]);close(s*c['rates'][j],a[1])
            x,y=steps
            if edited:
                assert y[3]<x[3] and max(y[2:4])<=.10 and y[1]-y[0]<=x[1]-x[0]
                assert all(a<=b+1e-7 for a,b in zip(y[2:],x[2:]))
                changed.add((k,s))
            if y[5] is not None:close(y[5],side['block521'])
            out.append([code,name,k,q['question'],'상승' if s>0 else '하락','변경' if edited else '유지',side['label'],side['n'],side['ind'],
                        *[round(100*v,4) if v is not None else '비교 부족' for v in x+y],
                        side['method521'],side['finding'],side['limit'],side['source'],side['ref']])
    for k,(_,_,q) in second.items():
        for i,(a,b) in enumerate(zip(first[k][2]['calibration']['rates'],q['calibration']['rates'])):
            assert (a!=b)==((k,1 if i>2 else -1) in changed and i in (0,1,3,4))
    assert len(out)==47 and len(changed)==15
    with (folder/'comparison.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['종목코드','기업','질문 ID','질문','방향','선택지','근거','관측 건수','비중첩 같은 방향',
            *[version+' '+h for version in ['Q5.20','Q5.21'] for h in ['첫 폭 절댓값 %','큰 폭 절댓값 %','한 건 제외 첫 폭 %p','한 건 제외 큰 폭 %p','한 해 제외 첫 폭 %p','한 해 제외 큰 폭 %p']],
            '산식','별도 대조','한계','계산 자료','공시']);w.writerows(out)
    print('n, edited, issuers, >10pp single, >10pp year, insufficient year',len(out),len(changed),
          len({second[k][0] for k,s in changed}),sum(r[18]>10 for r in out),sum(r[20]>10 for r in out if isinstance(r[20],float)),sum(isinstance(r[20],str) for r in out))

def extra():
    n=0
    for k,v in read(HERE/'crosschecks.json').items():
        if 'annual' not in v:
            assert k=='q21-322000-panel-volume'
            continue
        a={int(y):D(str(x)) for y,x in v['annual'].items()}
        if not a:
            assert k=='010130-B28-8'
            c,d=[v[w] for w in ('domestic','export')]
            w=D(139117)/3477640
            rates={y:100*(w*(D(c[str(y)])/D(c[str(y-2)])-1)+(1-w)*(D(d[str(y)])/D(d[str(y-2)])-1)) for y in range(2020,2026)}
        else:rates={y:100*(a[y]-a[y-2])/a[y-2] for y in a if y-2 in a}
        assert set(str(y) for y in rates)==set(v['twoYearChangePctByEnd'])
        for y,x in rates.items():
            assert abs(x-D(str(v['twoYearChangePctByEnd'][str(y)])))<D('1e-8')
            n+=1
        assert sum(1 for z in rates.values() if z*v['sign']>0)==v['sameDirection']
        assert all(int(y)-int(x)>2 for x,y in zip(v['nonoverlapEndYears'],v['nonoverlapEndYears'][1:]))
    assert n==92
    print('2-year windows reconciled',n)

if __name__=='__main__':audit(Path(sys.argv[1]));extra()

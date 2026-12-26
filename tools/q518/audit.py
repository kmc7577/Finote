"""Compare complete, private Q5.17 and Q5.18 runs without importing the JS spacing function."""
from collections import Counter
import csv,json,math,statistics,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
def load(p):return json.loads(p.read_bytes())
def inputs(name):
    m=load(ROOT/f'landing/lib/{name}-catalog.json')
    return {code:load(ROOT/f'landing/public/engine/studies/{code}-{r["digest"]}.json') for code,r in m.items()}
def scenarios(p):
    a=load(p/'auto/scenarios.json')
    rows={(r['id'],r['index']):r for r in a}
    assert len(rows)==len(a)==5852
    return rows
def save(folder,name,rows):
    with (folder/name).open('w',encoding='utf-8-sig',newline='') as fp:csv.writer(fp).writerows(rows)
def stats(rows):
    def select(f):
        r=[x for x in rows if f(*x[2:])]
        return [len({x[0] for x in r}),len({x[1] for x in r}),len(r)]
    print('companies/questions/directions')
    print('gap >10pp and >3x',select(lambda s,l:l-s>10+1e-8 and l>3*s+1e-8))
    print('gap >20pp',select(lambda s,l:l-s>20+1e-8))
    print('>5x',select(lambda s,l:l>5*s+1e-8))
    print('near >20%',select(lambda s,l:s>20+1e-8))
    print('large >=50%',select(lambda s,l:l>=50))
    print('median,p90',*[round(statistics.quantiles([l-s for c,q,s,l in rows],n=10,method='inclusive')[i],5) for i in [4,8]])
def audit(previous,folder):
    old,new=inputs('q517'),inputs('active')
    assert old.keys()==new.keys() and len(old)==200
    a,b=scenarios(previous),scenarios(folder)
    assert set(a)==set(b)
    gap=[abs(q['calibration']['rates'][i]-q['calibration']['rates'][j]) for v in old.values() for q in v['questions'] for i,j in [(0,1),(3,4)]]
    reference=statistics.median(gap)
    labels=statistics.quantiles([abs(q['calibration']['rates'][i]) for v in old.values() for q in v['questions'] for i in [1,3]],n=10,method='inclusive')[-1]
    before=[];after=[];ids=set();changed=set();word=set();wordings=set();directions=0;responseChanges=0
    header=['기업명','종목코드','문항 ID','제품','요인','방향','작은 폭 전(%)','큰 폭 전(%)','간격 전(%p)','작은 폭 후(%)','큰 폭 후(%)','간격 후(%p)','변경','작은 보기','큰 보기','큰 보기 단독 매출 증감 전(원)','큰 보기 단독 매출 증감 후(원)','한 주 가치 증감 전(원)','한 주 가치 증감 후(원)','근거','비고','질문']
    lines=[header]
    summary=[['기업명','종목코드','실적 질문','폭 조정 문항','표현 변경 문항','조정 방향 수','최대 간격 전(%p)','최대 간격 후(%p)','적용 전 버전','적용 후 버전']]
    for c,d in old.items():
        e=new[c]
        assert d['name']==e['name'] and len(d['questions'])==len(e['questions'])
        assert {k:v for k,v in d.items() if k not in ('questions','inputDigest')}=={k:v for k,v in e.items() if k not in ('questions','inputDigest','spacingVersion')}
        local=set();words=set();steps=0;gaps=[];revised=[]
        for q,r in zip(d['questions'],e['questions']):
            key=q['id'];assert key not in ids and r['id']==key
            ids.add(key)
            u=q['calibration'];v=r['calibration']
            assert {k:x for k,x in q.items() if k not in ('calibration','choices')}=={k:x for k,x in r.items() if k not in ('calibration','choices','relativeLabels')}
            if q['choices']!=r['choices']:
                words.add(key);word.add(c);wordings.add(key)
            for i in range(7):
                first,last=a[key,i],b[key,i]
                assert first['code']==last['code']==c and first['status']==last['status']
                assert math.isclose(u['rates'][i]*100,first['pct']) and math.isclose(v['rates'][i]*100,last['pct'])
                if u['rates'][i]==v['rates'][i]:assert first==last,(key,i)
                else: responseChanges+=1
            for sign,i,j in [(-1,1,0),(1,3,4)]:
                s,l=[sign*u['rates'][k] for k in (i,j)]
                x,y=[sign*v['rates'][k] for k in (i,j)]
                # A fixed contract, delivered system or weighted split has its own economics.
                excess=0 if not u['n'] or q.get('segments') else min(l-s-reference,l-3*s)
                ex,ey=(s,l) if excess<=1e-12 else (min(2*s,s+excess*.125),l-.5*excess)
                assert math.isclose(ex,x,abs_tol=1e-13) and math.isclose(ey,y,abs_tol=1e-13),key
                assert s<=x<y<=l and round(x*100,2)<round(y*100,2)
                assert r['choices'][i].startswith('조금')==(x<labels)
                before.append([c,key,s*100,l*100]);after.append([c,key,100*x,100*y])
                gaps.append((l-s)*100);revised.append((y-x)*100)
                if x!=s:
                    assert v['spacing']['original']==u['rates']
                    changed.add(c);local.add(key);directions+=1;steps+=1
                def impact(t):
                    if t[key,j]['value'] is None:return '보류'
                    return round(t[key,j]['value']-t[key,2]['value'],2)
                note='계약·납품·혼합 방식 유지' if not u['n'] or q.get('segments') else '변화 폭이 큰 가까운 보기' if x>=labels else ''
                lines.append([d['name'],c,key,q['product'],q['driver'],'증가' if sign>0 else '감소',
                    *[round(z*100,5) for z in [sign*s,sign*l,l-s,sign*x,sign*y,y-x]],'간격 조정' if x!=s else '유지',
                    r['choices'][i],r['choices'][j],round(a[key,j]['delta']),round(b[key,j]['delta']),impact(a),impact(b),u['source'],note,q['question']])
        assert bool(local or words)==(d['inputDigest']!=e['inputDigest'])
        summary.append([d['name'],c,len(d['questions']),len(local),len(words),steps,round(max(gaps),5),round(max(revised),5),d['inputDigest'],e['inputDigest']])
    assert len(ids)==836 and len(before)==1672
    save(folder,'directions.csv',lines)
    save(folder,'companies.csv',summary)
    save(folder,'wide.csv',[header,*sorted((r for r in lines[1:] if r[11]>20),key=lambda r:-r[11])])
    print('changes',len(changed),sum(v[3] for v in summary[1:]),directions,'wording',len(word),len(wordings),'union',len(changed|word),'choices changed',responseChanges)
    stats(before);stats(after)
    for row in lines:
        if row[2] in ('005930-Q52-04','q21-011200-container-price') and row[5]=='증가':print(row[:19])
    print('unchanged combinations with no different choice',len(a)-responseChanges)
if __name__=='__main__':audit(*map(Path,sys.argv[1:]))

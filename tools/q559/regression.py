"""Q5.58 frozen numeric reference + independently reconstructed October input."""
import json,sys,csv,math
from pathlib import Path
def read(p):return json.loads(p.read_bytes())
def verify(out,prior,proof):
    if not __debug__:raise SystemExit('Assertions required')
    code='002390'
    assert proof['code']==code and proof['dates']==['20261030','20261130']
    before=proof['prior']
    both=[(x+y)/2 for x,y in zip(before,proof['october'],strict=True)]
    def ratio(v,pick):
        a,b,c,d=v
        return (.40*a+.20*(b+c+d)) if not pick else (.40*a+.30*b+.15*(c+d))
    assert read(out/'stats.json')==read(prior/'stats.json')
    assert read(out/'independent.json')==read(prior/'independent.json')
    report={}
    for name,n in [('companies',1),('bulk',1),('scenarios',49),('joint',4)]:
        rows=read(out/(name+'.json'))
        base=read(prior/(name+'.json'))
        assert len(rows)==len(base)
        count=0
        for row,old in zip(rows,base,strict=True):
            assert row['code']==old['code']
            if row['code']!=code:
                assert old==row, (row['code'],name)
                continue
            count+=1
            def compare(x,y,path=''):
                if isinstance(x,dict):
                    assert set(x)==set(y)
                    for k in x:compare(x[k],y[k],path+'/'+k)
                elif isinstance(x,list):
                    for i,(a,b) in enumerate(zip(x,y,strict=True)):compare(a,b,path+'/'+str(i))
                elif x!=y:
                    if name=='bulk' and path.startswith('/comparison/'):return
                    if name=='companies' and path=='/methods/0/reason':
                        assert row['methods'][0]['id']=='pbr' and '두 달' in x
                        return
                    assert path.endswith('/value') or (name=='bulk' and path in ('/base','/final')),path
                    pick=path in ('/example/value','/final')
                    assert math.isclose(x,y*ratio(both,pick)/ratio(before,pick),rel_tol=1e-10,abs_tol=1e-6),path
            compare(row,old)
            if name in ('scenarios','joint'):
                assert math.isclose(row['bps']*ratio(both,False),row['value'],abs_tol=1e-7)
            if name=='bulk':
                b=row['comparison']
                assert b['choice']==proof['peers'][0] and b['count']==2
                assert b['start']==proof['dates'][0] and b['end']==proof['dates'][1]
                assert [b['own'],*[p['multiple'] for p in b['peers']]]==both
                assert b['weight']==.4 and [p['weight'] for p in b['peers']]==[.3,.15,.15]
                assert [p['id'] for p in b['peers']]==proof['peers']
                assert all(b[k]==old['comparison'][k] for k in ('kind','code','key','grade','years','larger'))
                assert '두 달' in b['warning'] and '우선주' in b['warning']
                assert math.isclose(b['base'],ratio(both,False)) and math.isclose(b['value'],ratio(both,True))
                assert math.isclose(b['previous'],row['final']*b['base']/b['value'])
                assert math.isclose(b['change'],row['final']-b['previous'])
                report.update(old=old['base'],new=row['base'],chosenOld=old['final'],chosenNew=row['final'])
        assert count==n
        report[name]=count
    print('199 identical. One changed PBR, same performance forecast.',report)
    return report

def check_browser(folder,out,dest):
    ref={(r['code'],r['index']):r for r in read(out/'joint.json')}
    rows=[]
    for browser in ('webkit','chromium'):
        cases=sorted((folder/browser).glob('??????.json'))
        assert len(cases)==18 and (folder/browser/'002390.json') in cases
        for p in cases:
            c=read(p)
            assert c['code']==p.stem and c['reopened']
            result=ref[p.stem,c['choice']]
            assert c['value']==f"{math.floor(result['value']+.5):,}원"
            rows.append([browser,p.stem,c['width'],c['height'],c['questions'],c['choice'],c['value'],c['pages'],c['reopened']])
    with (dest/'web.csv').open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows([['엔진','코드','폭','높이','문항','응답번호','예상 한 주 가치','PDF쪽수','다시 열기'],*rows])
    print(len(rows),'browser cases',sum(r[-2] for r in rows),'pages')
if __name__=='__main__':
    if not __debug__:raise SystemExit('Assertions required')
    check_browser(*map(Path,sys.argv[1:]))

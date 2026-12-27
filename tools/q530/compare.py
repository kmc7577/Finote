"""Check the complete before/after mapping and retain only reviewed, derived numbers locally."""
from pathlib import Path
import csv, sys, json, math
from collections import Counter
def read(path):
    return json.loads(path.read_bytes())
def table(out,name,rows):
    with (out/(name+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows(rows)
def run(engine, previous, out):
    base=Path(__file__).parents[2]/'landing/lib'
    def load(tag):
        catalog=read(base/(tag+'-catalog.json'))
        entries={}
        for c,row in catalog.items():
            d=read(engine/'studies'/f"{c}-{row['digest']}.json")
            assert d['inputDigest']==row['digest'] and row['questions']==len(d['questions'])
            entries[c]=d
        return entries
    before,after=load('q527'),load('active')
    assert len(before)==200 and before.keys()==after.keys()
    a,b=previous/'auto',out/'auto'
    def groups(path):
        return {q['code']:q for q in read(path/'companies.json')}
    A,B=groups(a),groups(b)
    assert A.keys()==B.keys()==after.keys()
    def cases(path):
        return {(q['id'],q['index']):q for q in read(path/'scenarios.json')}
    M,N=cases(a),cases(b)
    assert len(M)==5852 and len(N)==5873 and M.keys()<=N.keys()
    general=[['코드','회사','기존 문항','새 문항','기존 공통 월말','새 공통 월말','기존 기준 가치(원)','새 기준 가치(원)','추가 주식 수 근거','주의']]
    wording=[['코드','회사','문항 ID','분류','기존 질문','새 질문','사업 기준액(원)','근거','가정','작은 상승(%)','큰 상승(%)','작은 상승의 매출 변화(원)','영업이익 변화(원)','한 주 가치 변화(원)']]
    counts=Counter()
    versions=[]
    for c,d in sorted(after.items()):
        o=before[c]
        assert d['code']==c and d['name']==o['name'] and d['cost']==o['cost']
        if o!=d:
            assert d['parent527']==o['inputDigest']
            versions.append(c)
        assert d['peerProfile']['peers']==o['peerProfile']['peers']
        for k,v in d['peerProfile']['methods'].items():
            z=o['peerProfile']['methods'][k]
            assert v['weight']==z['weight']==.4
            if (c,k)!=('004430','pbr'):
                assert all(v[f]==z[f] for f in ['dates','common','own','values'])
            else:
                assert z['common']==1 and v['common']==7
                rec=read(out/'multiples.json')
                assert all(rec[f]==v[f] for f in ['dates','own','values'])
        month=lambda x:x['peerProfile']['methods'].get(x['recommended'],{}).get('common','')
        oldval,newval=A[c]['base']['value'],B[c]['base']['value']
        assert newval>0 and (oldval!=newval)==(c in ['000890','009460','004430'])
        general.append([c,d['name'],len(o['questions']),len(d['questions']),month(o),month(d),oldval,newval,
                        ' '.join(d.get('shareReceipts',[])),d.get('shareLimit','')])
        for i,q in enumerate(d['questions']):
            k=q['id']
            if i<len(o['questions']):
                old=o['questions'][i]
                assert all(old[field]==q[field] for field in ['id','base_won','scope','product','group','axis','driver'])
                label='문안' if old['question']!=q['question'] else '보정' if old['calibration']!=q['calibration'] else '유지'
                for n in range(7):
                    r,s=M[k,n],N[k,n]
                    if label!='보정' or n not in (3,4):
                        for key in ['salesWon','opWon','netWon','parentWon','pct']:
                            assert r[key]==s[key],(k,n,key)
                        if c=='000890':
                            for result,ordinary,preferred in [(r,27431467,5102),(s,27328490,5029)]:
                                assert math.isclose(result['commonWon'],result['parentWon']*ordinary/(ordinary+preferred),abs_tol=.01)
                                assert math.isclose(result['eps'],result['parentWon']/(ordinary+preferred),abs_tol=.001)
                        else:
                            assert r['commonWon']==s['commonWon']
                        if c not in ('000890','009460','004430'):
                            assert math.isclose(r['value'],s['value'],abs_tol=1e-7),(k,n)
            else:
                old={}
                label='신규'
                assert all((k,n) not in M for n in range(7))
            counts[label]+=1
            hold,up=N[k,2],N[k,3]
            diff=lambda name:up[name]-hold[name]
            if abs(diff('value'))<1: counts['1원 미만']+=1
            if math.floor(up['value']+.5)==math.floor(hold['value']+.5):counts['원 표시 동일']+=1
            if diff('opWon')*diff('salesWon')<0:counts['매출과 이익 반대']+=1
            if label=='신규':
                assert math.isclose(q['base_won']*up['pct']/100,diff('salesWon'),abs_tol=1)
                assert math.isclose(diff('opWon'),diff('salesWon')*hold['opWon']/hold['salesWon'],abs_tol=1)
            wording.append([c,d['name'],k,label,old.get('question',''),q['question'],q['base_won'],q['source'],q['calibration']['grade'],up['pct'],N[k,4]['pct'],diff('salesWon'),diff('opWon'),diff('value')])
    assert len(versions)==53 and [counts[k] for k in ('유지','문안','보정','신규')]==[790,43,3,3]
    table(out,'companies',general)
    table(out,'changes',wording)
    print(dict(counts))
    for row in general:
        if row[8] or row[4]!=row[5]:print(*row[:9])
    for row in wording:
        if row[3]=='신규':print(row[0],row[9:])
if __name__=='__main__':
    run(*map(Path,sys.argv[1:]))

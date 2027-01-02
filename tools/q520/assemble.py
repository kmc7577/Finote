"""Join checked citations to signed Q5.19 directions. No new observation crosses scopes."""
from research import ROOT, read, save, sample, profile
import csv,sys,re
from pathlib import Path
from collections import Counter
out,prior=map(Path,sys.argv[1:])
rows=read(out/'candidates.json')
lookup=read(out/'filings/evidence.json')+read(out/'evidence/evidence.json')
checks={(x['id'],x['sign']):x for x in lookup}
assert len(checks)==len(lookup)==91
power=read(out/'filings/kepco.json')
cat=read(ROOT/'landing/lib/q519-catalog.json')
qmap={q['id']:q for c,m in cat.items() for q in read(out/'previous/engine/studies'/f"{c}-{m['digest']}.json")['questions']}
with (prior/'wide-review.csv').open(encoding='utf-8-sig') as f:
    hist={(v[3],1 if v[5]=='상승' else -1):v for v in list(csv.reader(f))[1:]}
data={}
edits=read(out/'copy/patches.json')
for x in rows:
    k,s=x['id'],x['sign']
    proof=checks[k,s]
    assert proof['code']==x['code']
    q=qmap[k]; c=q['calibration']; m=hist.get((k,s))
    issuer='series' not in x
    old=x['before']
    if issuer:
        raw=c.get('spacing',{}).get('original',c['rates'])
        old.update(raw=[abs(raw[2+s*j]) for j in (1,2)],pooled=m[12]=='예',n=int(m[10 if m[12]=='예' else 11]),ind=None)
    basis=x['source']
    origin=c['fallback'] if m and m[-1]=='시장 대체' else c
    label=origin.get('label') or origin['why'].split('.')[0]
    if x['why']=='연도별 관측 적용':
        result=x['candidate']
    elif k in power['series']:
        years=power['series'][k]['values']
        whole=[(12*(int(t)+1),v/years[str(int(t)-2)]-1) for t,v in years.items() if str(int(t)-2) in years]
        result=profile(sample(whole,24,s,True),s,.0604693285537647)
        assert len(whole)==20 and s==1 and result['risk']<old['risk']
        basis='한국전력통계 2004~2024 · DART 20260317000686 용도별 판매단가'
        label='한국전력 '+power['series'][k]['label']+' 평균 판매단가'
        x['why']='용도별 판매단가 2004~2025년'
    else:result=old
    if k=='q21-322000-panel-price':label='태양광 모듈 시세(와트당 달러)'
    if k=='004430-Q04':label='송원산업 기능성화학제품 평균 가격'
    if k=='014830-B28-4':label='유니드 본사 가성칼륨 환산 가격'
    if k=='005930-Q52-04':label='국내 D램·플래시 수출 가격을 절반씩 섞은 값'
    if k=='005930-Q52-03':label='국내 집적회로 수출 물량'
    label=re.sub(r'( 지표에서 |의 |에서 )?\d+개월.*|의 2년 변화.*| 변화를 참고.*| 변화 폭을 참고.*','',label)
    label={'273640-q515-low-volume':'저전압 제품 매출과 스위치 가격으로 추정한 판매량',
           '357550-dental-volume':'치과용 두 소재의 판매 무게 합계','010130-B28-8':'본사 은 판매가격(2025년 내수·수출 비중)',
           '080220-Q02':'낸드와 D램 가격을 섞은 지표'}.get(k,label)
    label=label.replace('DRAM','D램').replace('측정및분석기기','측정·분석 기기').replace('비누및화장품','비누·화장품').replace('인쇄회로기판및실장기판','인쇄회로기판·실장기판').replace('반도체제조용기계','반도체 제조 장비')
    ref=' · '.join(re.findall(r'\d{14}',proof['source'])[:2])
    isMarket=not issuer or k in ('q21-322000-panel-price','080220-Q02')
    row=dict(old=x['current'],horizon=x['horizon'],revised=result!=old,market=isMarket,
             raw=result['raw'],was=old['risk'],risk=result['risk'],n=result['n'],ind=result['ind'],pooled=result['pooled'],
             label=label,source=basis,ref=ref,limit=proof['limit'],finding=proof['finding'])
    data.setdefault(k,{})['up' if s==1 else 'down']=row
    x.update(proof=proof,final=row,question=edits.get(k,q)['question'])
assert len(data)==86 and len(edits)==90
save(out/'dossier.json',rows)
for filename,obj in [('basis',data),('edits',edits)]:
    save(ROOT/f'tools/q520/{filename}.json',obj)
print(Counter(x['why'] for x in rows))
print(Counter(x['proof']['kind'] for x in rows if x['target']))
for x in rows:
    a=x['final']
    if a['revised'] and a['risk']>.1:print('check',x['id'],a['risk'])
print(*sorted(set(x['final']['label'] for x in rows)),sep='\n')

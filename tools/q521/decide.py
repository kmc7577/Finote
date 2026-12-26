"""Generate the next version without editing historical calibrations. Run after panels.py."""
from compare import ROOT,read,save,accept,sample,evaluate,independent,GAP
from pathlib import Path
import sys,math
from collections import Counter
src=Path(__file__).parent

def one(key,p,k,s,b):
    h=p['horizon']
    rows=[((y+1)*12,x) for y,x in p['changes']]
    market=key!=k
    if market:
        d=sample(rows,h,s,b['revised'])
        full=sample(rows,h,s,True)
    else:
        pts=[(t,abs(x)) for t,x in rows if s*x>0]
        assert not b['pooled']
        d=full=dict(n=len(pts),ind=len(independent(pts,h)),years=[t//12-1 for t,x in pts],values=[x for t,x in pts],pooled=False)
    old=evaluate(d,s,h,'quartiles',GAP)
    assert all(abs(a-v)<1e-6 for a,v in zip(b['raw'],old['raw'])),k
    assert abs(old['risk']-b['risk'])<1e-5 and b['n']==old['n'],(k,old['risk'],b['risk'])
    options={m:evaluate(full,s,h,m,GAP) for m in ('thirds','middle')}
    # Stability, not forecasting. No claim of better historical accuracy.
    # Both options must be within the original 10pp deletion threshold.
    eligible=[m for m,r in options.items() if accept(old,r)=='후보' and max(r['risk'],r['near'])<=.10]
    aux=read(src/'additional.json').get(k,{})
    # A known conflict with issuer scope takes precedence over a stable proxy.
    if aux.get('conflict'):eligible=[]
    choice=min(eligible,key=lambda m:max(options[m]['risk'],options[m]['near']),default=None)
    use=options[choice] if choice else old
    where={'thirds':'세 등분하는 두 지점','middle':'20·30·40% 지점의 평균과 60·70·80% 지점의 평균',None:'25%와 75% 지점'}
    method=('오르내린' if use['mixed'] else '오른' if s>0 else '내린')+' 폭을 작은 순서로 놓고 '+where[choice]+'을 골랐어요.'
    if max(abs(a-v) for a,v in zip(use['raw'],use['pair']))>1e-7:method+=' 두 보기의 간격이 넓어 조금 좁혔어요.'
    if use['mixed']:method='오르내린 비율을 로그로 바꿔 크기를 비교한 뒤, 25%와 75% 지점을 이 방향의 변화율로 되돌렸어요.'+(' 두 보기의 간격이 넓어 조금 좁혔어요.' if '간격' in method else '')
    note=('어느 해를 빼느냐에 따라 폭이 크게 달라져요.' if (use['block'] or 0)>.1 else '비교할 시기가 적어 폭이 달라질 수 있어요.')
    if choice:note='한 건의 영향은 줄였어요. '+note
    out=dict(expected=old['pair'],method521=method,note521=aux.get('note',note),ind=use['ind'])
    if use['block'] is not None:out['block521']=use['block']
    if choice:
        out.update(raw=use['raw'],n=use['n'],risk=use['risk'],revised=True,pooled=False)
    if aux.get('finding'):
        out.update(finding=aux['finding'],limit=aux['limit'],ref=aux['ref'])
    return out,dict(before=old,after=use,choice=choice,alternatives=options,checks={m:accept(old,v) for m,v in options.items()},scopeConflict=bool(aux.get('conflict')))

if __name__=='__main__':
    prior=read(ROOT/'tools/q520/basis.json')
    decisions={};log={}
    for key,p in read(src/'panels.json').items():
        for k,s in p['targets']:
            side='up' if s==1 else 'down'
            row,detail=one(key,p,k,s,prior[k][side])
            decisions.setdefault(k,{})[side]=row
            log[k+':'+side]=detail
    assert len(decisions)==46 and len(log)==47
    print(Counter(v['choice'] for v in log.values()))
    save(src/'decisions.json',decisions)
    save(Path(sys.argv[1])/'sensitivity.json',log)

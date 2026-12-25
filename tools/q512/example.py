"""Independent JYP example with mixed decisions and the first comparison company."""
import math, sys
from pathlib import Path
from audit import catalog, ROOT
sys.path.insert(0,str(ROOT/'tools/q4verify'))
from verify import build, load_latest

def example():
    engine=ROOT/'landing/public/engine'
    d=catalog('active')['035900']
    qs=d['questions']
    estimate=build(engine,d,load_latest(engine))
    a,b,s=qs[-3:]
    assert [q['group'] for q in (a,b,s)]==['음반','음반','음원']
    assert d['recommended']=='per'
    multiples=d['peerProfile']['methods']['per']
    first,*rest=multiples['values']
    # The picked peer has two shares, the others one each, within the peer allocation.
    multiple=.4*multiples['own']+.6*(2*first+sum(rest))/(2+len(rest))
    q,p,m=(x['calibration']['rates'][i] for x,i in ((a,3),(b,4),(s,1)))
    forecast=estimate({a['id']:q,b['id']:p,s['id']:m})
    reset=estimate({b['id']:p,s['id']:m})
    amount=206574192722
    sales=amount*(q+p+q*p)
    assert math.isclose(forecast['salesWon']-estimate({})['salesWon'],sales+51319000743*m,abs_tol=1)
    assert math.isclose(forecast['opWon']-reset['opWon'],amount*q*(1+p)*84928504/257893193,abs_tol=1)
    print('앨범 수량 / 가격 / 교차 / 합계 (억 원)',*[round(amount*r/1e8,3) for r in [q,p,q*p,q+p+q*p]])
    print('영업이익 (억 원)',sales*84928504/257893193/1e8)
    values=[round(x['eps']*multiple) for x in (forecast,reset)]
    assert values==[169561,166741],values
    print('예상 한 주 가치 / 수량만 유지 (원)',*values)

if __name__=='__main__':
    example()

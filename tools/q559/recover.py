"""Reconstruct the 2026-10 HanDok comparison without using the November filing for October."""
import json, gzip, re, sys, csv, math, hashlib, sqlite3
from statistics import median
from pathlib import Path
from fractions import Fraction
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'market'))
from reconcile import share_table

def db(path):
    return sqlite3.connect(path.resolve().as_uri()+'?mode=ro&immutable=1',uri=True)
def read(path):
    return json.loads(path.read_bytes())

def run(root,docs,out):
    path=root/'naru-market-private'
    prices=db(path/'stock-range/stock-range.sqlite')
    state=db(root/'naru-q327/collector/final/full-batch.sqlite')
    snapshot=json.loads(state.execute("SELECT content FROM current_state WHERE id=1").fetchone()[0])
    peers=['249420','001060','003850']
    members=['002390',*peers]
    series={c:dict(snapshot['series'][c]['pbr']) for c in members}
    def dates():
        return sorted(set(snapshot['calendar']).intersection(*(set(v) for v in series.values())))
    assert dates()==['20261130']
    conversion='20260810800584'
    text=' '.join(re.sub('<[^>]+>',' ',(docs/'jwconvert.html').read_text('cp949')).split())
    for phrase in ('JW중외제약','전환주식수(주) 1,063,535','전환으로 발행할 주식수(주) 1,295,604',
                   '신주권 상장예정일 2026-10-23','효력발생일은 존속기간 만료일 다음 날인 2026년 09월 10일','자동전환'):
        assert phrase in text,phrase
    half='20260814004216'
    terms=''.join(re.sub('<[^>]+>',' ',(docs/'jw.html').read_text()).split())
    assert '68,917,068,000' in terms and '1,063,535' in terms and '잔여재산분배' in terms
    facts=read(path/'q37/facts.json')
    def shares(rc):
        f=facts[rc]
        assert f['scope']=='CFS' and not f['hybrid']
        src=path/'q37'/f['source']
        assert src.name.startswith('001060-')
        stmt=json.loads(gzip.decompress(src.read_bytes()))['list']
        accounts={z['account_nm']:int(z['thstrm_amount']) for z in stmt if z['sj_div']=='BS' and z['rcept_no']==rc and z['currency']=='KRW' and z['account_nm'] in ('자본총계','비지배지분','보통주자본금','우선주자본금')}
        assert accounts['자본총계']-accounts['비지배지분']==f['parent']>0
        x=share_table(json.loads(gzip.decompress(src.with_name(src.name.replace('CFS','S')).read_bytes()))['list'])
        assert x['receipt']==rc and x['issued']*2500==accounts['보통주자본금'] and x['preferred']*2500==accounts['우선주자본금']
        return x
    before=shares(half)
    def market(day):
        return tuple(map(int,prices.execute("select clpr,lstgStCnt,mrktTotAmt,trqu from stock_rows where basDt=? and srtnCd='001060'",(day,)).fetchone()))
    issued=before['issued']+1295604
    common=before['outstanding']+1295604
    remaining=before['preferred_outstanding']-1063535
    assert remaining==544170
    assert market('20260930')[1]==market('20261022')[1]==before['issued']
    assert market('20261023')[1]==issued
    day='20261030'
    assert max(half[:8],conversion[:8])<'20260910'<'20261023'<day
    close,listed,cap,volume=market(day)
    assert listed==issued and cap==close*issued and volume>0
    audit=read(root/'naru-q327/audit/months.json')
    month,=[v for v in audit if v[:2]==['002390','001060'] and v[3]==day]
    assert month[5]==half and month[4]=='우선주 순자산 배분 필요'
    # Preserve total parent equity on a non-cash conversion. The residual classes
    # share book equity pro rata as in the November reference. No claim on the retired class.
    parent=facts[half]['parent']
    ratio=close/(parent/(common+remaining))
    common_equity=Fraction(parent*common,common+remaining)
    control=Fraction(cap-close*(listed-common),1)/common_equity
    assert math.isclose(ratio,float(control),rel_tol=1e-13)
    assert day not in series['001060']
    series['001060'][day]=ratio
    assert dates()==[day,'20261130']
    medians=[median(series[c][t] for t in dates()) for c in members]
    assert all(v>0 and math.isfinite(v) for v in medians)
    # Third quarter is strictly a subsequent reconciliation, not an October input.
    after=shares('20261116001446')
    assert after['issued']==issued and after['outstanding']==common and after['preferred_outstanding']==remaining
    nov=market('20261130')[0]*(common+remaining)/facts['20261116001446']['parent']
    assert math.isclose(nov,series['001060']['20261130'],rel_tol=1e-12)
    profile=dict(code='002390',peers=peers,dates=dates(),before=['20261130'],own=medians[0],values=medians[1:],
                 sources=[conversion,half],prior=[series[c]['20261130'] for c in members],october=[series[c][day] for c in members])
    (out/'october.json').write_text(json.dumps(profile))
    with (out/'weights.csv').open('w',encoding='utf-8-sig',newline='') as file:
        w=csv.writer(file)
        w.writerow(['비교기업 선택','11월만 반영','10월 및 11월 반영','배수 차이(%)'])
        for pick in ['기본',*peers]:
            def blend(x):
                return .4*x[0]+.6*sum(x[i+1]*(1+(c==pick)) for i,c in enumerate(peers))/(3+(pick in peers))
            base,new=map(blend,[profile['prior'],medians])
            assert math.isclose(new,(base+blend(profile['october']))/2,rel_tol=1e-13)
            w.writerow([pick,round(base,7),round(new,7),round(100*(new/base-1),4)])
    with (out/'review480.csv').open('w',encoding='utf-8-sig',newline='') as file:
        w=csv.writer(file)
        rows=list(csv.reader((root/'q558/months.csv').read_text(encoding='utf-8-sig').splitlines()))
        assert len(rows)==481
        w.writerow(['코드','회사','방법','월말','Q5.58','Q5.59','사유'])
        for c,n,k,t,_,old,reason in rows[1:]:
            new=old
            if c=='002390':
                new=int(t in dates())
                if t==day:reason='전환 공시와 10월 23일 상장 주식 수 대조. 전환 전후 지배지분 총액 유지 가정'
                if t=='20260930':reason='법적 전환 후 신주 상장 전. 상장 주식 수 불일치'
            w.writerow([c,n,k,t,old,new,reason])
    print('Checked 480 periods. HanDok 1 -> 2. October reconstructed, November reconciled.')
if __name__=='__main__':
    if not __debug__:raise SystemExit('Assertions required')
    run(*map(Path,sys.argv[1:]))

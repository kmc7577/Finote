"""Reconcile only the pre-screened Q3.27 month ends. Never export daily market rows."""
from pathlib import Path
import hashlib, re, zipfile, csv, datetime as dt, gzip, json, math, sqlite3, sys
from statistics import median
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'market'))
from reconcile import share_table, book_ratio

def read(f):
    return json.loads(f.read_bytes())
def db(f):
    return sqlite3.connect(f.resolve().as_uri()+'?mode=ro',uri=True)
def extract(root, dest, engine):
    path=root/'naru-q313/dart'
    terms=read(root/'naru-q313/terms/191410-20260319000768.json')
    assert terms['sha']=='8d044931de659f5a43766e4bf845139f2b2936bae047ef3752ad7b9228a588ae'
    assert '내부수익율 기준 5%' in str(terms['evidence'])
    facts=read(path/'facts.json')
    stock=db(root/'naru-q313/market/stock.sqlite')
    src=root/'naru-q327'
    state=json.loads(db(src/'collector/final/full-batch.sqlite').execute('select content from current_state').fetchone()[0])
    series,days=state['series'],state['calendar']
    review=read(Path(__file__).parents[1]/'q527/notes.json')['월말']
    raw={(r[0],r[1],r[3]):r for r in read(src/'audit/months.json') if r[0] in review}
    cat=read(Path(__file__).parents[2]/'landing/lib/q527-catalog.json')
    assert len(days)==len(set(days))==60 and len(review)==9
    c,j='004430','191410'
    extra={}
    for day in days:
        if not '202603'<=day[:6]<='202608': continue
        _,_,_,_,reason,rc,period,scope,*_=raw[c,j,day]
        assert day not in series[j]['pbr'] and reason=='우선주 순자산 배분 필요'
        f=facts[rc]
        assert terms['date']<=rc[:8]<day and scope==f['scope']=='CFS' and not f['hybrid']
        source=path/f['source']
        assert source.name.startswith(j+'-') and source.name.endswith('-CFS.gz')
        bs=[z for z in json.load(gzip.open(source))['list'] if z['sj_div']=='BS' and z['rcept_no']==rc and z['currency']=='KRW']
        equity=f['parent']
        assert [int(z['thstrm_amount']) for z in bs if z['account_nm']=='지배기업의 소유주에게 귀속되는 자본']==[equity]
        a=share_table(json.load(gzip.open(str(source).replace('-CFS.gz','-S.gz')))['list'])
        assert a['receipt']==rc and 0<a['preferred_outstanding']<=a['preferred']==2153446
        price,listed,cap,vol=map(int,stock.execute('select clpr,lstgStCnt,mrktTotAmt,trqu from stock_rows where srtnCd=? and basDt=?',(j,day)).fetchone())
        assert vol>0 and listed==a['issued'] and price*listed==cap
        assert any(z['account_nm']=='자본금' and int(z['thstrm_amount'])==(listed+a['preferred'])*500 for z in bs)
        end=dt.date.fromisoformat(period+'-01')
        assert end.month in (3,6,12)
        end=end.replace(day=30 if end.month==6 else 31)
        assert end<dt.date.fromisoformat(rc[:8])
        # Same residual priority sensitivity convention as the 2026-09 statement. Not a fair value.
        years=(end-dt.date(2018,10,15)).days/365.25
        claim=4237*a['preferred_outstanding']*1.05**years
        ratio=book_ratio(day,rc,a,listed,price,equity,cap,other_claim=claim)
        assert ratio and math.isclose(ratio,price*a['outstanding']/(equity-claim))
        extra[day]=ratio
    assert len(extra)==6
    # The later amended API record was unavailable to a March or April user.
    rc='20260304000913'
    with zipfile.ZipFile(root/'naru-market-private/dart-history/originals'/f'{rc}.zip') as z:
        buf=z.read(rc+'.xml')
    assert hashlib.sha256(buf).hexdigest()=='5a31900bfd983080ecc557e6141b71b7e362ff500030c57907368130b7ddc403'
    t=['']+[' '.join(re.sub('<[^>]*>',' ',x).split()) for x in re.findall('<TABLE(?: |>).*?</TABLE>',buf.decode(),re.S)]
    assert '보통주' in t[22] and '자기주식수 - - - -' in t[22] and '유통주식수 (Ⅳ-Ⅴ) 24,000,000 - 24,000,000' in t[22]
    assert '연결 재무상태표 제 61 기 2025.12.31' in t[54] and '백만원' in t[54]
    assert '[지배기업소유주지분] 760,110' in t[51] and '자본총계 760,110' in t[55]
    latest=db(root/'naru-market-private/stock-range/stock-range.sqlite')
    own_extra={}
    for day in ['20260331','20260430']:
        assert raw[c,c,day][5]==rc and day not in series[c]['pbr']
        price,listed,cap,vol=map(int,latest.execute('select clpr,lstgStCnt,mrktTotAmt,trqu from stock_rows where srtnCd=? and basDt=?',(c,day)).fetchone())
        assert vol>0 and listed==24000000 and price*listed==cap
        own_extra[day]=cap/760110000000
        assert math.isclose(own_extra[day],price/(760110000000/24000000))
    output=[]
    for code in review:
        d=read(engine/'studies'/f"{code}-{cat[code]['digest']}.json")
        p=d['peerProfile']
        k=d['recommended']
        old=p['methods'][k]
        members=[code,*p['peers']]
        rows={b:dict(series[b][k]) for b in members}
        common=lambda: sorted(set(days).intersection(*(set(v) for v in rows.values())) & {t for t in days if code!='471820' or t>='20260630'})
        assert common()==old['dates'],code
        assert [median(v[t] for t in common()) for v in rows.values()]==[old['own'],*old['values']]
        if code==c:
            rows[j].update(extra)
            rows[c].update(own_extra)
        after=common()
        for t in days:
            missing=[b+' '+raw.get((code,b,t),[None]*4+['산출 불가'])[4] for b,v in rows.items() if t not in v]
            output.append([code,d['name'],k,t,int(t in old['dates']),int(t in after),' / '.join(missing) or ('대상 기간 밖' if t not in after else '')])
        if code==c:
            assert len(after)==7
            own,*values=[median(v[t] for t in after) for v in rows.values()]
            assert all(math.isfinite(x) and x>0 for x in (own,*values))
            result=dict(code=c,peers=p['peers'],before=old['dates'],dates=after,own=own,values=values)
    with (dest/'months.csv').open('w',encoding='utf-8-sig') as file:
        csv.writer(file).writerows([['코드','기업','방법','월말','종전','재검증','제외 사유'],*output])
    (dest/'multiples.json').write_text(json.dumps(result))
    print(len(output),'month ends',len(extra),'recovered')
if __name__=='__main__':
    extract(*map(Path,sys.argv[1:]))

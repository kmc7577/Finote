"""Cross-check private DART extracts, quarterly events and listed common counts. Read only."""
from pathlib import Path
import gzip, json, re, sqlite3, sys, zipfile

def verify(root):
    detail=root/'q37/detail'
    rows=json.loads(Path(__file__).with_name('shares.json').read_bytes())
    stock=sqlite3.connect((root/'stock-range/stock-range.sqlite').resolve().as_uri()+'?mode=ro',uri=True)
    for c,d in rows.items():
        raw=json.load(gzip.open(detail/(c+'-2026-11012-S.gz')))['list']
        by={r['se']:r for r in raw if r['se']!='비고'}
        counts={}
        for kind,r in by.items():
            assert r['rcept_no']==d['receipt']
            issued,own,out=[int(r[k].replace(',','').replace('-','0')) for k in ('istc_totqy','tesstk_co','distb_stock_co')]
            assert issued==own+out and 0<=own<=issued
            counts[kind]=(issued,own,out)
        assert counts['보통주'][:2]==(d['issued'],d['own'])
        assert counts.get('우선주',(0,0,0))[2]==d['preferred']
        assert counts['합계']==tuple(map(sum,zip(counts['보통주'],counts.get('우선주',(0,0,0)))))
        for day,added in [('20260630',0),('20260930',d['additionalCommon'])]:
            n=stock.execute('SELECT lstgStCnt FROM stock_rows WHERE srtnCd=? AND basDt=?',(c,day)).fetchone()
            assert int(n[0])==d['issued']+added
        if d.get('later'):
            rc=d['later']
            with zipfile.ZipFile(root/'q37/original'/(rc+'.zip')) as archive:
                txt=' '.join(re.sub('<[^>]*>',' ',archive.read(rc+'.xml').decode()).split())
            assert '2026년 08월 21일 전환권행사 보통주 406,189' in txt and d['additionalCommon']==406189
            assert '자기주식의 취득 (2,008,851,391)' in txt
            assert (d['issued']+406189)*2500==30849215000
        print(c,d['receipt'],d.get('later',''),counts['보통주'][2]+d['additionalCommon'],d['preferred'])
if __name__=='__main__':
    verify(Path(sys.argv[1]))

"""Rebuild reviewed price movements, never substitute production for units sold.
Arguments: FY25 archive dir, FY22 history cache, output dir. Run after build of Q5.3.
"""
from pathlib import Path
import csv, json, gzip, sys, statistics
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q4data'))
from dart_tables import read_archive, selected_sections, section_tables, compact
from public_sections import as_section,viewer_sections

# code, Q5.3 index, tables II.2 (22/25), rows (header=1), representative scope.
# Multiple rows use the median relative movement, not the sum of incomparable prices.
mapping="""000080 1 4 4 6:5 참이슬 내수
000080 3 4 4 2 테라·하이트 등 내수
000270 1 4 4 2,3,5,6 국내외 승용·RV
000270 3 4 4 4 국내 상용차
002350 1 4 4 2 타이어
003160 1 4 4 2 반도체 검사장비
003160 3 4 4 3 검사보드
004430 1 4 4 2 산업용 화학제품
004430 3 4 4 3 특수 화학제품
005160 1 2 2 2,3 내수·수출 냉연강판 CR
005180 3 4 4 2,3 바나나맛우유와 요플레
005720 1 4 4 2 자동차용 타이어
005720 3 4 4 3 튜브
009460 1 2 2 2 백판지
009470 1 4 4 2 전해콘덴서
009470 3 4 4 3 Green-Cap
011780 1 20 15 2 합성고무
011780 3 20 15 3 합성수지
012280 1 4 4 2,3 자동차 부품 내수·수출
014830 1 10 10 2 가성칼륨 등
015760 1 4 4 2 주택용 전기
015760 3 4 4 5 산업용 전기
015760 5 4 4 3 일반용 전기
021650 1 4 4 3,4,5 그릴·몰딩·엠블럼
021650 3 4 4 2 내장재 Curl-Fit 등
025820 1 4 4 2,3,4,5 동·황동 내수와 수출
026910 1 5 5 2,3,4,5 봉강 네 품목
036580 1 4 4 2,3,4 양계·양돈·축우 사료
036580 3 4 4 5 국내 돈육
044380 1 2 4 2,4 데스크톱과 모니터 내수
050110 1 4 4 2 카메라 모듈 등
063160 1 5 5 2 항생제 원료
075180 1 3 3 5 마찰재 소계
094170 1 4 4 2 자동초점·손떨림 보정 칩
098660 1 4 4 2,3 셔츠와 수트
115570 1 4 2 2:3,3:4 FLEX 내수와 수출
192820 1 4 4 2,3 코스맥스 본사 기초·색조
273640 1 4 4 2 EV Relay"""

def read(path):
    return json.loads(path.read_text())

def view(doc):
    return {t.index:[[],*[[compact(z) for z,n in row] for row in t.grid]]
            for table,h in selected_sections(doc) if '주요제품' in h.replace(' ','')
            for t in section_tables(table,h)}

def prices(archive,cache,out):
    results={}
    evidence=[]
    cat=read(Path('landing/lib/q4-catalog.json'))
    alt=read(Path('landing/lib/study-catalog.json'))
    for line in mapping.splitlines():
        k,i,p,s,rows,title=line.split(' ',5)
        ver=alt[k]['focus'] if k in alt else cat[k]
        d=read(Path('landing/out/engine')/('studies' if k in alt else 'products')/(k+'-'+ver['digest']+'.json'))
        q=d['questions'][int(i)]
        assert q['axis']=='price' and q['calibration']['horizon']==24,k
        _,rc,dt,period,_=read(cache/(k+'.json'))['filing']
        assert period=='2022-12'
        def load(post):
            return gzip.decompress((cache/'sections'/(rc+'-'+post+'.html.gz')).read_bytes())
        h,_=viewer_sections(load('index'),rc)['products']
        a=view(as_section(load('products'),h,''))[int(p)]
        rec=d['receipt']
        _,doc=read_archive(archive/(rec+'.zip'),k,rec)
        b=view(doc)[int(s)]
        series=[]
        for pair in rows.split(','):
            r=pair.split(':')
            levels=[]
            for t,n,table,year,receipt in [(a,r[0],p,2022,rc),(b,r[-1],s,2025,rec)]:
                assert int(n)<len(t),(k,n,t[-1])
                row=t[int(n)]
                if row[-1]=='-':row=row[:-1]
                vals=[float(v.replace(',','')) for v in row[-3:]][::-1]
                assert min(vals)>0
                levels.extend(vals)
                evidence.append([k,q['id'],title,receipt,table,n,' '.join(row[:-3]),year-2,*vals])
            series.append(levels)
        moves=[dict(start=str(2020+j),end=str(2022+j),rate=statistics.median(x[j+2]/x[j]-1 for x in series)) for j in range(4)]
        results[q['id']]=dict(moves=moves,why=title+' 공시 가격의 2년 변화'+('를 비교했어요.' if len(series)==1 else '에서 가운데 값을 썼어요.'),
            limit='품목 구성과 할인에 따른 차이가 있어요.'+(' 매출 비중으로 가중한 가격은 아니에요.' if len(series)>1 else ''),
            source=f'DART Ⅱ.2 {title} · {rc} 표{p} / {rec} 표{s}')
    with (out/'levels.csv').open('w',encoding='utf-8-sig') as f:
        w=csv.writer(f);w.writerow('code id scope receipt table row label first_year y0 y1 y2'.split());w.writerows(evidence)
    (out/'prices.json').write_text(json.dumps(results,ensure_ascii=False))
if __name__=='__main__':
    prices(*map(Path,sys.argv[1:]))

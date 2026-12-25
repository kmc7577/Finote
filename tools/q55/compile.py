"""Build movement assumptions from reviewed local fact panels. Research notes cannot enter here."""
import json, math, sys, statistics as st
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

# Secondary materials, high-mix or exceptional observations stay in the audit.
HOLD={
 'STUDIO_DRAGON_TV':'단편 방영분 포함 여부에 따라 연간 작품 수 변화 방향이 달라짐',
 'bok-71-3':'진단기 본체 가격과 부품 단가의 차이',
 'bokBw31111101AA_975':'선박용 엔진 전반의 수입가와 선외기 가격 구분',
 'bokBm309112_663':'집적회로 수입에 포함된 메모리와 CPU의 차이',
 'bokBv302213_1041':'해외 생산분이 국내 수출 수량에 잡히지 않음',
 'bok-10-3':'감염병 전후 항공 화물 운임의 일시적 급등락',
 'bok-132-3':'감염병 전후 항공 화물 운임의 일시적 급등락',
 'hmm-bulk':'벌크 선대 확대 전후의 중량을 같은 범위로 비교하기 어려움',
 'lgd-tv':'LCD 공장 매각으로 생산 범위 변경',
 'semi-area':'세계 웨이퍼 출하면적과 위탁가공 장수의 차이 및 재사용 조건 미확인',
 'kdfaVisitors':'여행 재개와 공항 매장 이전 전후 방문자 수 단절',
 'OECD_KOR_DDD_N02':'진통제 수요 급변과 마취제 제외',
 'OECD_KOR_DDD_J01':'감염병 시기 항균제 수요와 결핵약의 차이',
 'EU_481092':'작은 수출기저로 변동 과대',
 'EU_854470':'유럽 수입 경로와 심선 중량 영향',
 'EU_590220':'생산지 변경과 유럽향 급변',
 'EU_26112120':'정전기 보호 외 소자 다수 포함',
 'EU_26112150':'소형 범용 트랜지스터와 고출력 제품의 차이',
 'EU_28992040':'유럽 설비 판매 대수에 서로 다른 공정 혼합',
 'EU_540244':'현지 생산이 빠져 지역 편향',
 'EU_481019':'일부 인쇄지의 유럽 통관에 한정',
 'EIA_PV_Q':'미국 유통 경로 급증과 자료 시차',
 'EIA_PV_P':'회사 공시 가격 우선',
 'bok-4-1':'설계 가치와 위탁 가공료를 구분하기 어려움',
 'bok-1-4':'원료 수출보다 국내 완제약 영향이 큼',
 'bok-111-3':'LCD 광원 전용이라 발광 패널까지 대표하기 어려움',
 'bok-127-1':'온라인 콘텐츠 이용료와 아이템의 가격 정책 차이',
 'bok-141-1':'주방 제품만으로 다른 소형가전까지 대표하기 어려움',
 'bokBp31012202_972':'인버터 가격을 태양전지판에 확대 적용하기 어려움',
 'bokBv309112_941':'제어칩과 메모리 출하의 차이',
 'bokBiI11ACM_1021':'고무와 일반 플라스틱까지 포함해 적용 범위가 너무 넓음',
 'bokBv309622_853':'기타 광학기기와 맞춤 렌즈의 범위 차이',
 'bokBs24224208_1081':'나동선의 출하와 특수 가공품의 납품량 차이',
 'bokBp30111103_882':'동일 범위의 회사 공시 우선',
 'bokBp30961204_902':'검사 본체와 이송 장비의 차이',
}
ORGS={'power.larc.nasa.gov':'NASA POWER','ecos.bok.or.kr':'한국은행 ECOS','www.sec.gov':'SEC 20-F','dart.fss.or.kr':'DART',
      'kind.krx.co.kr':'KRX KIND','sdmx.oecd.org':'OECD','ec.europa.eu':'Eurostat',
      'www.hyundaimotorgroup.com':'현대차 IR','www.newswire.co.kr':'현대차 발표','www.mk.co.kr':'발표 인용',
      'lg.co.kr':'LG 발표','www.lguplus.com':'LG유플러스','www.lg.co.kr':'LG 발표',
      'kgba.or.kr':'한국골프장경영협회','www.kgba.or.kr':'한국골프장경영협회'}
def read(f):
    return json.loads(f.read_text())
def save(f,x):
    f.write_text(json.dumps(x,ensure_ascii=False,indent=1,allow_nan=False)+'\n')
def changes(row):
    panels=row['panels'] if 'panels' in row else [row['levels']]
    windows=[]
    for panel in panels:
        assert all(math.isfinite(x) and x>0 for x in panel.values()),row['id']
        if row.get('quarter'):
            def av(q):
                years=[panel.get(f'{(q-j)//4}Q{(q-j)%4+1}') for j in range(4)]
                return st.mean(years) if all(years) else None
            windows.append({y:av(y*4+3)/av(y*4-2)-1 for y in range(2011,2026) if av(y*4+3) and av(y*4-2)})
        else:
            # Avoid applying late-1990s product and customer mixes to current sales.
            z={int(k):v for k,v in panel.items() if 2010<=int(k)<=2025}
            windows.append({y:z[y]/z[y-2]-1 for y in z if y-2 in z})
    return {y:st.median(w[y] for w in windows) for y in sorted(set.intersection(*(set(w) for w in windows)))}
def pair(moves,sign):
    a=[abs(r) for r in moves.values() if r*sign>0]
    if len(a)<3 or not any(y>=2021 and r*sign>0 for y,r in moves.items()):return None
    lo,_,hi=st.quantiles(a,method='inclusive')
    if round(100*lo,2)==round(100*hi,2) or round(100*lo,2)==0 or hi>=1:return None
    return [lo,hi]
def source(r):
    refs=[]
    for s in r['sources']:
        url=urlsplit(s['url'])
        assert url.scheme=='https' and s['date'] and s['where'],s
        org=ORGS[url.hostname]
        if org=='한국은행 ECOS':
            path=url.path.split('/10/')[-1].strip('/').split('/')
            org+=' '+path[0]+'/'+('/'.join(path[4:]))
        if org=='DART':org+=' '+url.query.split('rcpNo=')[-1][:14]
        if org not in refs:refs.append(org)
    return ' · '.join(refs[:3])+(' 등' if len(refs)>3 else '')+' / '+r['id']
def run(root):
    base=read(root/'old.json')
    assert len(base)==665 and len(set(r[0] for r in base.values()))==163
    rows=[r for p in ['main.json','quarter.json','a/series.json','b/series.json','c/series.json'] for r in read(root/p)]
    assert len({r['id'] for r in rows})==len(rows)
    accepted={}; decisions=[]
    for r in sorted(rows,key=lambda v:v['kind']!='issuer'):
        for key in r['qids']:
            assert key in base,key
            code,axis,v,h,hold,old,product=base[key]
            ref=r['id']
            reason=HOLD.get(ref)
            if ref=='kr-auto-built' and code=='033240':reason='내수와 수출의 차이를 국내 생산 대수로 설명하기 어려움'
            if h!=(15 if r.get('quarter') else 24):reason='결산 기간 차이'
            if hold and not hold.startswith('방향별로'):reason=hold
            if key in accepted:reason='이미 더 가까운 근거를 선택함'
            hosts=set(urlsplit(s['url']).hostname for s in r['sources'])
            if not hosts.issubset(ORGS) and not reason:reason='기관·재사용 확인 필요 '+','.join(hosts-set(ORGS))
            m=changes(r)
            up,down=pair(m,1),pair(m,-1)
            if not reason and (not up and not down):reason='방향별 3개·최근 관측·구별 가능한 폭 중 일부 부족'
            if not reason and any(x>1 or x<-.75 for x in m.values()):reason='기저효과와 구조 변화 재검토'
            if not reason and max(m)<1e-6 and min(m)>-1e-6:reason='불변'
            if not reason:
                revised=old.copy()
                if up:revised[3:5]=up
                if down:revised[0:2]=[-down[1],-down[0]]
                if all(abs(x-y)<1e-6 for x,y in zip(old,revised)):reason='기존 수치 동일'
            if not reason:
                method=('네 분기 평균의 15개월' if h==15 else '연간 자료의 24개월')+' 변화 폭'
                if len(r.get('panels',[]))>1:method+='의 품목별 중앙값'
                method+=' 기준 25·75백분위'
                accepted[key]=dict(code=code,axis=axis,previous=v,kind=r['kind'],grade='가정',ref=ref,horizon=h,
                    n=len(m),years=list(m),up=sum(x>0 for x in m.values()),down=sum(x<0 for x in m.values()),
                    increase=up,decrease=down,method=method,why=r['reason'],limit=r['limit'],source=source(r))
            decisions.append(dict(id=key,ref=ref,code=code,status=reason or '적용',changes=m))
    used={v['ref'] for v in accepted.values()}
    sources={}
    for row in rows:
        if row['id'] not in used:continue
        entries=sources.setdefault(row['id'],[])
        for s in row['sources']:
            uri=s['url']
            if urlsplit(uri).hostname=='ecos.bok.or.kr':
                uri='https://ecos.bok.or.kr/ [표·주기·기간·항목 '+uri.split('/10/')[-1]+']'
            item=[s['where'],s['date'],uri]
            if item not in entries: entries.append(item)
    save(root/'sources.json',sources)
    save(root/'review.json',decisions)
    save(root/'selected.json',dict(sorted(accepted.items())))
    print(len({a['code'] for a in accepted.values()}),len(accepted),Counter(a['kind'] for a in accepted.values()))
    print(Counter(a['status'] for a in decisions))
if __name__=='__main__':run(Path(sys.argv[1]))

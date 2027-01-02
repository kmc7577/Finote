"""Q5.28 offline inventory of Q5.27. No network access or raw quotes/prices in output."""
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CAT = ROOT/'landing/lib/active-catalog.json'
DART = 'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='
TAB = re.compile(r'\d{3}Y\d{3}')
URL = re.compile(r"""https?://[^\s'"<>]+""")
WDI = {'IT.CEL.SETS':'ITU','IT.NET.BBND':'ITU','IS.AIR.PSGR':'ICAO',
       'IS.AIR.GOOD.MT.K1':'ICAO','IS.SHP.GOOD.TU':'UNCTAD'}
HOST = {host:family for family,hosts in {
    'dart':'dart.fss.or.kr','kind':'kind.krx.co.kr','sec':'www.sec.gov',
    'stock':'stockanalysis.com','oecd':'sdmx.oecd.org','eurostat':'ec.europa.eu',
    'nasa':'power.larc.nasa.gov','press':'www.newswire.co.kr www.mk.co.kr',
    'ir':'www.samsung.com irsvc.teletogether.com www.navercorp.com investors.koreazinc.co.kr '
         'images.samsung.com www.hyundaimotorgroup.com www.lg.co.kr lg.co.kr',
    'em':'www.wald-klimaschutz.ch'}.items() for host in hosts.split()}
INDIRECT = {'kr-auto-built':'한국자동차모빌리티산업협회', 'hkg-kr-built':'자동차 생산통계 원작성자 재확인',
            'kr-teu':'해양수산부', 'kr-handling':'해양수산부','lgu-broadband':'과학기술정보통신부 기준'}


def read(path):
    return json.loads(path.read_bytes())


def csvrows(path):
    with path.open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))


def require(condition, info):
    if not condition:
        raise ValueError(info)


def index(rows,*keys):
    result = {tuple(r[k] for k in keys):r for r in rows}
    require(len(rows)==len(result),keys)
    return result


def sha(data):
    return hashlib.sha256(data).hexdigest()


def join(values):
    return ' | '.join(dict.fromkeys(str(x) for x in values if x))


def write(path, rows):
    require(rows,path)
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def urls(value):
    return list(dict.fromkeys(URL.findall(str(value))))


def receipts(text):
    return list(dict.fromkeys(re.findall(r'(?<!\d)(?:19|20)\d{12}(?!\d)',text)))


def choose(cal,side):
    sign,i=('up',3) if side=='상승' else ('down',1)
    if sign in cal.get('review520',{}):
        return cal['review520'][sign], '방향별 검토'
    if cal.get('fallback') and (
        (cal['version'] in ('Q5.4','Q5.5','Q5.10') and cal['status'][i].startswith('이 방향'))
        or (cal['version'] in ('Q5.2-issuer','Q5.4-split') and i==1)):
        return cal['fallback'],'대체'
    return cal,'기본'


def run(engine, inputs, out, new_engine=None):
    policies=read(HERE/'rights.json')
    ec=read(HERE/'ecos.json')
    table_family={k:{'한국은행':'bok','':'unknown'}.get(m['org'],'other') for k,m in ec.items()}
    rules=policies['policies']
    review=inputs/'q527/review'
    pilot=read(review/'codes.json')
    issuers=index(csvrows(review/'issuers.csv'),'코드')
    baseline={k[0]:dict(digest=x['버전'],questions=int(x['실적'])) for k,x in issuers.items()}
    # Canonical digest of the 200 active entries in the frozen Q5.27 active-catalog.json.
    baseline_hash=sha(json.dumps(baseline,sort_keys=True).encode())
    require(baseline_hash=='0aeb8e81d7c04a218e0918503e1fab25b4156cb210747cb801213f717ba92e0c','Q5.27 기준')
    cat=read(CAT) if new_engine else baseline
    require(set(cat)==set(baseline),'기업 목록 변경')
    questions=index(csvrows(review/'questions.csv'),'문항ID')
    directions=index(csvrows(review/'directions.csv'),'문항ID','방향')
    peers=index(csvrows(review/'peers.csv'),'코드','평가법')
    legacy={r['source']:r for r in csvrows(inputs/'q49/B/sources.csv')}
    files=read(ROOT/'tools/q55/sources.json')
    papers=read(inputs/'q291/naru-q291/research-sources.json')
    compare=index(csvrows(inputs/'q520/comparison.csv'),'문항 ID','방향')
    tuned=index(csvrows(inputs/'q524/comparison.csv'),'질문 ID','방향')
    kepco=read(inputs/'q520/filings/kepco.json')['sources']
    zinc=read(inputs/'q524/research/kz.json')
    require(len(cat)==len(issuers)==200 and len(questions)==836 and len(directions)==1672
            and len(peers)==600 and len(compare)==91 and len(tuned)==47,'입력 개수')
    I,Q,D,P,R,S,L,A=[],[],[],[],[],[],[],[]
    known,used,checked=set(),set(),set()
    studies=set()
    revisions,extra,pair_edits,adjustments=set(),set(),set(),set()
    panel=[]
    def org(f,t=''):
        return (ec[t]['org'] or '작성기관 미확인') if t else rules[f][0]

    def classify(x,d,q):
        # The opposite direction may be printed in a single source string. Keep it out of the numerator.
        text=x['source'].split(' · 반대 방향')[0]
        ref=x.get('reference','')
        detail=files[ref] if ref else []
        tabs=sorted(set(TAB.findall(text)))
        u=[z[2].split(' ')[0] for z in detail if 'ecos.bok.or.kr' not in z[2]]
        tags=[table_family[t] for t in tabs]
        if ref:
            listed=set(TAB.findall(str(detail)))
            require(listed==set(tabs), (q['id'],text,listed))
        if ref in INDIRECT: tags.append('indirect')
        if 'DART' in text or text.startswith(('오리온','자화전자','에어레인','상세표','연결 수주','II.4')):
            tags.append('dart')
            ids=receipts(text) or [d['receipt']]
            u.extend(DART+k for k in ids)
            if text.startswith('오리온'):
                u.extend(z for z in urls(d) if 'dart.fss.or.kr/' in z)
        if text.startswith('한국전력통계'):
            tags.append('kepco')
            u.extend(v['url'] for v in kepco)
        if text.startswith('삼성전자 실적발표'):
            tags.append('ir')
            u.extend(urls(d))
        if text.startswith(('미 연준','미 노동통계국')):
            tags.append('fed' if text.startswith('미 연준') else 'bls')
            u.append(legacy[text]['url'])
        if text.startswith('세계은행'):
            indicator=text.split()[1]
            tags.append('wdi')
            u.append('https://data.worldbank.org/indicator/'+indicator)
        if text.startswith('OECD 한국 소비자물가'):
            link=x['provenance']['url']
            require(urlsplit(link).hostname=='sdmx.oecd.org', link)
            u.append(link)
        if text.startswith('FRED'):
            tags.append('fred')
            u.append('https://fred.stlouisfed.org/series/'+text.split()[1])
        if text.startswith(('EU 집행위','Ecosystem Marketplace')):
            family='eu' if text.startswith('EU 집행위') else 'em'
            tags.append(family)
            u.append(rules[family][-1].split()[-1])
        for z in u:
            host=urlsplit(z).hostname
            if host not in ('www.federalreserve.gov','download.bls.gov','data.worldbank.org',
                            'fred.stlouisfed.org','climate.ec.europa.eu','www.ecosystemmarketplace.com',
                            'new.kpx.or.kr','tips.energy.or.kr'):
                tags.append(HOST[host])
        require(tags,(q['id'],text))
        orgs=[org(table_family[t],t)+' · 한국은행 ECOS' for t in tabs]
        orgs.extend(org(f) for f in tags if f not in ('bok','other','unknown'))
        if ref in INDIRECT: orgs.append(INDIRECT[ref])
        if 'wdi' in tags: orgs.append(WDI[indicator])
        u.extend(ec[t]['url'] for t in tabs)
        return text,ref,join(tags),join(orgs),tabs,join(u)

    for code,entry in sorted(cat.items()):
        fn=(new_engine or engine)/'studies'/(code+'-'+entry['digest']+'.json')
        studies.add(fn.name)
        d=read(fn)
        base=issuers[code,]
        require(code==d['code'] and d['inputDigest']==entry['digest'] and
                len(d['questions'])==entry['questions'],code)
        previous=read(engine/'studies'/(code+'-'+base['버전']+'.json'))
        if d!=previous:
            require(new_engine and d['inputDigest']!=base['버전'],code)
            revisions.add(code)
        for field in ('receipt','engineReceipts','research','verifiedStatement','period','target_period'):
            if new_engine and field=='verifiedStatement' and code in ('000890','009460','083470'):
                verified=read(ROOT/'tools/q530/shares.json')[code]
                v=d[field]
                require(v['receipt']==previous[field]['receipt'] and not v.get('observedCommon') and
                        all(v[k]==verified[k] for k in ['issued','own','preferred','additionalCommon']) and
                        v['common']==v['issued']-v['own'] and v['shareSource']==DART+verified['receipt'],code)
            else:
                require(d.get(field)==previous.get(field),(code,field))
        prior={q['id']:q for q in previous['questions']}
        require(prior.keys()<={q['id'] for q in d['questions']},code)
        p=d['peerProfile']
        require(p['code']==code and previous['peerProfile']['digest']==base['비교버전'],code)
        if p!=previous['peerProfile']:
            pair_edits.add(code)
            require(new_engine and p['peers']==previous['peerProfile']['peers'],code)
        active=set()
        for method in ['per','pbr','per-normal']:
            row=peers[code,method]
            spec=p['methods'].get(method)
            dates=spec['dates'] if spec else []
            if code in pair_edits:
                require(not spec or len(dates)==spec['common']==len(set(dates)) and dates==sorted(dates),code)
                row=dict(row,표본수=len(dates),처음=dates[0] if dates else '',마지막=dates[-1] if dates else '')
            require((not spec and row['미제공']) or (spec and len(dates)==spec['common']==int(row['표본수'])
                    and dates[0]==row['처음'] and dates[-1]==row['마지막']), (code,method))
            P.append(dict(코드=code,평가법=method,기본=row['기본'],비교코드=join(p['peers']),비교기업=join(p['names']),
                          기준월=p['basisMonth'],공통월수=len(dates) if dates else '',시작=row['처음'],끝=row['마지막'],
                          스냅샷=p['snapshot'],묶음=p['digest'],배수근거='fsc | dart' if spec else '',
                          검토='공통일·자기·비교·혼합 배수 보류' if spec else row['미제공']))
        ids=d['engineReceipts']
        require(d['receipt'] in ids and all(receipts(k)==[k] for k in ids),code)
        extras=urls(d)
        families=join(HOST[urlsplit(z).hostname] for z in extras)
        shares=d.get('verifiedStatement',{}).get('shareSource','')
        sector=read(engine/'insights'/(code+'.json'))['sector']
        for q in d['questions']:
            key=q['id']
            if key not in prior:
                require(new_engine and q['source'] and d['receipt'] in q['source'],key)
                extra.add(key)
                item={'코드':code,'근거':q['source'],'접수번호':' '.join(ids)}
            else:
                item=questions[key,]
            require(item['코드']==code and item['근거']==q['source'] and item['접수번호'].split()==ids,key)
            require(set(q['researchIds'])<=set(d['research']),key)
            cal=q['calibration']
            for side in ('하락','상승'):
                x,mode=choose(cal,side)
                if key in extra:
                    row=dict(자료분류='시장 대리',비교개월=cal['horizon'],출처=x['source'])
                else:
                    row=directions[key,side]
                    require(row['채택']==mode and row['코드']==code and row['출처']==x['source'] and
                            row['출처'] in row['보고서근거'],(key,side))
                    if x.get('version529'):
                        adjustments.add((key,side))
                        require(new_engine and x['n']==len(x['years529']),(key,side))
                    else:
                        require(int(row['표본'])==x['n'],(key,side))
                text,ref,tags,names,tabs,links=classify(x,d,q)
                used.update(tabs)
                active.update(tags.split(' | '))
                ck=compare.get((key,side))
                require(bool(ck)==(mode=='방향별 검토'),(key,side))
                support=[]
                note=''
                if ck:
                    checked.add((key,side))
                    support=[DART+k for k in receipts(x['ref'])]
                    support.extend(urls(ck['확인 위치']))
                    if key in zinc: support.extend(zinc[key]['urls'])
                    if '00000000001287' in x['ref']:
                        require(any('CONT0000000000128764' in u for u in support),key)
                        note='현대차 발표 URL의 일부를 접수번호에서 제외'
                sources=join(HOST[urlsplit(z).hostname] for z in support)
                active.update(filter(None,sources.split(' | ')))
                rationale=x.get('method521') or x.get('method') or cal['method']
                if x.get('version529'): rationale=x['method521']
                if mode=='방향별 검토' and not x.get('method521'):
                    rationale='방향별 검토 원장 대조'
                D.append(dict(코드=code,기업=d['name'],문항ID=key,방향=side,채택=mode,유형=row['자료분류'],
                              기준항목=x.get('label') or x.get('why'),표본=x['n'],비교개월=row['비교개월'],
                              근거표시=text,원장참조=ref,작성자경유=names,조건키=tags,ECOS표=join(tabs),
                              원주소또는표정보=links,대조조건키=sources,별도대조=join(support),
                              보정47='해당' if (key,side) in tuned else '',비고=note,산정=rationale,
                              변경='신규' if key in extra else '보정' if (key,side) in adjustments else '',
                              안내='나루가 과거 자료를 바탕으로 정한 변화 폭이에요. 회사가 내놓은 전망은 아니에요.'))
            for which,obj in (('원설정',cal),('대체설정',cal.get('fallback'))):
                if not obj: continue
                text,ref,tags,names,tabs,links=classify(obj,d,q)
                known.update(tabs)
                active.update(tags.split(' | '))
                L.append(dict(코드=code,문항ID=key,파일내구분=which,출처=text,참조=ref,조건키=tags,ECOS표=join(tabs),원주소또는표정보=links))
            Q.append(dict(코드=code,기업=d['name'],문항ID=key,변수=q['driver'],기준기간=d['period'],전망=d['target_period'],
                          추정=q['calc'],근거위치=q['source'],기준공시=join(DART+n for n in ids),조건키='dart',
                          리서치색인=join(str(n) for n in q['researchIds']),기준안내=f"{d['name']} {d['period']} 공시를 바탕으로 나루가 정한 적용 범위예요."))
        for n in d['research']:
            r=papers[n]
            require(r['code']==code,(code,n))
            R.append(dict(코드=code,자료='Q2.9.1 색인',ID=n,발행자위치=r['broker']+' '+str(r['page'])+'쪽',발행일=r['date'],
                          관련문항=join(q['id'] for q in d['questions'] if n in q['researchIds']),
                          주소=r['url'],조건키='broker',공개='보류'))
        I.append(dict(코드=code,기업=d['name'],내부리허설=code in pilot,문항수=len(d['questions']),버전=d['inputDigest'],
                      파일해시=sha(fn.read_bytes()),기준공시=join(ids),기준기간=d['period'],추가공시=join(d.get('shareReceipts',[])),보통주자료=shares or '기업별 공시·계산 근거 확인',
                      영업이익률='501Y006' if sector else '',기준조건키='dart',배수조건키='fsc | dart' if p['methods'] else '',
                      기타조건키=join([families,join(sorted(active)),'broker' if d['research'] else '']),
                      추가링크=join(extras),공개='보류'))
    for j,r in enumerate(csvrows(inputs/'q55/research.csv')):
        require(r['수치 입력']=='없음' and all(c in cat for c in r['코드'].split(' · ')),j)
        R.append(dict(코드=r['코드'],자료='Q5.5 별도 검토',ID=j,발행자위치=r['기관·확인 위치'],발행일=r['발행일'],
                      관련문항='',주소=r['참고 링크'],조건키='broker',공개='보류'))
    require(checked==set(compare) and set(tuned)<=checked,'대조 자료')
    known.update(used)
    if new_engine:
        require(extra=={code+'-q530-volume' for code in ['039240','163280','088910']},extra)
        require(len(adjustments)==3 and len(pair_edits)==9,'신규 출처 확인 필요')
    require(len(D)==len(directions)+2*len(extra) and len({x['문항ID'] for x in Q})==836+len(extra),'문항 누락')
    for ref in sorted({r['참조'] for r in L if r['참조']}):
        for locator,stamp,url in files[ref]:
            codes=TAB.findall(url)
            kind=join(table_family[t] for t in codes) if codes else HOST[urlsplit(url).hostname]
            panel.append(dict(참조=ref,조건키=kind,위치=locator,일자원장표기=stamp,주소=url.split(' ')[0],
                              조회경로=url.partition(' [')[2].rstrip(']'),원작성추가확인=INDIRECT.get(ref,'')))
    tables=read_tables(engine)
    legacy_ec=set(TAB.findall(str(tables['ecos'])))
    require(known|legacy_ec==set(ec),'ECOS 범위')
    for k,m in ec.items():
        S.append(dict(표=k,제목=m['title'],작성기관=m['org'] or '공란',조건키=table_family[k],
                      선택방향=sum(k in x['ECOS표'] for x in D),설정수=sum(k in x['ECOS표'] for x in L),
                      공통파일=k in legacy_ec,확인일=m['checked'],공식메타데이터=m['url'],응답해시=m['sha256']))
    assets(new_engine or engine,studies,tables,A)
    matrix=[{'조건키':k,**dict(zip(policies['columns'],v,strict=True)),'확인일':policies['checked'],
             '승인자':'미지정','재검토':'외부 제공·영리 전환·자료·약관 변경 전'} for k,v in rules.items()]
    counts=Counter(f for r in D for f in r['조건키'].split(' | '))
    summary=dict(대상='Q5.30 자료 변경분 포함' if new_engine else 'Q5.27 고정본',
                 카탈로그정렬해시=sha(json.dumps(cat,sort_keys=True).encode()),교체회사수=len(revisions),
                 비교변경=sorted(pair_edits),추가문항=sorted(extra),변경보정=sorted(adjustments),기업=len(I),문항=len(Q),방향=len(D),
                 문항자료유형=Counter(r['유형'] for r in D),채택=Counter(r['채택'] for r in D),
                 고유출처표기=len({r['출처'] for r in directions.values()}|{r['근거표시'] for r in D if r['변경']=='신규'}),조건별방향중복포함=counts,
                 보정추가검토=sum(bool(r['보정47']) for r in D),
                 비교프로필=len(P),배수수록=sum(bool(r['배수근거']) for r in P),배수미수록=sum(not r['배수근거'] for r in P),
                 수록방법=Counter(r['평가법'] for r in P if r['배수근거']),
                 업종영업이익률=sum(bool(r['영업이익률']) for r in I),
                 주식수재확인=[r['코드'] for r in I if r['보통주자료'].startswith('https://stockanalysis.com')],
                 리서치=Counter(r['자료'] for r in R),ECOS표=len(ec),선택표=len(used),설정포함표=len(known),
                 공란표=[k for k,m in ec.items() if not m['org']],리허설=pilot,
                 리허설타기관={c:sorted({k for r in D if r['코드']==c for k in TAB.findall(r['ECOS표']) if table_family[k]=='other'}) for c in pilot},
                 공개승인=0,판정='외부 제공 보류')
    out.mkdir(parents=True,exist_ok=True)
    for file,rows in [('evidence',panel),('issuers',I),('questions',Q),('directions',D),('stored',L),('sources',S),
                      ('peers',P),('research',R),('assets',A),('rights',matrix)]:
        write(out/(file+'.csv'),rows)
    (out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))


def read_tables(engine):
    raw=(engine/'data/public-data.js').read_text(encoding='utf-8')
    return json.JSONDecoder().raw_decode(raw[raw.index('{'):])[0]


def assets(engine,studies,tables,rows):
    def add(part,n,terms,note):
        rows.append(dict(대상=part,건수=n,조건키=terms,점검사항=note))
    sets={x.name for x in (engine/'studies').glob('*.json')}
    add('studies 활성',len(studies),'dart | fsc','회사별 복합 조건은 issuers·directions·stored 참고')
    add('studies 비활성',len(sets-studies),'dart | fsc','이전 묶음 분리. 활성본 승인으로 갈음 불가')
    for folder in ['products','insights','overview','company']:
        add(folder,len(list((engine/folder).glob('*.*'))),'dart | bok','다른 회사·과거 버전과 업종 통계 노출 점검')
    for table in tables['kosis']['tables'].values():
        add(table['id'],len(table.get('rows',[])),'kosis','data/public-data.js 및 projection-core.js 동봉 확인')
    add('estimate.js · projection-core.js',2,'legacy','구버전 미국 업종표')
    add('company-evidence.js · finance.js',2,'ir','기업별 실적 발표·공시 링크와 사실 대조')
    add('valuation-lab.js · projection-bridge.js',2,'link','학습 출처와 링크 확인')
    add('연구·데이터 원장',1,'em | eu','tools/q4stats/special.py의 수치 배열 포함. 공개 저장소 별도 심사')
    add('Logo.dev',1,'logo','landing/lib/logo.ts 초대 모드 또는 키 없으면 첫 글자. 연결 코드 존재는 호출 증거가 아님')
    fonts=list((engine.parent/'_next/static/media').glob('*.woff2'))
    add('웹 WOFF2',len(fonts),'webfont','라이선스 메타데이터 개별 확인')
    license_text=read(engine/'report-fonts.json')['license']
    require('Finote Notes' in license_text and 'Open Font License' in license_text,'PDF 폰트')
    add('report-fonts.json',1,'pdfFont','개명 및 OFL 설명 문자열 확인. 폰트 내부 고지 일치 여부 별도 대조')


if __name__=='__main__':
    if len(sys.argv)!=4:
        raise SystemExit('inventory.py ENGINE OUTPUTS_ROOT DEST')
    run(*map(Path,sys.argv[1:]))

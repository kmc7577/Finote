"""Offline Q5.27 first rehearsal screen. Never reads user data or modifies studies."""
import csv
import json
import math
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SIDE = {1: 'down', 3: 'up'}
METHODS = set('per pbr per-normal peg ev-ebitda ev-ebit ev-sales psr dcf fcfe reverse-dcf rim ddm sotp nav pffo'.split())
# Review decisions are intentionally bound to the specific data examined.
PILOT = {
    '004370': ('342bc8f933a7b9e9', 'b095cc2873398195',
               '라면·과자 판매량과 납품가 네 가지. 구매자·빈도·봉지 수는 총량에 이미 포함. 기타 사업은 고정. 반복 판매 PER과 국내외 유통 차이 설명 시험.'),
    '014680': ('a87e6683d7d66b63', 'a4bd6741c11287f3',
               '본사 세 제품군의 물량과 가격. 별도 외부 판매 증감만 연결에 반영. 설비 자산 PBR 및 계열사 고정 설명 시험.'),
    '038680': ('42c9ed61d122d0a4', 'a2f062edbc4465e5',
               '관리 계약과 요금, 납품 수와 제품값, 설치비를 분리. 계약 현금흐름 DCF에서 말기 비중과 할인 가정 이해도 시험.'),
}
FOCUS = {
    '005930': '메모리 수출가격과 실제 구성, 스마트폰 출하·판매 정의 및 2026년 2월 이후 공통 월말 보강. 연구용 스마트폰 두 문항 자동 이관 제외.',
    '192820': '본사와 중국 두 법인의 실제 납품 수량, 내부거래 제거 및 평균 가격 구성 효과를 분리. 한국 수출로 일괄 추정하지 않기.',
    '010130': '금·은 판매 kg과 합산 수출 물량 방향 불일치. 금속별 회사 판매 실적과 가격 분리.',
    '448280': '초기 재판매 급증 구간과 현재 발급·중개 구성을 구분해 동질 기간 재계산.',
    '051380': '저장장치 판매는 내수·수출 구분 및 용량별 납품 수량 대조. 수출 물량에 연도 집중.',
    '003230': '소개는 지역 구분을 예고하나 면·스낵 질문은 통합. 문구 통일 후 미국 가공식품 생산량과 국내 소스·냉동 판매 차이 검토.',
    '271560': '국내 파이·스낵과 나머지 사업 통계 구분. 구매자·빈도·구매량을 따로 물으려면 총량을 대체할 독립 단서 확인.',
}


def load(path):
    return json.loads(path.read_bytes())


def read_csv(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def table(out, name, rows):
    with (out/(name+'.csv')).open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def save(out, name, data):
    (out/(name+'.json')).write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n', encoding='utf8')


def close(x, y, atol=1e-6):
    assert math.isclose(x, y, rel_tol=1e-11, abs_tol=atol), (x, y)


def quantify(panel, sign, decision):
    """Independent linear interpolation, using the retained Q5.21 year set."""
    after = decision['after']
    history = dict(panel['changes'])
    years = after['years']
    assert len(history) == len(panel['changes']) and len(years) == after['n']
    pooled = after['mixed']
    assert pooled or all(history[y]*sign > 0 for y in years)
    level = 1/3 if decision['choice'] == 'thirds' else 1/4
    assert decision['choice'] in (None, 'thirds')

    def pair(ends):
        vals = sorted(abs(math.log1p(history[y]) if pooled else history[y]) for y in ends)

        def at(t):
            z = t*(len(vals)-1)
            i = int(z)
            n = vals[i]+(vals[i+1]-vals[i])*(z-i)
            return abs(math.expm1(n*sign)) if pooled else n

        a, b = at(level), at(1-level)
        excess = max(0, b-a-max(2*a, .0604693285537647))
        return a+min(a, excess/8), b-excess/2

    full = pair(years)
    single = [pair([t for t in years if t != y]) for y in years]
    annual = []
    span = math.ceil(panel['horizon']/12)
    for y in range(min(years)-span, max(years)+1):
        remaining = [t for t in years if t < y or t > y+span]
        if 3 <= len(remaining) < len(years):
            annual.append((y, pair(remaining)))
    for i, (key, group) in enumerate([('near','nearBlock'), ('risk','block')]):
        close(full[i], after['pair'][i])
        close(max(abs(x[i]-full[i]) for x in single), after[key])
        if annual:
            close(max(abs(x[i]-full[i]) for y,x in annual), after[group])
        else:
            assert after[group] is None
    return max(annual, key=lambda z:abs(z[1][1]-full[1]))[0] if annual else None


def source_for(a, i):
    checked = a.get('review520',{}).get(SIDE[i])
    if checked:
        return checked, '방향별 검토', '시장 대리' if checked['market'] else '제품·회사 근거'
    fallback = a.get('fallback') and (
        (a['version'] in ['Q5.4','Q5.5','Q5.10'] and a['status'][i].startswith('이 방향'))
        or (a['version'] in ['Q5.2-issuer','Q5.4-split'] and i==1))
    u = a['fallback'] if fallback else a
    if u['version'] in ['Q5.4-split','Q5.4-mix']:
        category = '회사·시장 혼합'
    elif u['version'] in ['Q5.4','Q5.2-issuer','Q5.10','Q5.15','Q5.16'] or u.get('kind')=='issuer':
        category = '제품·회사 근거'
    elif u['source'].startswith(('상세표','연결 수주','II.4')):
        category = '계약 일정'
    else:
        category = '시장 대리'
    return u, '대체' if fallback else '기본', category


def peer_check(d, run, base, actual):
    p = d['peerProfile']
    key = d['recommended']
    assert p['code']==d['code'] and p['question'] and p['why']
    assert len(p['names']) == len(p['peers']) in (2,3)
    assert len(set(p['peers']+[p['code']])) == len(p['peers'])+1
    for method, row in p['methods'].items():
        months = [s[:6] for s in row['dates']]
        assert 0 < len(months) == row['common'] <= 60
        assert sorted(set(months))==months and months[-1]<=str(p['basisMonth'])
        assert row['own']>0 and len(row['values'])==len(p['peers']) and min(row['values'])>0
        assert row['weight']==.4 and (method!='per-normal' or row['years'] in (3,4,5))
    assert not set(p['methods']).intersection(p['missing'])
    if key not in ('pbr','per','per-normal'):
        assert not run['comparisons'] and not actual
        return None
    row = p['methods'][key]
    values = row['values']
    multiple = .4*row['own']+.6*mean(values)
    close(actual['base'], multiple)
    assert actual['count']==row['common'] and actual['key']==key
    if key in ('per','pbr'):
        close((base['eps'] if key=='per' else base['bps'])*multiple,base['value'])
    for x in run['comparisons']:
        j = x['choice']
        extra = [values[p['peers'].index(j)]] if j in p['peers'] else []
        trial = .4*row['own']+.6*mean(values+extra)
        close(trial,x['multiple'])
        close(base['value']*trial/multiple,x['value'])
    return row


def review(engine, old, archive, out):
    assert __debug__, 'Run without -O'
    out.mkdir(parents=True, exist_ok=True)
    auto = old/'auto'
    checked = json.loads(subprocess.check_output(['node', HERE/'check-reports.cjs', engine, old]))
    companies = {r['code']:r for r in load(auto/'companies.json')}
    reports = {r['code']:r for r in load(auto/'bulk.json')}
    pdf = {r['code']:r for r in map(json.loads,(auto/'pdf.jsonl').read_text().splitlines())}
    scenarios = {(r['id'],r['index']):r for r in load(auto/'scenarios.json')}
    catalog = load(ROOT/'landing/lib/active-catalog.json')
    assert len(catalog)==200 and catalog.keys()==checked.keys()==companies.keys()==reports.keys()==pdf.keys()
    old_rows = {(r['문항 ID'],r['방향']):r for r in read_csv(archive/'comparison.csv')}
    panels = {(q, 'up' if s==1 else 'down'):p for p in load(HERE.parent/'q521/panels.json').values() for q,s in p['targets']}
    revised = load(old/'sensitivity.json')
    assert len(panels)==len(revised)==47 and len(old_rows)==91
    issues, methods, questions, sides, peers, traces = [], [], [], [], [], []
    codes = []
    notes = load(HERE/'notes.json')
    counts = Counter()
    for code in sorted(catalog):
        run = checked[code]
        digest = catalog[code]['digest']
        d = load(engine/'studies'/f'{code}-{digest}.json')
        assert d['inputDigest']==run['digest']==digest and d['code']==code
        name, qs, p = d['name'],d['questions'],d['peerProfile']
        n = len(qs)
        assert len({(q['group'],q['driver_key']) for q in qs})==n==run['roundTrip']
        assert all(d['engineReceipts']) and d['intro'] and d['period'] and d['target_period']
        b = reports[code]
        browser = load(old/'browser'/f'{code}.json')
        if browser['digest']!=digest:
            browser = load(old/'final-browser'/f'{code}.json')
        assert browser['digest']==digest and browser['questions']==n and browser['ok']
        assert not pdf[code]['issues'] and not b['missing'] and b['pages']==pdf[code]['pages']
        base = companies[code]['base']
        assert base['method']==d['recommended']==b['method']
        reason = load(old/'reasons'/f'{code}.json')['reason']
        assert reason
        ms = companies[code]['methods']
        assert len(ms)==16 and {m['id'] for m in ms}==METHODS
        assert [m['id'] for m in ms if m['state']=='추천']==[base['method']]
        for m in ms:
            key = 'per' if m['id']=='peg' else m['id']
            match = p['methods'].get(key)
            methods.append(dict(코드=code,기업=name,평가법=m['id'],상태=m['state'],계산=m['ready'],원단위사용=m['usable'],
                                단위=m.get('unit'),실행값=m.get('value'),사유=reason if m['state']=='추천' else m['reason'],
                                비교월수=match and match['common'],배수누락=p['missing'].get(key)))
        sample = peer_check(d,run,base,b.get('comparison'))
        assert bool(sample)==browser['peer']
        months = sample['common'] if sample else None
        warning = sample['warning'].strip() if sample else ''
        common = dict(코드=code,기업=name)
        for key in ['pbr','per','per-normal']:
            r = p['methods'].get(key)
            peers.append(dict(**common,평가법=key,기본=key==base['method'],비교기업=' · '.join(p['names']),
                대조근거=p['why'],기준월=p['basisMonth'],표본수=r and r['common'],처음=r and r['dates'][0],
                마지막=r and r['dates'][-1],정상화연수=r and r['years'],경고=r and r['warning'],
                미제공='' if r else p['missing'].get(key,'프로필에 미수록. 계산 가능 여부는 평가 원장 참조')))
        subset = []
        for q in qs:
            qid, a = q['id'],q['calibration']
            assert q['active'] and q['source'] and q['question'] and q['scope'] and len(q['choices'])==7
            values = [scenarios[qid,i] for i in range(7)]
            assert [v['status'] for v in values]==['선택','선택','유지','선택','선택','모름','건너뛰기']
            for i,v in enumerate(values):
                close(v['pct'],a['rates'][i]*100)
                close(v['salesWon']-base['salesWon'],q['base_won']*d['scale']*a['rates'][i],.5)
                if i in (2,5,6):
                    assert v['value']==base['value']
                else:
                    assert v['value']!=base['value']
                if code in PILOT:
                    margin = (1-d['cost']['variableWon']/d['cost']['variableBaseWon']
                              if code=='014680' else d['engineOpWon']/d['engineSalesWon'])
                    close(v['opWon']-base['opWon'],q['base_won']*d['scale']*a['rates'][i]*margin,.5)
                    if sample:
                        close(v['value'],v['eps' if code=='004370' else 'bps']*b['comparison']['base'])
            questions.append(dict(**common,문항ID=qid,문항=q['question'],단서=q.get('lead'),범위=q['scope'],변수=q['driver'],
                기준액원=q['base_won']*d['scale'],근거=q['source'],접수번호=' '.join(d['engineReceipts']),
                기간=d['period'],전망=d['target_period'],비용=d['cost']['why'],방법=base['method'],
                유지매출원=base['salesWon'],유지영업이익원=base['opWon'],유지가치원=base['value'],
                소폭상승률pct=values[3]['pct'],상승매출원=values[3]['salesWon'],상승영업이익원=values[3]['opWon'],
                상승가치원=values[3]['value'],하락가치원=values[1]['value'],선택별가치원=json.dumps([x['value'] for x in values])))
            for i, side in SIDE.items():
                u, kind, category = source_for(a,i)
                label = '상승' if i==3 else '하락'
                text = run['answers'][qid][str(i)]
                assert u['source'] in text['source'], (qid,side,text)
                if kind=='대체':
                    assert '대체' in text['source'] and u['why'] in text['why']
                    assert f"{u['n']}건" in text['source'] and u['limit'] in text['source']
                prior = old_rows.get((qid,label))
                assert bool(prior) == (kind=='방향별 검토')
                result = revised.get(qid+':'+side)
                case = 'Q5.21' if result else 'Q5.20 기타' if prior else '검토 표본 밖'
                year = near = block_near = single = block = None
                changed = False
                if prior:
                    single = 100*u['risk']
                    block = float(prior['연도 제외 %p']) if prior['연도 제외 %p'] else None
                if result:
                    info = result['after']
                    changed = bool(result['choice'])
                    year = quantify(panels[qid,side],1 if i==3 else -1,result)
                    close(u['risk'],info['risk'],.0000051)
                    assert u.get('block521')==info['block']
                    block = None if info['block'] is None else 100*info['block']
                    near = 100*info['near']
                    block_near = None if info['nearBlock'] is None else 100*info['nearBlock']
                    for j,v in zip([3,4] if i==3 else [1,0],info['pair']):
                        close(abs(a['rates'][j]),v)
                subset.append(dict(**common,문항ID=qid,방향=label,자료분류=category,채택=kind,검토=case,보정교체=changed,
                    작은폭pct=values[i]['pct'],큰폭pct=values[4 if i==3 else 0]['pct'],한건큰pp=single,한건작은pp=near,
                    한해큰pp=block,한해작은pp=block_near,최대영향연도=year,연도비교부족=bool(prior and block is None),
                    표본=u['n'],비중첩=u.get('ind'),비교개월=a['horizon'],출처=u['source'],한계=u['limit'],
                    회사대조=u.get('finding'),보고서설명=text['why'],보고서근거=text['source']))
        sides.extend(subset)
        flags = []
        todo = []
        if n<4:
            flags.append('실적 3문항 이하')
            todo.append(notes['질문'][code])
        if n==4 and code not in PILOT:
            flags.append('4문항 예외 대기')
            todo.append('대표 수익원 누락과 다섯째 질문 중복 여부를 개별 심사.')
        if any((v['한건큰pp'] or 0)>10 for v in subset):
            flags.append('한 건 제외 민감')
            todo.append('동일 단위의 회사 관측을 보강하고 한 건 제외 후 양쪽 보기 재계산.')
        if any(v['보정교체'] for v in subset):
            flags.append('보정 후 연도 민감')
            todo.append('장비 수출과 부품·유지보수 매출의 시차를 회사별로 검증.')
        for wave in ('Q5.21','Q5.20 기타'):
            if any((v['한해큰pp'] or 0)>10 and v['검토']==wave for v in subset):
                flags.append(wave+' 연도 민감')
                todo.append('특정 연도와 맞닿은 구간 전체를 제외해 별도 검증. 제품 구성과 인식 시점을 확인.')
        if any(v['연도비교부족'] for v in subset):
            flags.append('연도 자료 부족')
            todo.append('연도 제외 후 동일 기간 3건 이상 남도록 별도 시계열 보강.')
        if sample and months<36:
            flags.append('월말 6개 미만' if months<6 else '월말 6~35개')
            todo.append('공통 월말과 최근 자료를 보강하고 표본 예외의 대표성 검토. 비교사 임의 제외 금지.')
        if months and months<6:
            todo.append(notes['월말'][code])
        if warning:
            flags.append('배수 경고')
            todo.append('과거 배수 차이와 기간·자본 조정 민감도 확인.')
        if d['engineOpWon']<=0:
            flags.append('영업손실')
            todo.append('비용률 유지 시와 고정비 분리 시 효과 부호 및 적자 지속 시 평가법 확인.')
        if code in FOCUS:
            todo.append(FOCUS[code])
        if code in PILOT:
            assert not flags and (digest,p['digest'])==PILOT[code][:2]
            assert all(q.get('lead') and q['base_won']>0 for q in qs)
            assert all(scenarios[q['id'],0]['value']<scenarios[q['id'],1]['value']<base['value']<
                       scenarios[q['id'],3]['value']<scenarios[q['id'],4]['value'] for q in qs)
            if code=='038680':
                f=run['inputs']
                assert f['periods']==[12,12] and f['g']==0
                rate=f['r']/100
                value=sum(v/(1+rate)**i for i,v in enumerate(f['flows'],1))+f['steady']/rate/(1+rate)**2
                close(base['value'],(value+f['cash']-f['debt']-f['preferred']-f['nci'])*1e8/f['shares'])
            codes.append(code)
            status='리허설 선정'
            todo.append(PILOT[code][2])
        elif flags:
            status='추가 검토'
        else:
            status='다음 표본 대기'
            todo.append('이번 세 경로 표본 밖. 대표 사업 적용 범위와 비용·평가 가정의 개별 검토 후 선정.')
        counts.update(flags)
        issues.append(dict(**common,실적=n,비교=int(bool(sample)),경로=n+int(bool(sample)),추천=base['method'],판정=status,
            안건=' · '.join(flags),근거와다음확인=' '.join(todo),추천이유=reason,비교월수=months,경고=warning,
            기간=d['period'],전망=d['target_period'],문항제품=' · '.join(dict.fromkeys(q['product'] for q in qs)),
            시장대리방향=sum(x['자료분류']=='시장 대리' for x in subset),대체방향=sum(x['채택']=='대체' for x in subset),
            위험문항=' / '.join(x['문항ID']+' '+x['방향'] for x in subset if x['연도비교부족'] or
                          max(x['한건큰pp'] or 0,x['한해큰pp'] or 0)>10),
            버전=digest,비교버전=p['digest'],PDF쪽수=b['pages'],추가학습링크수=len(d.get('study',{}).get('links',[])),
            권리='외부 허가 미확인'))
        if code in PILOT:
            traces.append(dict(**common,입력=digest,산식입력=run['inputs'],유지=base,
                첫문항소폭상승=scenarios[qs[0]['id'],3],가정=run['assumptions'],비교=run['comparisons']))
    assert set(notes['질문'])=={r['코드'] for r in issues if r['실적']<=3}
    assert set(notes['월말'])=={r['코드'] for r in issues if r['비교월수'] and r['비교월수']<6}
    assert len(questions)==len({x['문항ID'] for x in questions})==836
    assert len(methods)==3200 and len(sides)==1672 and sorted(PILOT)==codes
    target = [v for v in sides if v['검토']=='Q5.21']
    assert len(target)==47 and sum(v['보정교체'] for v in target)==15
    assert sum(v['한건큰pp']>10 for v in target)==32
    assert sum((v['한해큰pp'] or 0)>10 for v in target)==39
    assert sum(v['연도비교부족'] for v in target)==6
    short = [r for r in issues if r['비교월수'] and r['비교월수']<6]
    assert sorted(r['코드'] for r in short)==sorted(load(auto/'stats.json')['short'])
    series=load(old/'rolling.json')
    assert len(series)==100
    summary = dict(기업수=len(issues),실적문항=len(questions),단일선택=len(scenarios),평가조합=len(methods),
        상태=Counter(m['상태'] for m in methods),선정=Counter(i['판정'] for i in issues),
        실적문항분포=Counter(i['실적'] for i in issues),비교포함분포=Counter(i['경로'] for i in issues),
        중복포함추가안건=counts,근거분류=Counter(s['자료분류'] for s in sides),
        방향별자료=Counter(s['채택'] for s in sides),대체기업수=sum(bool(i['대체방향']) for i in issues),
        기본비교=sum(i['비교'] for i in issues),배수미제공=Counter(i['평가법'] for i in peers if i['미제공']),
        시장시험=dict(건수=len(series),지표=len(set(i['series'] for i in series)),
                     기존평균pp=mean(i['base'] for i in series),변경평균pp=mean(i['guarded'] if i['guarded'] is not None else i['base'] for i in series)))
    for key,fn in [('한건민감',lambda s:s['한건큰pp']>10),('한해민감',lambda s:(s['한해큰pp'] or 0)>10),
                   ('한해부족',lambda s:s['연도비교부족']),('보정교체',lambda s:s['보정교체'])]:
        group=[s for s in target if fn(s)]
        summary['Q521'+key]=dict(기업=len(set(i['코드'] for i in group)),문항=len(set(i['문항ID'] for i in group)),방향=len(group))
    for name, rows in [('issuers',issues),('questions',questions),('directions',sides),('sensitivity',target),
                       ('methods',methods),('peers',peers),('short-periods',short),
                       ('short-paths',[r for r in issues if r['실적']<=3]),
                       ('waiting',[r for r in issues if r['코드'] not in codes])]:
        table(out,name,rows)
    for doc in ('README.md', 'rights.md'):
        shutil.copyfile(HERE/doc,out/doc)
    save(out,'check',checked)
    save(out,'summary',summary)
    save(out,'issuers',issues)
    save(out,'cases',traces)
    save(out,'codes',codes)
    print(json.dumps(summary,ensure_ascii=False,indent=2))


if __name__=='__main__':
    if len(sys.argv)!=5:
        raise SystemExit('python -B tools/q527/review.py ENGINE Q524 Q520 OUTPUT')
    review(*map(Path,sys.argv[1:]))

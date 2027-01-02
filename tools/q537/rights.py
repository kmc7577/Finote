"""Offline Q5.37 rights inventory. Reuse Q5.32 classifications only after checking the source and version."""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools.q528.inventory import (CAT, DART, HOST, TAB, assets, choose, csvrows, index, join,
                                  read, read_tables, require, sha, urls, urlsplit, write)

BASE = Path('/workspace/outputs/q532/rights/current')
DEST = Path('/workspace/outputs/q537/rights/current')
ENGINE = ROOT / 'landing/public/engine'
NEW = '057680-q537-maintenance-price'
SCHEDULE = '094820-Y29-5'
DROPPED = {'057680-q59-expired-price', '002390-Q05'}
KIND = 'https://kind.krx.co.kr/external/2026/11/12/000184/20261112000283/11013.htm'


def run():
    def prior(name):
        return csvrows(BASE / (name + '.csv'))

    cat = read(CAT)
    issuers = prior('issuers')
    q0 = index(prior('questions'), '문항ID')
    d0 = index(prior('directions'), '문항ID', '방향')
    st0 = index(prior('stored'), '문항ID', '파일내구분')
    peers = prior('peers')
    p0 = index(peers, '코드', '평가법')
    require(len(cat) == len(issuers) == 200 and len(q0) == 839 and len(p0) == 600, '기준 원장')
    ec = read(DEST.parent / 'ecos.json')
    sources = prior('sources')
    for t in sources:
        m = ec[t['표']]
        require(t['응답해시'] == m['sha256'] and t['작성기관'] == (m['org'] or '공란'), t['표'])
        t['확인일'] = m['checked']
    questions, directions, stored, files, changed = [], [], [], set(), []
    for i in issuers:
        code = i['코드']
        meta = cat[code]
        name = code + '-' + meta['digest'] + '.json'
        files.add(name)
        raw = (ENGINE / 'studies' / name).read_bytes()
        data = json.loads(raw)
        before = (BASE.parents[1] / 'invite/out/engine/studies' / (code + '-' + i['버전'] + '.json')).read_bytes()
        require(sha(before) == i['파일해시'], code)
        old = json.loads(before)
        require(data['code'] == code and data['inputDigest'] == meta['digest']
                and len(data['questions']) == meta['questions'], code)
        for field in ('engineReceipts', 'receipt', 'research', 'peerProfile', 'verifiedStatement', 'period', 'target_period'):
            require(data.get(field) == old.get(field), (code, field))
        if sha(raw) != i['파일해시']:
            changed.append(code)
        for method in ('per', 'pbr', 'per-normal'):
            row = p0[code, method]
            profile = data['peerProfile']
            spec = profile['methods'].get(method)
            require(row['묶음'] == profile['digest'] and bool(spec) == bool(row['배수근거']), (code, method))
            if spec:
                dates = spec['dates']
                require(len(set(dates)) == len(dates) == spec['common'] == int(row['공통월수'])
                        and len(spec['values']) == len(profile['peers']), (code, method))
        iq = {q['id']: q for q in old['questions']}
        links = urls(data)
        keys = {HOST[urlsplit(u).hostname] for u in links}
        if data['research']:
            keys.add('broker')
        for q in data['questions']:
            key, cal = q['id'], q['calibration']
            if key == NEW:
                require(code == '057680' and cal['source'] == '한국은행 ECOS 404Y014/A/1999/2025/510112AA'
                        and cal['down'] == 0 and cal['up'] == cal['n'] == 5 and not ec['404Y014']['org'], key)
            elif key == SCHEDULE:
                require(cal['source'] == q['source'] and cal['source'].startswith('20261112000046 '), key)
            else:
                require(cal == iq[key]['calibration'], (key, '변화 폭 근거 변경'))
            tags, extra = 'dart', ''
            if key == SCHEDULE:
                tags, extra = 'dart | kind', join([DART + '20261112000046', KIND])
            elif 'navercorp.com/' in q['source']:
                tags, extra = 'dart | ir', join(urls(q['source']))
            keys.update(tags.split(' | '))
            questions.append(dict(코드=code, 기업=i['기업'], 문항ID=key, 변수=q['driver'], 기준기간=data['period'],
                                  전망=data['target_period'], 추정=q['calc'], 근거위치=q['source'],
                                  기준공시=join(DART + r for r in data['engineReceipts']), 추가근거=extra,
                                  조건키=tags, 리서치색인=join(map(str, q['researchIds']))))
            for side in ('하락', '상승'):
                x, mode = choose(cal, side)
                src = x['source'].split(' · 반대 방향')[0]
                if key == NEW:
                    row = dict(코드=code, 기업=i['기업'], 문항ID=key, 방향=side, 채택=mode, 유형='시장 대리',
                               기준항목=x['why'], 표본=x['n'], 비교개월=cal['horizon'], 근거표시=src, 원장참조='',
                               작성자경유='작성기관 미확인 · 한국은행 ECOS', 조건키='unknown', ECOS표='404Y014',
                               원주소또는표정보=ec['404Y014']['url'], 대조조건키='', 별도대조='', 보정47='',
                               비고=x['limit'], 산정=x['method'], 변경='신규', 안내='수리서비스 가격을 이용한 나루의 가정')
                else:
                    row = d0[key, side]
                    if key == SCHEDULE:
                        row.update(기준항목=x['why'], 근거표시=src, 원주소또는표정보=DART + '20261112000046',
                                   별도대조=KIND, 대조조건키='kind')
                    row['변경'] = '근거 변경' if q['source'] != iq[key]['source'] else ''
                require(row['근거표시'] == src and row['채택'] == mode and int(row['표본']) == x['n'], (key, side))
                keys.update(row['조건키'].split(' | '))
                keys.update(row['대조조건키'].split(' | '))
                directions.append(row)
            for part, obj in [('원설정', cal), ('대체설정', cal.get('fallback'))]:
                if not obj:
                    continue
                text = obj['source'].split(' · 반대 방향')[0]
                if key in (NEW, SCHEDULE):
                    record = dict(코드=code, 문항ID=key, 파일내구분=part, 출처=text, 참조='', 조건키=row['조건키'],
                                  ECOS표=row['ECOS표'], 원주소또는표정보=row['원주소또는표정보'])
                else:
                    record = st0[key, part]
                require(text == record['출처'], (key, part))
                keys.update(record['조건키'].split(' | '))
                stored.append(record)
        i.update(문항수=meta['questions'], 버전=meta['digest'], 파일해시=sha(raw), 기타조건키=join(sorted(keys - {'dart'})),
                 추가링크=join(links), 공개='보류')
    ids = set(index(questions, '문항ID'))
    require(ids == {k for k in q0 if k[0] not in DROPPED} | {(NEW,)} and len(ids) == 838, '문항')
    require(len(index(directions, '문항ID', '방향')) == 1676, '방향')
    for t in sources:
        t.update(선택방향=sum(t['표'] in x['ECOS표'] for x in directions),
                 설정수=sum(t['표'] in x['ECOS표'] for x in stored))
    tables = read_tables(ENGINE)
    require(set(TAB.findall(str(tables['ecos']))) == {t['표'] for t in sources if t['공통파일'] == 'True'}, '공통 통계')
    common = (ENGINE / 'projection-core.js').read_text()
    require(all(v['id'] in common for v in tables['kosis']['tables'].values()), 'KOSIS')
    bundle = []
    assets(ENGINE, files, tables, bundle)
    bundle = [r for r in bundle if r['대상'] != '웹 WOFF2']  # Only present in Next's final export.
    exposed = [r for r in peers if r['배수근거']]
    groups = Counter(k for r in directions for k in r['조건키'].split(' | '))
    counts = {k: {r['코드'] for r in directions if k in r['조건키'].split(' | ')} for k in groups}
    summary = dict(대상='Q5.37', 카탈로그정렬해시=sha(json.dumps(cat, sort_keys=True).encode()), 변경기업수=len(changed),
                   기업=len(cat), 문항=len(ids), 방향=len(directions), 삭제=sorted(DROPPED), 추가=NEW,
                   조건별방향중복포함=groups, 조건별기업중복포함={k: len(v) for k, v in counts.items()},
                   타기관또는공란기업=len(counts['other'] | counts['unknown']),
                   배수기업=len({r['코드'] for r in exposed}), 수록방법=Counter(r['평가법'] for r in exposed),
                   배수수록=len(exposed), 배수미수록=len(peers)-len(exposed),
                   공란표=[t['표'] for t in sources if t['조건키'] == 'unknown'],
                   KOSIS행=sum(len(t['rows']) for t in tables['kosis']['tables'].values()),
                   공개승인=0, 판정='외부 제공 보류')
    DEST.mkdir(exist_ok=True, parents=True)
    for name, rows in [('issuers', issuers), ('questions', questions), ('directions', directions),
                       ('stored', stored), ('sources', sources), ('peers', peers), ('assets', bundle)]:
        write(DEST / (name + '.csv'), rows)
    report = json.dumps(summary, ensure_ascii=False, indent=2)
    (DEST / 'summary.json').write_text(report + '\n')
    print(report)


if __name__ == '__main__':
    run()

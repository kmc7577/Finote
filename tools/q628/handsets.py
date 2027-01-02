"""Rebuild just two Q6.28 answers per issuer from the paired Q4 IR extracts."""
import argparse
import csv
import hashlib
import sys
from copy import deepcopy
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / 'tools/q615'))
import audit as prior

check = prior.check
ISSUERS = {'017670': '017670-mobile-buyers', '030200': '030200-Q01'}


def levels(path):
    # A row is (company, disclosure year, Q4 observation year, all handsets,
    # 5G only, non-5G). 2019–20 KT totals already include 5G. No raw rows
    # are distributed with the app. Use the table references in README.md.
    fingerprint = 'a93930b9f7480f7a921639fb801ea46a24bd9b5cc99ba34b4ef0d1c8e0a16e7d'
    check(hashlib.sha256(path.read_bytes()).hexdigest() == fingerprint, 'IR 추출본 버전')
    result = {code: {} for code in ISSUERS}
    repeated = {code: set() for code in ISSUERS}
    with path.open() as f:
        for r in csv.DictReader(f):
            c, report, y = r['code'], int(r['report']), int(r['period'])
            split = c == '030200' and y >= 2021
            check(y <= report <= y+2, r)
            check(bool(r['all']) != split and all(bool(r[k]) == split for k in ('5g','other')), r)
            n = int(r['5g'])+int(r['other']) if split else int(r['all'])
            if y in result[c]:
                repeated[c].add(y)
            check(n > 0 and result[c].setdefault(y,n) == n, (c, y, '두 보고서의 합계 불일치'))
    for c, values in result.items():
        check(sorted(values) == list(range(2018,2026)), c)
        check(repeated[c] == ({2019,2020,2022,2023,2024} if c=='017670'
                              else {2019,2022,2023,2024}), c)
    return result


def change(code, q, annual, db):
    ident = ISSUERS[code]
    sk = code == '017670'
    c = deepcopy(q['calibration'])
    check(q['id']==ident and q['axis']=='quantity' and c['horizon']==24 and c['parts']==1, ident)
    before = c['rates'].copy()
    older = prior.select(c, 'down')
    check(older['series'] == 'IT.CEL.SETS' and older['down']==0, ident)
    old = prior.fit(db, code, q, older, {}, 'down', True)
    check(old['mode']=='log' and old['same']==0 and old['used']==5 and
          all(abs(v+before[1-j]) < 1e-7 for j,v in enumerate(old['pair'])), ident)
    all_moves = prior.annual_levels(annual)
    moves = [(t,x) for t,x in all_moves if x < 0]
    dates = [t//12-1 for t,_ in moves]
    independent = prior.disjoint(moves,24)
    check(len(all_moves)==6 and dates == list(range(2021,2026 if sk else 2025)), ident)
    check(len(independent)==2 and len(moves)>=3 and dates[-1]>=2021, ident)
    low, high = raw = prior.band(moves,'quartiles',-1)
    check(0 < low < high < 1 and prior.spaced(raw)==raw, ident)
    one, year = prior.sensitivity(moves,'quartiles',-1,24)
    c['rates'][:2] = [-high, -low]
    name = 'SK텔레콤' if sk else 'KT'
    if sk:
        del c['fallback']
        c['status'][:2] = ['회사 발표 자료로 추정했어요.']*2
        c['used'] = [-1,1]
        c['why'] = '증가 폭은 SK텔레콤이 공시한 연말 이동전화 가입자 수의 2년 변화를 참고했어요.'
        c['source'] = c['source'].split(' · 반대 방향')[0]
    else:
        del c['pooled']
        c['why'] = '증가 폭은 한국 휴대전화 가입 건수의 24개월 변화를 참고했어요.'
        c['limit'] = '국내 전체의 가입 건수와 KT의 가입자 수는 다르게 움직일 수 있어요.'
    # As in Q6.21, all top-level series metadata describes the unmodified
    # increase only. review520.down overrides it for both decline answers.
    finding = ('다른 기기까지 합친 이동전화 회선은 늘어도 휴대폰 가입은 줄어든 해가 있어요.'
               if sk else '5G와 다른 휴대폰 가입을 합쳤어요. 가장 작은 감소는 0.02%에도 못 미쳤어요.')
    caveat = ('한 사람이 여러 번호를 쓸 수 있고 연말 가입 수와 연중 평균은 달라요.' if sk else
              '휴대폰 가입 수로 로밍과 알뜰폰 망 제공을 포함한 무선 서비스까지 가늠해요.')
    review = dict(version529='Q6.28',market=False,revised=True,pooled=False,n=len(moves),
                  ind=len(independent),years=dates,horizon=24,raw=list(raw),
                  risk=one[1]/100,block521=year[1]/100,old=[-before[1],-before[0]],
                  was=old['omitOnePP'][1]/100,label=name+' 휴대폰 가입 수',
                  source=name+' 2018~2025년 4분기 실적 발표 자료의 휴대폰 가입 수(Handset)',
                  ref='',finding=finding,limit=caveat,
                  method521=f'2년 전보다 줄어든 폭 {len(moves)}개를 작은 순서로 놓고 25%와 75% 지점을 골랐어요.',
                  note521=f'감소 {len(moves)}건 중 기간이 겹치지 않는 건 2건이에요. '+caveat)
    c['review520'] = {'down':review}
    return dict(id=ident,code=code,before=before,axis=q['axis'],calibration=c)


def assemble(inputs, folder, emit=False):
    annual = levels(folder/'handsets.csv')
    db = prior.load(inputs)
    study = inputs/'q574/site/q626/engine/studies'
    catalog = prior.read(folder/'q626-index.json')
    changes = {}
    for code, ident in ISSUERS.items():
        digest = catalog[code]['digest']
        data = prior.read(study/f'{code}-{digest}.json')
        check(data['inputDigest']==digest and data['code']==code, code)
        q, = [x for x in data['questions'] if x['active'] and x['id']==ident]
        changes[ident] = change(code,q,annual[code],db)
    path = HERE/'patch.json'
    if emit:
        prior.dump(path,changes)
    check(prior.read(path)==changes, 'IR 계산 대조 실패')
    return changes


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('inputs',type=Path)
    p.add_argument('folder',type=Path)
    p.add_argument('--emit', action='store_true')
    args = p.parse_args()
    for key,row in assemble(args.inputs,args.folder,args.emit).items():
        print(key, row['calibration']['rates'][:2])

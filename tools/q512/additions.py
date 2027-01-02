"""Q5.9–10. Rebuild question additions from the archived Q5.5 studies.

Usage: python -B tools/q512/additions.py <unchanged Q5.7 disclosure-mix.json> <output dir>
The resulting additions-mix.json contains complete replacement records.
"""
from copy import deepcopy
import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
root = here.parents[1]
engine = root / 'landing/out/engine/studies'
catalog = json.loads((root / 'landing/lib/q55-catalog.json').read_text())
output = Path(sys.argv[2])
codes = ('035900', '000020', '079430', '041510', '002390', '032850', '057680')
base = {k: json.loads((engine / f"{k}-{catalog[k]['digest']}.json").read_text()) for k in codes}
original = json.loads(Path(sys.argv[1]).read_text())
mix = {k: original[k] for k in codes}
patches = {k: dict(add=[], questions={}) for k in codes}
refs = {q['id']: q for d in base.values() for q in d['questions']}


def remove(label):
    rows = mix[code]['rows']
    row, = [r for r in rows if r['name'] == label]
    rows.remove(row)
    return row['amount']


def replace_row(label, new, amount):
    old = remove(label)
    assert 0 < amount < old
    mix[code]['rows'].append(dict(name=new, amount=old - amount))


def update(id_, **kwargs):
    assert id_ in {q['id'] for q in base[code]['questions']}
    patches[code]['questions'][id_] = kwargs


def business(slug, group, product, amount, source, scope, margin=None):
    assert group not in mix[code]['groups']
    mix[code]['groups'][group] = amount
    if margin:
        title, sales, op, location = margin
        cost = patches[code].setdefault('cost', dict(rule='margin', ok=True, groups={},
            why=f'{group} 매출에는 {title}의 영업이익률을, 나머지에는 회사 전체의 영업이익률을 유지해요.'))
        cost['groups'][group] = dict(rule='margin', ok=True, segment=title, variableBaseWon=sales*1000,
            variableWon=(sales-op)*1000, why=f'2025년 {title} 매출 중 {100*op/sales:.2f}%가 영업이익으로 남았어요. 개별 계약의 비용을 알기 어려워 이 비율을 썼어요. ({location})')

    def add(ref, driver, question, lead, limit):
        old = refs[ref]
        axis = old['axis']
        assert axis in ('quantity', 'price') and old['driver_key'] in ('volume', 'price')
        cal = deepcopy(old['calibration'])
        cal['why'] = cal['why'].replace(' 같은 통계로 나눈 요인을 한 번에 반영해요.', '')
        cal['limit'] = limit + (' 감소 사례가 적어 양방향 변화 크기를 썼어요.' if -1 in cal.get('pooled', []) else '')
        if 1 in cal.get('pooled', []):
            cal['limit'] += ' 증가 사례가 적어 양방향 변화 크기를 썼어요.'
        patches[code]['add'].append(dict(id=f'{code}-q59-{slug}-{axis}', oldIds=[], group=group, product=product,
            driver=driver, driver_key=old['driver_key'], axis=axis, account='해당 상품군의 매출', base_won=amount,
            scope=scope, source=source, calc='가정', kind='sales', review=f'{group}의 {driver}만 조정. 눈금 출처 {ref}의 {cal["version"]} 자료.',
            lead=lead, question=question, choices=old['choices'], profit_on_hold=False, active=True,
            researchIds=[], calibration=cal))
    return add


code = '035900'
music = remove('음반·음원 판매')
# JYP Factsheet, Sales Breakdown (Segment) FY2025, O48:O49 (won).
album, streaming = 206574192722, 51319000743
assert round((album + streaming)/1000)*1000 == music
mix[code]['rounding'] += music - album - streaming
mix[code]['source'] += ' · JYP 4Q25 IR Factsheet O48·49, 원'
mix[code]['note'] = '음반과 음원은 회사의 연간 실적 자료로 나눴어요. 초상권 등은 국내와 해외로 구분했어요.'
margin = ('음반사업', 257893193, 84928504, 'Ⅱ 주요 재무정보 T42')
source = 'Ⅱ 연결 매출실적 T30·34와 JYP 4Q25 IR Factsheet, Sales Breakdown (Segment) '
ask = business('album', '음반', 'JYP 가수의 앨범', album, source+'O48 (2026.3.10)',
    '실물과 디지털 앨범을 합친 음반 판매에만 적용해요. 앨범 구성과 판매 경로별 비중은 그대로 둬요.', margin)
ask('041510-music-buyers-total', '앨범 판매량', '스트레이 키즈와 트와이스 같은 JYP 가수의 앨범이 더 많이 팔릴까요?',
    '새 팬이 앨범을 모으기 시작할 수 있어요. 음악 앱으로만 듣는 팬은 앨범을 사지 않을 수도 있어요.',
    '국내 영상·음악 산업을 참고해 해외 판매까지 가늠해요. 앨범 판매량을 직접 센 값은 아니에요.')
ask('041510-music-price', '앨범 한 장 가격', 'JYP가 같은 구성의 앨범 한 장을 팔고 받는 값이 오를까요?',
    '팬들이 앞다퉈 사면 할인할 필요가 줄어요. 재고가 쌓이면 할인 폭이 커질 수도 있어요.',
    '국내 문화생활 물가라 해외 앨범 가격과 유통업체가 떼는 몫은 반영하지 못해요.')
ask = business('stream', '음원', 'JYP 가수의 음원', streaming, source+'O49 (2026.3.10)',
    '음악 앱에서 듣는 음원에만 적용해요. 재생 한 번에 받는 돈과 나라별 비중은 유지해요. 2025년 유럽 매출 일부가 음반으로 옮겨간 분류를 따랐어요.', margin)
ask('041510-music-buyers-total', '음원 재생 횟수', '사람들이 음악 앱에서 JYP 가수의 노래를 더 많이 재생할까요?',
    '좋아하는 노래를 여러 번 듣거나 새로 찾아 들을 수 있어요. 다른 가수의 노래로 관심이 옮겨갈 수도 있어요.',
    '영상과 음반도 포함한 국내 통계라 실제 해외 음원 재생 횟수와 다를 수 있어요.')
for id_ in ['035900-Q01-total','035900-Q03']:
    update(id_, scope='연결 콘서트 수입만 바꿔요. 유통과 공연 계약의 구성은 그대로 두고, 출연료로 잡힌 팬 행사 수입은 제외해요.')


assert 188892466 + 45016376 + 35357676 + 294694924 == 563961442
for key in ['콘서트','광고']:
    patches[code]['cost']['groups'][key] = dict(rule='margin', ok=True, segment='매니지먼트',
        variableBaseWon=563961442000, variableWon=(563961442-70317590)*1000,
        why='콘서트와 광고는 가수의 활동으로 번 돈이에요. 2025년 매니지먼트 매출의 12.47%가 영업이익으로 남아 이 비율을 썼어요. (Ⅱ T30·42)')
patches[code]['cost']['why'] = '음반과 음원은 음반사업, 콘서트와 광고는 매니지먼트 사업의 2025년 영업이익률을 유지해요.'


code = '000020'
margin = ('제약업', 388156091, 6339124, '연결 영업부문 T101')
source = 'Ⅱ 연결 제품 T31·매출실적 T38, 백만원'
ask = business('wound', '상처 치료제', '후시딘 연고와 밴드', remove('후시딘류'), source+' · 후시딘류 26,126',
    '후시딘 연고와 밴드 등을 묶어 계산해요. 제품 구성은 유지하고 유통 자회사가 파는 약은 제외해요.', margin)
ask('000020-Q01', '후시딘 판매량', '동화약품의 후시딘 연고나 밴드가 더 많이 팔릴까요?',
    '집에 상처약을 미리 사 두는 사람이 늘 수 있어요. 이미 사 둔 게 남았다면 새로 사지 않을 수도 있어요.',
    '국내 의약품 판매 전반을 본 값이라 후시딘만의 수요와 다를 수 있어요.')
ask = business('gum', '잇몸약', '동화약품 잇치', remove('잇치류'), source+' · 잇치류 41,628, 생산능력 T34 잇치페이스트',
    '동화약품이 판매한 잇치 제품에만 반영해요. 다른 약과 유통 자회사의 판매액은 그대로 둬요.', margin)
ask('000020-Q01', '잇치 판매량', '동화약품의 잇몸약 잇치가 더 많이 팔릴까요?',
    '칫솔에 묻혀 쓰는 약이라 집에서 꾸준히 쓰는 사람이 늘 수 있어요. 다른 잇몸 관리 제품을 고를 수도 있어요.',
    '국내 의약품 판매 전반을 본 값이라 잇치의 판매량과 다를 수 있어요.')
patches[code]['cost']['why'] = '후시딘과 잇치는 각각의 이익률이 없어 제약업 평균을 썼어요. 나머지에는 회사 전체의 영업이익률을 유지해요.'
update('000020-Q01', scope='연결 활명수류에만 적용해요. 다른 약의 답은 따로 계산해요.')
update('000020-Q02', scope=patches[code]['questions']['000020-Q01']['scope'])


code = '079430'
ask = business('built-in', '빌트인 가구', '리바트 붙박이장·주방 가구', remove('빌트인 가구'),
    'Ⅱ T34·T77, Ⅲ 연결 영업부문 T127 빌트인 448,984,970천원, 연결 회계정책 T110 조립 및 설치 완료',
    '건설사에 납품해 설치를 마친 가구에만 적용해요. 내부 거래를 포함한 매출에서 외부 판매만 바뀐다고 보고, 내부 거래 차감액과 가구 구성은 유지해요.',
    ('빌트인 가구', 448984970, 10129067, '연결 영업부문 T127'))
ask('q21-079430-office-volume', '설치를 마친 가구 수', '현대리바트가 새 아파트에 붙박이장과 주방 가구를 더 많이 설치할까요?',
    '완공을 앞둔 아파트가 많으면 설치할 가구가 늘 수 있어요. 공사가 늦어지면 설치도 미뤄져요.',
    '일반 가구도 포함해요. 공장에서 출하한 때와 현장에서 설치를 마친 때는 달라요.')
ask('q21-079430-home-price', '가구 한 개 납품 가격', '현대리바트가 건설사에 같은 붙박이장 하나를 설치하고 받는 값이 오를까요?',
    '목재 값이 오르면 납품 가격을 올리려 할 수 있어요. 여러 가구 회사가 경쟁하면 낮아질 수도 있어요.',
    '목재 가구의 출고 가격이라 설치비와 기존 계약 조건은 반영하지 못해요.')
for id_ in ['q21-079430-home-buyers-total','q21-079430-home-price']:
    update(id_, scope='소비자에게 직접 파는 가정용 가구와 인테리어에 적용해요. 건설사 납품분은 제외하고 그룹 안에서 주고받은 금액은 유지해요.')


code = '041510'
concert = (390 + 336 + 525 + 345)*10**8
replace_row('공연·영상 콘텐츠 제작 등', '그 밖의 공연·영상 제작 등 추정액', concert)
mix[code]['source'] += ' · SM 2Q25·4Q25 실적발표 5쪽 별도 콘서트 합산, 억원'
mix[code]['note'] = '카카오엔터테인먼트 유통 음반은 음반·음원에서, 본사 콘서트 추정액은 공연·영상 제작 등에서 각각 한 번 뺐어요. 내부 거래 차감액은 유지해요.'
ask = business('concert', '본사 콘서트', '에스파·엔시티 등 콘서트', concert,
    'Ⅱ 연결 품목 T34, Ⅲ 별도 손익 T1011, SM 2Q25·4Q25 실적발표 5쪽 별도 콘서트 각 분기 390·336·525·345억 원',
    '본사 콘서트만 따로 더해 연간 매출을 추정했어요. 외부 판매만 달라지고 내부 거래 차감액과 공연 계약 조건은 같다고 봐요. 방송·행사 출연료와 영상 제작은 제외해요.')
ask('035900-Q01-total', '유료 관객 수', '에스파나 엔시티 같은 SM 가수의 콘서트를 보러 가는 유료 관객이 늘까요?',
    '공연하는 도시가 늘면 가까운 곳에서 볼 수 있어요. 일정이 안 맞거나 표가 비싸면 포기할 수도 있어요.',
    '국내 여가 산업을 참고해 해외 공연까지 가늠해요. 콘서트 관객을 직접 센 값은 아니에요.')
ask('035900-Q03', '표 한 장당 회사 수입', '같은 좌석의 콘서트 표 한 장당 에스엠이 받는 돈이 늘까요?',
    '금세 매진되는 공연은 표 값을 올릴 수 있어요. 빈자리가 많으면 할인을 늘릴 수도 있어요.',
    '국내 관람료로 해외 공연까지 가늠해요. 티켓 가격과 회사가 받는 금액은 다를 수 있어요.')
ask = business('agency', '광고 대행', '에스엠 계열사의 광고 대행', remove('광고 대행'),
    'Ⅱ 연결 광고 대행 T34·36 및 광고 사업 경쟁요소, Ⅲ 연결 영업부문 T946',
    '광고 제작과 매체 선정 등을 맡아 받는 대행 수입이에요. 가수에게 주는 출연료나 광고주가 쓰는 광고비 전체는 제외해요. 계약 구성은 유지해요.')
ask('035900-Q04', '광고 대행 건수', '기업들이 에스엠 계열사에 광고 제작이나 홍보를 맡기는 건수가 늘까요?',
    '기업이 새 제품을 알릴 때 광고 회사를 찾을 수 있어요. 직접 짧은 영상을 만들어 올릴 수도 있어요.',
    '국내 광고업 전체의 실질 실적이라 에스엠이 맡은 광고 건수와 다를 수 있어요.')
for id_ in ['041510-music-buyers-total','041510-music-price']:
    update(id_, scope='연결 주석의 카카오엔터테인먼트 유통 계약 음반에만 적용해요. 음원과 다른 유통 경로는 제외해요.')
patches[code]['intro'] = '에스엠은 에스파와 엔시티 같은 가수의 음반을 팔고 콘서트를 열어요. 방송 출연료를 받고 계열사를 통해 광고 제작도 맡아요. 2025년 연결 실적과 비교해 2027년을 전망해요.'


code = '002390'
source = 'Ⅱ 별도 제품 T35, Ⅲ 연결 손익 T125 · '
ask = business('festal', '소화제', '한독 훼스탈', remove('훼스탈 소화제'), source+'훼스탈군 14,100백만원',
    '한독 본사가 판 훼스탈 제품에만 적용해요. 제품 구성과 내부 거래 차감액은 그대로 둬요.')
ask('000020-Q01', '훼스탈 판매량', '한독의 소화제 훼스탈이 더 많이 팔릴까요?',
    '집에 소화제를 미리 사 두는 사람이 늘 수 있어요. 다른 회사의 소화제를 찾을 수도 있어요.',
    '의약품 전체를 본 값이라 훼스탈만의 판매량과 다를 수 있어요.')
ask = business('mircera', '빈혈 치료 주사', '한독이 공급하는 미쎄라', remove('미쎄라 주사제'),
    source+'미쎄라 24,777백만원 및 Ⅱ T89 국내 유통 계약',
    '한독 본사가 국내에 공급한 미쎄라만 바꿔요. 주사 한 번에 쓰는 양과 가격, 내부 거래 차감액은 그대로 둬요.')
ask('002390-Q01', '미쎄라 사용 횟수', '병원에서 한독이 공급하는 빈혈 주사 미쎄라를 더 자주 쓸까요?',
    '콩팥병 때문에 빈혈 치료를 받는 사람이 늘면 이 주사를 더 쓸 수 있어요. 병원이 다른 약을 고를 수도 있어요.',
    '국내 의약품 판매 전반을 본 값이라 병원에서 특정 주사를 쓰는 횟수와 달라요.')


code = '032850'
period = (17969931 - 2337831)*1000
replace_row('장기 계약 등 소프트웨어 매출', '병원 전산 시스템 구축 프로젝트', period)
mix[code]['source'] += ' · 연결 주석 25 원문 T260, 천원'
mix[code]['note'] = '디지털 건강관리 제품은 모두 일시 판매로 봤어요. 기간에 따라 나눠 잡은 소프트웨어 매출에서 구축 프로젝트를 뺀 금액을 이용료로 추정했어요.'
ask = business('license', '의료정보 프로그램 기간 이용', '클레머 등 병원 프로그램 이용료', period,
    'Ⅱ 의료정보사업 T32·클라우드 구독형 CLEMR, Ⅲ 연결 주석 2.21 접근권 및 24·25 T253·260, 17,969,931−2,337,831천원',
    '기간에 따라 나눠 잡은 매출에서 구축 프로젝트를 뺀 이용료를 클레머 구독으로 대표해요. 디지털 건강관리 제품은 모두 일시 판매로 보고, 병원 규모와 이용 기간은 유지해요.',
    ('의료정보사업', 31622058, 5734814, '연결 영업부문 T355'))
ask('032850-C28-1', '유료 이용 병원 수', '비트컴퓨터의 클레머 같은 진료기록 프로그램을 구독하는 병원이 늘까요?',
    '처음에 큰돈을 들이지 않고 프로그램을 쓸 수 있어요. 이미 프로그램을 사 둔 병원은 바꾸지 않을 수도 있어요.',
    '국내 소프트웨어 산업 전반을 참고해요. 병원의 유료 이용 계약을 직접 센 값은 아니에요.')
ask('032850-C28-2', '같은 기간 이용료', '비트컴퓨터의 클레머를 같은 조건으로 구독할 때 한 달 이용료가 오를까요?',
    '업데이트와 관리에 돈이 더 들면 요금이 오를 수 있어요. 다른 프로그램과 경쟁하면 낮아질 수도 있어요.',
    '국내 소프트웨어 공급 가격이라 병원별 계약 갱신 조건과 다를 수 있어요.')
for id_ in ['032850-C28-1','032850-C28-2']:
    update(id_, scope='설치해 넘길 때 한 번에 매출로 잡는 의료정보시스템에만 적용해요. 디지털 건강관리 제품은 모두 일시 판매로 가정해 빼고, 기간 이용과 구축 프로젝트도 제외해요.')


code = '057680'
mix[code]['groups']['security'] -= 2391000
mix[code]['rows'].append(dict(name='세차 상품', amount=2391000))
mix[code]['source'] = 'Ⅱ 매출 T50 및 Ⅲ 연결 주석 24 T246·각주, 천원. 보안 상품 10,505,038, 서비스 수입 20,709,933−3,480,228'
mix[code]['note'] = '보안 서비스 수입은 기존 관리 계약 질문에서 다룬 금액을 뺐어요. 상품권은 쓰거나 환불하지 않고 권리가 사라진 금액만 계산해요.'
for id_ in ['057680-security-volume','057680-security-price']:
    update(id_, base_won=10505038000, source='Ⅲ 연결 주석 24 T246 보안서비스사업 상품 10,505,038천원',
           scope='보안 장비와 프로그램 상품만 반영해요. 세차 상품과 보안 서비스는 제외해요.')
update('057680-maintenance-contracts', scope='사업보고서에서 유지보수로 따로 표시한 계약만 바꿔요. 함께 묶여 공시된 다른 서비스 수입은 고정해요.')
patches[code]['intro'] = '티사이언티픽은 기업에 보안 장비를 팔고 관리를 맡아요. 모바일 상품권 사업도 해요. 쓰거나 환불하지 않고 권리가 사라진 상품권에서 수입이 생겨요. 2025년 연결 실적과 비교해 2027년을 전망해요.'
for axis in ['volume', 'price']:
    id_ = '057680-coupon-'+axis
    qty = axis == 'volume'
    cal = deepcopy(refs[id_]['calibration'])
    cal['limit'] = ('온라인 쇼핑 등 무점포 판매를 참고한 가정이에요. 실제로 쓰지 않고 만료된 장수를 직접 센 값은 아니에요.' if qty else
                    '일반 물가로 상품권 금액을 가늠해요. 발행 시점과 만료 시점이 달라 가격 변화가 늦게 나타날 수 있어요.') + ' 감소 사례가 적어 양방향 변화 크기를 썼어요.'
    update(id_, id='057680-q59-expired-'+axis, oldIds=[id_], product='쓰지 않고 만료된 모바일 상품권',
           driver='미사용 만료 장수' if qty else '만료 상품권 한 장의 금액',
           question='티사이언티픽 상품권 중 쓰거나 환불하지 않고 만료되는 장수가 늘까요?' if qty else '쓰지 않고 만료된 티사이언티픽 상품권 한 장의 평균 금액이 커질까요?',
           lead=('선물을 받아 놓고 잊으면 기한을 넘길 수 있어요. 만료 알림을 보고 쓰거나 환불을 받을 수도 있어요.' if qty else
                 '커피나 식사 가격이 오르면 선물한 상품권 금액도 커질 수 있어요. 부담이 적은 작은 선물이 늘면 평균은 낮아질 수 있어요.'),
           source='Ⅲ 연결 주석 24 T246 모바일상품권매출 3,153,172천원 및 미행사 권리 소멸 각주',
           scope='그해에 사용과 환불 권리가 모두 사라진 상품권만 계산해요. 판매액과 별도 서비스 수입은 더하지 않아요.',
           review='권리가 사라진 상품권의 장수와 장당 금액을 한 번씩 곱해요.', calibration=cal)

# Replace internal follow-up notes together with the business assumptions.
for code, notice in {
    '035900': '음반 판매와 음악 앱 재생을 따로 계산해요. 가수의 이름이나 사진을 쓰는 상품에서 들어오는 돈은 그대로 둬요.',
    '000020': '후시딘과 잇치는 각각 따로 계산해요. 질문에 없는 처방약과 의약품 유통 매출은 그대로 둬요.',
    '079430': '아파트에 넣는 가구는 주문을 받은 때가 아니라 설치를 마친 때의 매출로 계산해요.',
    '041510': '음반은 카카오엔터테인먼트가 유통하는 물량에만, 공연은 에스엠 본사가 여는 콘서트에만 답을 적용해요.',
    '032850': '프로그램 이용료와 한 번에 파는 제품을 나눴어요. 병원 전산망을 새로 만드는 장기 계약은 그대로 둬요.'
}.items():
    patches[code]['reviewNotice'] = notice
patches['035900']['intro'] = 'JYP는 스트레이 키즈와 트와이스 같은 가수의 음반과 음원을 팔고 콘서트를 열어요. 광고 출연료와 관련 상품 판매로도 돈을 벌어요. 2025년 연결 실적을 기준으로 2027년을 전망해요.'
patches['000020']['intro'] = '동화약품은 약국에 까스활명수와 후시딘, 판콜을 공급해요. 처방약과 정형외과용 의료기기도 팔아요. 2025년 연결 실적을 기준으로 2027년을 전망해요.'
patches['079430']['intro'] = '현대리바트는 가정과 사무실에 가구를 팔고 새 아파트에 붙박이장과 주방 가구도 설치해요. 2025년 연결 실적을 기준으로 2027년을 전망해요.'

for code, patch in patches.items():
    d = base[code]
    disclosure = mix[code]
    assert d['receipt'] == disclosure['receipt'] and d['engineScope'] == 'CFS'
    assert d['engineEnd'] == '2025-12-31' and d['target_period'] == '2027년 연간' and d['scale'] == 1
    qs = [dict(q, **patch['questions'].get(q['id'], {})) for q in d['questions']] + patch['add']
    assert len({q['id'] for q in qs}) == len({(q['group'], q['axis']) for q in qs}) == len(qs)
    for q in qs:
        assert q['base_won'] == disclosure['groups'][q['group']]
        cal = q['calibration']
        a,b,c,e,f,g,h = cal['rates']
        assert -1 < a < b < 0 < e < f and c == g == h == 0 and cal['horizon'] == 24
    assert disclosure['sales'] == sum(disclosure['groups'].values()) + sum(row['amount'] for row in disclosure['rows']) + disclosure['rounding']
    print(code, len(qs), 'new', len(patch['add']), 'changed', len(patch['questions']), round(100*sum(disclosure['groups'].values())/disclosure['sales'], 2))
for name, data in [('additions.json',patches), ('additions-mix.json',mix)]:
    (output / name).write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')

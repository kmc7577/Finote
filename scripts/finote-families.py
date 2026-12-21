"""Build derived product categories from a local KIND company list and a v3 QA ledger.
No API, credentials, raw filings or redistribution of the company list.
"""
from pathlib import Path
import argparse
import html
import json
import re

# Match a product in the first business line, not the name of the issuer or KSIC alone.
# Earlier, more specific matches take precedence. Models are hypotheses, not sales shares.
RULES = """
11 repeat 주류 탁주|약주
11 supply 식품 원료 주정
12 repeat 담배 제조담배|잎담배
13,14,15,46 supply 섬유제품 면사|제직
13,16,17,20 repeat 화장품 ^화장품
14,15,46 repeat 의류 기성복|셔츠|안전화|핸드백|가방
15,33,46 outlet 레저용품 스포츠용품|골프용거리측정기
16,17 supply 목재 제품 ^PB$|MDF
17 supply 종이 제품 아트지|카톤팩
17 repeat 생활용품 화장지
22,30,45,46 outlet 타이어 타이어|자동차용재생타이어
30,31 outlet 오토바이 이륜차
32,33,47 outlet 가구 침대|가정용가구|침실가구|소파
33 supply 포장재 유리용기
33 outlet 생활용품 정수기|핸드폰케이스
45 outlet 수입 자동차 수입자동차
46,47,58,85 repeat 책 교재|학습지|만화단행본|도서
47 store 매장 상품 대형마트|백화점|편의점|슈퍼마켓|면세판매
47 shop 온라인 쇼핑 전자상거래
47,59 cinema 영화관 영화상영
49 freight 화물 운송 도로운송|특수화물
51 air 여객 항공 여객운송|항공여객
55 hotel 숙박 리조트운영
58,59,60,63,90 studio 방송 프로그램 드라마제작|방송프로그램제작
58,63,85 lessons 유료 강좌 온라인강의|온라인교육|학원|어학교육|성인대상교육
58,61,62,63 software 업무용 프로그램 정보보안|쇼핑몰솔루션|해운물류소프트웨어|시스템보안관리|취약점진단솔루션|보호솔루션|컨택센터솔루션|원격지원|금융솔루션|스마트팩토리솔루션|보안관리|기업용솔루션|PKI솔루션|개발솔루션|검색엔진|에스이알피|문서관리|업무관리|설계솔루션|ERP솔루션|자료전송|UI솔루션|보안프로그램|보안관리솔루션|SPLA라이센스
58,62,63,66 payment 결제 대행 페이먼트서비스
58,63,73 ads 광고 채용광고
72,73 processing 반도체 검사 반도체테스트
70,71,72,73 testing 제품 시험 인체적용시험|신뢰성검|규격인증서비스
75 travel 여행 예약 여행알선|항공권판매수수료
10,11,46 repeat 음료·주류 와인|청량음료|차음료|커피|소주|맥주
10,46 supply 수산물 수산물|참치|원양어업
13,20,22,25 supply 섬유제품 탄소섬유|화학섬유|타이어코드|인조피혁|섬유
20,22,46 supply 화학 소재 폴리우레탄|폴리에틸렌|합성왁스|불소화물|가성소다|산업용약품|화공약품(?!운반)|표면처리약품|엔지니어링플라스틱|PVC|저메인가스|주정
20,21,46 supply 생명과학 소재 펩타이드|아미노산|산업용효소|유산균원말|성장인자
20,21,46 supply 동물용 의약품 동물용약품|동물약품|동물용백신
21,46 pharmacySales 의약품 양약|점안액|소화제|파스류|후로스판|캡슐|아로나민|그랑파제|딜라트렌|소부날|노마에프
21,46 supply 병원용 제품 수액|보툴리눔톡신|창상피복|창상치료|의료용지혈제|필러
20,46 supply 농업용 제품 살균제|살충제|제초
20,22,23,25 supply 포장재 화장품용기|유리용기|PET용기|에어졸캔|펌프디스펜서|산업용기|TRAY
20,23,26,29 supply 전자 소재 반도체배선박막재료|석영유리|반도체제조공정용|전구체|펠리클|차폐소재|폼시트|실리콘부품|동박적층판|정공수송층
20,23,24,25,46 supply 산업용 소재 보냉재|내화연와|내화물|세라믹|생석회|페라이트|내화요업|주강|단조품|수소저장합금
22,23,25,46 supply 건축 자재 강화유리|판유리|PHC파일|아스콘|DECKPLATE|샌드위치패널|바닥재|건축석
22,25,28,29,30 supply 자동차 부품 자동차범퍼|차체|자동차용여과지|스마트액추에이터|차량용인포테인먼트|샤프트|전기차용방열|2차전지용안전부품
22,26,27,28,29,46 supply 전자 부품 수신칩|메모리카드|다이오드|LED패키지|LED모듈|스피커|디스플레이(?!장비|자동화)|CoverGlass|스마트폰.{0,6}부품|칩바리스터|휴대폰부품|휴대폰용키패드|카메라렌즈|전기재료연결부품|LCD부품|모바일PBA|진동모터|노이즈필터|광링크모듈|계전기|커패시터|전력변환장치|메인보드|오디오앰프|스마트폰OLED|전자레인지용MOTOR|ProbeCard|태양전지|리모컨|SAWFilter|^BLU
26,46 supply 반도체 주문형반도체|반도체제조$|반도체직접회로
26 processing 반도체 가공 반도체패키징
25,26,27,28,29,46 equipment 생산·검사 장비 제조용장비|CNC|자동화설비|디스플레이장비|2차전지장비|열처리장비|진공펌프|WaferProber|온습도제어장비|레이저마커|가스캐비닛|GasScrubber|갠트리로봇|협동로봇|제조업용로봇|도입장비
26,27,28,29,46 equipment 업무용 기기 프린터|복사기|플로터|POS단말기|금융자동화기기|산업용PDA|산업용모니터|교통카드단말기|영상보안|IP카메라|DVR|전자저울|골프시뮬레이터
26,27,46 equipment 통신 장비 위성통신단말기|무선통신기기|메시통신|XGSPON|서버부하분산
27,46 equipment 의료기기 엑스선촬영장치|자동검안기|세포카운팅|바이오분석시스템
27,46 supply 영상 검출 부품 X-rayDetector|TFTDetector
25,26,27,28,29,46 outlet 가전제품 가정용전기기구|정수기$|텔레비전|레인지후드|에어컨|로봇청소기|조리기|전기및온수매트|가정용기름보일러|압력솥
26,27,28,29,46 outlet 디지털 기기 블랙박스|내비게이션|컴퓨터$|셋톱박스|시니어폰|키즈폰|^PC$|웨어러블디바이스|게이밍기어
28,29,46 equipment 산업용 기계 열교환|냉동고|유공압기기|유압브레이커|비상발전기|전기집진기|소방기기|리프트|펌프트럭|모션제어기
28,46 supply 배터리 밧데리
29 supply 기계 부품 직선운동|엔진|금형|정수기필터|기체분리막
46,47 outlet 자전거 자전거
46,47 outlet 레저용품 텐트|완구
46,47,58,62,63 software 업무용 프로그램 그룹웨어|Autodesk|CATIA|문서작성
46,58,62,63 game 게임 모바일게임
58,62,63 payment 결제 대행 전자결제|전자지불|전화결제서비스
10,11,46 repeat 식품 두부|죽염|토마토|게맛살|김치|냉동식품|가공식품|건강기능식품|과자|소시지|우유|유제품|음료|생수|커피|막걸리
10,46 supply 식품 원료 소맥분|제당|설탕|식품첨가물|전분|식용유|밀가루
10,46 supply 육류 양돈|도축|육계|닭고기|돈육|계육
10,46 supply 사료 사료
13,14,15,46 supply 섬유제품 원단|직물|원사|합성섬유|섬유|부직포|방적|가죽
14,15,46,47 repeat 의류 의류|의복|아웃도어|여성복|남성복|내의|신발
16,17,18,22,46 supply 포장재 포장|골판지|종이상자|판지|지대|플라스틱용기
16,17,18,46 supply 종이 제품 용지|인쇄|펄프|제지|종이
16,23,24,25,46 supply 건축 자재 합판|목재|시멘트|레미콘|데크플레이트|벽돌|건축자재|타일|석고보드|창호
20,21,46,47 repeat 화장품 화장품|스킨케어|기초화장
20,21,46 supply 의약품 원료 원료의약|의약품원료|의약용원료|의약품중간체
20,21,46 supply 시험용 시약 시약|진단키트|진단시약|검사키트
21,46 pharmacySales 의약품 전문의약품|완제의약품|일반의약품|항생제|소화제|혈압강하제|내용고형제|해열진통제|^의약품(?:제조|판매|도매|$|등|,|[(])
21,27,46 supply 치과용 제품 임플란트|치과용|치과재료
21,27,46 supply 의료용 소모품 주사기|봉합사|의료용소모품|의료소모품|의료용품|카테터
21,27,46,47 repeat 콘택트렌즈 콘[택텍]트렌즈
19,20,22,23,26,46 supply 전자 소재 전구체|발광층|전자재료|전자소재|반도체용합성쿼츠|반도체소재|유기소재|무기소재|디스플레이소재|반도체재료|반도체용소재|반도체용화학|포토레지스트|식각액
20,22,23,26,28,46 supply 전지 소재 양극재|음극재|분리막|전해액|양극활물질|전지소재|전지용소재
20,22,23,26,46 supply 필름 필름|필림|편광판|보호테이프
20,22,46 supply 화학 소재 수지|합성고무|합성피혁|첨가제|화학제품|화학소재|페인트|도료|잉크|접착제|계면활성제|촉매|산화철|정련제|염료|안료|실리콘|석유화학|무수프탈산|산업용가스|특수가스
20,46 supply 농업용 제품 비료|농약|작물보호제
19,46 supply 연료·윤활유 윤활유|석유류|휘발유|석유제품
22,24,25,28,29,30,46 supply 자동차 부품 자동차.{0,12}(?:부품|시트|브레이크|엔진|휠|변속기|배기|램프|도어|모터|스프링|핸들|차체|베어링|내장재|외장재)|차량용부품|자동차용고무
22,24,25,26,27,28,29,30,46 supply 기계 부품 기계부품|기계용부품|베어링|(?<!밍)기어|실린더|감속기|기계요소|공작기계부품
24,25,46 supply 금속 재료 강관|특수강|강선|강판|봉강|선재|압연|열연|냉연|철강|강재|철근|구리|동박|동합금|비철금속|알루미늄|합금철|아연|주물
22,23,24,25,28,29,46 supply 배관 자재 이음쇠|피팅|밸브|관이음|파이프|배관|주철관
25,28,46 supply 전력 자재 송배전|전선|케이블|배선기구
22,24,25,28,29,46 supply 산업용 자재 볼트|너트|와이어로프|벨트|고압가스용기|금속가공품|공구|금형부품|배선자재
26,27,28,29,46 supply 반도체 제조 장비 부품 반도체.{0,10}(?:장비|공정|설비).{0,5}(?:부품|소모품)|반도체용부품
26,27,28,29,46 equipment 생산·검사 장비 검사장비|검사기|검사설비|제조장비|반도체장비|생산장비|가공장비|테스트장비|공작기계|산업용로봇|자동화장비|산업용장비|공정장비
21,26,27,28,29,46 equipment 의료기기 의료기기|의료장비|진단기기|치료기기|진단장비|의료영상|의료기계|의료용기기|의료용장비
26,27,28,29,46 equipment 측정 장비 측정기|분석기|계측기|계측장비|측정장비
26,27,28,29,46 equipment 통신 장비 통신장비|중계기|네트워크장비|기지국장비|통신용장비
26,27,28,29,46 supply 전자 부품 전자부품|회로기판|커넥터|콘덴서|인덕터|트랜지스터|(?<!기)기판(?!매)|카메라모듈|센서|터치스크린|메모리모듈|디스플레이패널|액정표시|LCD부품|PCB|커넥타|안테나|전자소자|반도체칩|프로세서|증폭기|앰프칩|반도체소자|발광다이오드|전원공급장치
26,46 supply 반도체 ^(?:시스템|차량용|메모리|비메모리)?반도체(?:소자|칩|유통|도매|판매|설계|$|,|[(])
28,46 supply 배터리 축전지|건전지|배터리|리튬이온전지
28,29,46 equipment 산업용 기계 압축기|공기조화기|지게차|굴착기|굴삭기|트랙터|농기계|농업용기계|산업용기계|냉동기
32,46,47 supply 가구 사무용가구|주방가구|가구제조
45,46,47 supply 유통용 부품 자동차부품|자동차용품|전자부품
49,50,52 freight 화물 운송 화물운송|택배|육상운송|화물자동차|해상운송|화물운수
58,62,63 game 게임 모바일게임|온라인게임|PC게임|게임소프트웨어
58,62,63,73 ads 광고 온라인광고|광고대행|디지털광고|모바일광고
58,62,63 software 업무용 프로그램 보안솔루션|보안소프트웨어|보안SW|업무용소프트웨어|기업용소프트웨어|문서보안|문서관리|그룹웨어|ERP|백신소프트웨어|설계소프트웨어|업무자동화|오피스소프트웨어
58,62,63,66 payment 결제 대행 결제대행|전자지급결제|온라인결제|휴대폰결제
"""
rules = []
for row in RULES.strip().splitlines():
    sectors, model, text = row.split(' ', 2)
    label, pattern = text.rsplit(' ', 1)
    rules.append((tuple(sectors.split(',')), model, label, re.compile(pattern, re.I)))


# A word describing a device can be the end use of the product, not the product.
END_USE = [
    ('전해동박', 'supply', '전지·회로 소재'),
    ('박판필름', 'supply', '필름'),
    ('추적장비', 'equipment', '생산·검사 장비'),
    ('장비보호코팅', 'supply', '코팅 소재'),
]

# Only fields checked against 2025 external sales, including the unit and table number.
SEGMENTS = {
    '003490': (176, '항공운송'),
    '009070': (233, '운송외'),
    '011210': (144, '모빌리티'),
    '011780': (259, '합성고무합성수지등'),
    '032350': (578, '여행관련서비스부문'),
    '083310': (110, '진공펌프부문'),
    '088910': (101, '도계육제품'),
    '101360': (679, '이차전지'),
    '128940': (242, '의약품'),
}


def segment(code, parsed):
    number, title = SEGMENTS[code]
    rows = [r for r in parsed['business_review']
            if r[0] == '2025' and r[2] == f'표 {number}' and r[3] == '연결 부문표' and r[4] == title]
    if len(rows) != 1:
        raise ValueError(f'{code} ambiguous segment')
    amount, unit, total = rows[0][5:8]
    if not 0 < amount < total or unit not in ('천원', '백만원'):
        raise ValueError(f'{code} segment amount or unit')
    return [number, title, amount, unit, total]


def classify(code, sector, product):
    line = re.sub(r'\s+', '', product).split('/')[0][:65]
    if code in {'001130', '035720', '066570', '003620', '033290', '002630', '047560',
                '028300', '005690', '000150', '000880', '028260', '048410', '037270', '005870', '066700', '013720',
                '394280', '419120', '001250', '256840', '087010', '314140'} or re.search(
            '지주|수주|공사|조선|치료제|방위산업|연구개발|게임개발도구|정부방산|시공|플랜트|신약|후보물질|임상|기술이전|개발중|바이오의약|라이센싱|기업인수|신약개발|위탁개발|CRO|CDMO|투자사업|선박|방산|치료제개발|플랫폼|렌탈|임대', line, re.I):
        return
    line = re.split(r'[,，;]', line)[0]
    if sector.startswith(('26', '29')):
        for word, model, label in END_USE:
            if word in line:
                return model, label, word
    # Among eligible categories choose the first product mentioned, not the first rule.
    options = []
    for prefixes, model, label, pattern in rules:
        if sector.startswith(prefixes) and (match := pattern.search(line)):
            options.append((match.start(), model, label, match[0]))
    if options:
        return min(options, key=lambda x: x[0])[1:]


def listing(path):
    data = path.read_bytes().decode('cp949')
    for row in re.findall('<tr.*?>(.*?)</tr>', data, re.S):
        cells = [' '.join(html.unescape(re.sub('<[^>]*>', '', cell)).split())
                 for cell in re.findall('<td.*?>(.*?)</td>', row, re.S)]
        if len(cells) >= 5:
            yield cells[2], (cells[0], cells[4])


def build(snapshot, ledger, inputs, cache, views):
    rows = dict(listing(snapshot))
    sectors = {r[0]: (r[2], r[3]) for r in map(json.loads, inputs.read_text().splitlines())}
    for r in ledger:
        k, rec = r['code'], r['receipt']
        if r['models'] not in (['general'], ['services'], ['medicine'], ['goods']) or r['pattern']:
            continue
        if re.search('홀딩스|지주', r['name']):
            continue
        if k not in rows or rows[k][0] != r['name'] or k not in sectors or sectors[k][1] != rec:
            continue
        result = classify(k, sectors[k][0], rows[k][1])
        if not result:
            continue
        model, label, keyword = result
        if model == 'repeat' and re.search('OEM|ODM|위탁생산|주문자|원료|제조자개발', rows[k][1], re.I):
            model = 'supply'
        if r['models'] == ['services'] and model not in ('software', 'ads', 'game', 'payment', 'air', 'lessons', 'studio', 'testing'):
            continue
        if r['models'] == ['goods'] and model != 'outlet':
            continue
        if r['models'] == ['medicine'] and model != 'pharmacySales':
            continue
        body = ''
        scope = None
        if cache and (file := cache / (rec + '.json')).exists():
            obj = json.loads(file.read_text())
            if obj['code'] == k and obj['receipt'] == rec:
                body = ' '.join(obj['sections'].values())
                if k in SEGMENTS:
                    scope = segment(k, obj)
        if k in SEGMENTS and not scope:
            raise ValueError(f'{k} missing annual segment source')
        if views and (file := views / rec).exists():
            body += ' ' + file.read_text()
        verified = len(keyword) >= 2 and keyword.lower() in re.sub(r'\s+', '', body).lower()
        yield k, [rec, model, label, verified] + ([scope] if scope else [])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('snapshot', 'ledger', 'inputs'):
        parser.add_argument(name, type=Path)
    for name in ('cache', 'views'):
        parser.add_argument('--' + name, type=Path)
    args = parser.parse_args()
    original = json.loads(args.ledger.read_text())['ledger']
    result = dict(build(args.snapshot, original, args.inputs, args.cache, args.views))
    print('// Derived estimates only. Source and limits in docs/finote-questions-2446.md.')
    print('const FinoteFamilies={')
    for key, row in sorted(result.items()):
        print(json.dumps(key) + ':' + json.dumps(row, ensure_ascii=False) + ',')
    print('};')

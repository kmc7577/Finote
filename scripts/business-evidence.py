"""Offline. Read collector v4.6 outputs. Never publish a filing body or a candidate cell."""
from pathlib import Path
import argparse, csv, hashlib, json, re
from collections import Counter, defaultdict

# Both industry and a product cell must support a family. Never infer a brand.
RULES = [
    ('27', '반도체검사용프로브카드|반도체테스트용프로브카드', '반도체 검사 부품', 'supply'),
    ('204', '화장품OEM|화장품ODM', '화장품', 'supply'),
    ('261', '실리콘부품|실리콘카바이드부품', '반도체 제조용 부품', 'supply'),
    ('29', '증착장비', '생산·검사 장비', 'supply'),
    ('10', '육계|통닭|샌드위치|케이크|신선통오리|횟감용참치', '식품', 'repeat'),
    ('10', '양계사료|양돈사료', '사료', 'supply'),
    ('20', '계면활성제|발포제|글리콜에테르|화학비료|복합비료', '화학 소재', 'supply'),
    ('21', '체외진단|면역진단|생화학진단|분자진단', '진단 제품', 'supply'),
    ('26', '콘덴서|스테핑모터|휴대폰내외장부품|휴대폰용case', '전자 부품', 'supply'),
    ('27', '체성분분석기|방사선검출기', '의료 제품', 'supply'),
    ('28', '수배전반|전력제어시스템', '전기 제품', 'supply'),
    ('29', '트랙터|콤바인|이앙기|사출성형기|유압브레이커|레이저가공기|서비스로봇', '기계 관련 제품', 'supply'),
    ('303', '알루미늄휠|차체부품|워터펌프|차축|변속기|자동차내장|HVAC|AXLE|MUFFLER', '자동차 부품', 'parts'),
    ('47', '의류|성인복|의복류|신발|레인부츠|어패럴', '옷과 신발 등 패션 상품', 'store'),
    ('47', '가전제품|전자제품', '가전제품', 'store'),
    ('58', '게임콘텐츠|클럽오디션|승리의여신니케|퍼즐탄탄', '게임', 'game'),
    ('61', '알뜰폰|MVNO', '알뜰폰', 'line'),
    ('62', '전산장비유지보수|네트워크구축|네트워크장비|S/W개발', '기업용 정보 서비스', 'services'),
    ('63', '웹툰|웹소설|디지털만화', '온라인 콘텐츠', 'services'),
    ('63', 'SMS서비스|메시징서비스|데이터서비스|데이터판매', '인터넷 서비스', 'services'),
    ('71', '광고대행|광고제작|매체대행', '광고 서비스', 'ads'),
    ('73', '임상시험|인체적용시험|신뢰성평가', '시험 서비스', 'services'),
    ('10', '라면|면류|스낵|과자|비스킷|식품|유제품|유산균|음료|우유|치즈|냉동|소스|간장|김치|제과|빵류|커피|햄류|생수|조미료|우유|떡류|어묵|유음료|봉지면|용기면|장류|과자|시리얼|냉동식품|아이스크림|제빵|건강기능식품|비타민', '식품', 'repeat'),
    ('11', '맥주|소주|음료|주류|생수|와인|막걸리', '음료·주류', 'repeat'),
    ('20423', '화장품|스킨케어|색조|기초화장|메이크업', '화장품', 'repeat'),
    ('14', '의류|의복|스포츠웨어|아웃도어|캐주얼', '의류', 'repeat'),
    ('21', '의약품|치료제|진통제|개선제|항생제|정제|고혈압|주사제|해열제|혈압강하|항암제|거담제|항균제|소염제|혈액제제|백신|주사액|항체치료|의약외품|치료약|전문의약', '의약품', 'medicine'),
    ('5821', '온라인게임|모바일게임|PC게임|게임서비스|게임매출|게임소프트웨어', '게임', 'game'),
    ('20', '에틸렌|프로필렌|화학제품|정밀화학|합성수지|합성고무|기초유분|석유화학|플라스틱원료|폴리에틸렌|폴리프로필렌|폴리에스터|아크릴|첨가제|폴리우레탄', '화학 소재', 'supply'),
    ('20', '전해액|양극재|음극재|전해질|이차전지소재|배터리소재', '배터리 소재', 'supply'),
    ('20', '도료|페인트|잉크|접착제', '도료·접착 소재', 'supply'),
    ('20', '세제|주방세제|비누|치약|샴푸', '생활용품', 'repeat'),
    ('20423', '기초제품|스킨|크림|기초$|앰플|비비크림', '화장품', 'repeat'),
    ('22', '타이어', '타이어', 'goods'),
    ('22', '포장지|포장재|필름|포장용|포장용기|연포장|고무|호스', '포장·산업 소재', 'supply'),
    ('23', '판유리|유리섬유|유리원판|유리기판', '유리 소재', 'supply'),
    ('24', '스테인레스|철판|강재|탄소강|선재|봉강|특수강|알루미늄|합금|황동|아연|강선|동판|동박|구리|비철금속|압연', '금속 소재', 'supply'),
    ('25', '볼트|너트|절삭|용접|금형|금속가공|철제|배관|피팅|단조|나사|금속부품', '금속 가공품', 'supply'),
    ('27', '임플란트|치과|의료기기|의료장비|진단기|진단키트|내시경|초음파|엑스레이|수술|치료기', '의료 제품', 'supply'),
    ('27', '계측|압력계|센서|측정기|측정장비|검사장비|계량기', '측정 장비', 'supply'),
    ('28', '연료전지', '연료전지', 'supply'),
    ('28', '배터리|이차전지|2차전지|리튬전지|소형전지|전극|분리막|음극재|양극재|전구체|충전지', '배터리 관련 제품', 'supply'),
    ('26', '감시카메라|네트워크카메라|보안카메라|영상보안|CCTV', '영상 보안 장비', 'supply'),
    ('26', '모듈|소자|전자부품|커넥터|반도체|소켓|카메라렌즈|기판|전기회로|인쇄회로|센서|트랜지스터|다이오드|디스플레이|패널|컴포넌트|웨이퍼|광학필름|MLCC|PCB|OLED|WAFER|IC칩|칩부품|LCD|LED|NAND|DRAM|TESTSOCKET', '전자 부품', 'supply'),
    ('26', '통신장비|통신기기|중계기|안테나|무선장비|영상장비|네트워크장비|무선통신|기지국', '통신 기기', 'supply'),
    ('29', '반도체|디스플레이|이차전지|배터리|LCD|OLED|2차전지|검사장비|자동화설비|자동화장비|제조장비', '생산·검사 장비', 'supply'),
    ('29', '공작기계|압축기|농기계|감속기|펌프|기계부품|건설기계|냉동기|냉장고|공기청정기|엔진|콤프레셔|베어링|밸브', '기계 관련 제품', 'supply'),
    ('31', '항공기제작|방산물자|군용기|항공우주|장갑차|자주포|군함|위성제조|발사체', '장기 제작 사업', 'orders'),
    ('13', '섬유|원사|원단|방적|부직포|폴리에스터|직물|방직', '섬유 소재', 'supply'),
    ('17', '골판지|원지|인쇄용지|종이|포장재|판지|제지', '종이 제품', 'supply'),
    ('32', '가구|침대|매트리스|소파|의자', '가구', 'goods'),
    ('46', '전자부품|메모리|반도체|전자소자|산업용부품', '전자 부품 유통', 'supply'),
    ('46', '의약품|의약외품|의료기기', '의료 제품 유통', 'supply'),
    ('49', '택배|물류|육상운송|화물운송', '화물 배송', 'freight'),
    ('52', '물류|화물운송|항만하역|하역|운송주선', '화물 운송', 'freight'),
    ('55', '객실|호텔업|숙박', '숙박', 'hotel'),
    ('58', '게임서비스|게임매출|모바일게임|리니지|검은사막|온라인게임|PC게임|게임$|RPG', '게임', 'game'),
    ('58', '소프트웨어|솔루션|보안SW|라이선스|클라우드|S/W|SaaS|SW개발|응용프로그램', '소프트웨어', 'services'),
    ('59', '음원|앨범|공연|콘서트|음반', '음악 콘텐츠', 'services'),
    ('59', '영화|방송콘텐츠|드라마|영상콘텐츠|영상제작', '영상 콘텐츠', 'services'),
    ('62', '시스템|IT서비스|솔루션|소프트웨어|정보보안|클라우드|보안서비스', '기업용 정보 서비스', 'services'),
    ('63', '데이터센터|클라우드|호스팅|인터넷서비스', '인터넷 서비스', 'services'),
    ('70', '신약|신물질|기술이전|기술수출|파이프라인', '연구 계약', 'contract'),
    ('73', '분석서비스|시험분석|검사서비스|임상시험|검사수탁|검체검사', '분석 서비스', 'services'),
    ('85', '교육|학습지|수강료|교재|강의', '교육 서비스', 'services'),
    ('10', '배합사료|축산사료|사료제품|사료매출', '사료', 'supply'),
    ('261', 'DRAM|D램|반도체|메모리|NAND|집적회로', '반도체', 'parts'),
    ('303', '샤시|모듈부품|BRAKE|시트|STEERING|DOORTRIM|자동차부품|자동차용|자동차내장|자동차시트|차량용|브레이크', '자동차 부품', 'parts'),
    ('29271', '반도체.{0,6}장비|반도체.{0,5}설비', '반도체 장비', 'equipment'),
    ('31114', '정밀계측시스템|가스감지및안전|통합제어및모니터링', '선박용 계측·제어 장비', 'supply'),
    ('31114', '선박구성부분품|조선블록|선박기자재|조선기자재|선박엔진|실린더라이너', '선박 부품', 'supply'),
    ('311', '선박|조선|선체|컨테이너선|LNG선', '선박', 'orders'),
    ('41', '건설|공사|주택|아파트|토목|건축', '건설', 'orders'),
    ('42', '건설|공사|토목|건축', '공사', 'orders'),
    ('47', '백화점|할인점|편의점|소매업|대형마트', '매장 판매', 'store'),
    ('24', '강판|강관|철강|열연|냉연|철근|스테인리스', '철강 제품', 'goods'),
    ('22', '플라스틱|합성수지|고무제품', '고무·플라스틱 제품', 'goods'),
    ('23', '시멘트|레미콘|유리제품', '건축 자재', 'goods'),
    ('28', '전선|케이블|전력기기|차단기|변압기', '전기 제품', 'goods'),
    ('50', '화물운송|컨테이너운송|벌크화물', '해상 운송', 'freight'),
    ('51', '항공운송|여객운송', '항공 운송', 'services'),
]
def classify(row, ksic):
    text = re.sub(r'\s+', '', row[2])
    if not text or len(text)>96 or re.search(r'주식회사|㈜|\(주\)|특수관계|법인|연결조정|내부거래|금융비용|영업이익|매출원가|^기타|^합계|^소계|^총계|^조정|^[-.0-9%]+$',text):
        return '제외',None
    if re.fullmatch(r'(제품|상품|용역|서비스|제품매출|상품매출|매출액?|매출금액|판매금액|구분|사업부문|사용범위|업종코드|합계|총합계|공통|내수|수출|제품의주요사용범위|주[0-9]+\))',text,re.I):
        return '제외',None
    if not all(row[i] for i in (4,5,6,7)):
        return '위치 확인',None
    if '임대자산' in row[7] or '건물명' in row[7]:
        return '자산',None
    if row[7].replace(' ','') in ('사업부문','구분') or re.search('사업부|부문$',text):
        return '부문',None
    if re.search('배당|이자|예금|대출|적금|보증금|수수료|임대료|수익$',text):
        return '계약·금융',None
    for prefix,pat,label,kind in RULES:
        if prefix=='311' and ksic=='31114':continue
        if ksic.startswith(prefix) and re.search(pat,text,re.I):
            return '유형 일치',(kind,label)
    return '검토 대기',None

# Independent business scopes only. The app also checks the total against the actual
# consolidated statement, the receipt and the year before it accepts any group.
def breakdown(rows):
    bytable = defaultdict(list)
    units = {'원': 1, '천원': 1000, '백만원': 1000000, '억원': 100000000}
    for r in rows:
        year, source, table, scope, name, value, unit, total = r[:8]
        if (year != '2025' or scope not in ('연결 외부매출','연결 순매출','연결 부문표')
                or unit not in units or not value or not total or not re.fullmatch(r'표 [0-9]+',table)):
            continue
        bytable[(table,unit,int(total))].append((name,int(value)))
    valid = []
    for (table,unit,total),lines in bytable.items():
        if total<=0 or len(lines)<2 or sum(v for _,v in lines)!=total or min(v for _,v in lines)<0:
            continue
        # Keep only a reviewed category dictionary. Raw text stays offline.
        shares = {}
        for label,amount in lines:
            key = re.sub(r'(사업부문|사업부|사업|부문|매출액|매출|판매|수익)$','',''.join(label.split()))
            if key in CATEGORIES and amount>0:
                topic,kind=CATEGORIES[key]
                if topic in shares:
                    shares.clear()
                    break
                shares[topic]=(kind,amount/total)
        if shares:
            valid.append([table,total*units[unit]/1e8,[[k,*v] for k,v in shares.items()]])
    return valid[0] if len(valid)==1 else None

CATEGORIES = {}
for kind, names in {
    'repeat': '라면 스낵 음료 가공식품 식품 식음료 맥주 소주 화장품 유아용품 유아의류 의류',
    'medicine': '의약품 전문의약품 일반의약품',
    'game': '게임 모바일게임 온라인게임',
    'freight': '택배 선박운송 화물자동차운송 물류',
    'hotel': '객실',
    'services': '교육 영화 드라마 광고대행 소프트웨어 통신서비스 음악서비스 렌탈 서비스',
    'supply': '전자부품 건축자재 전선 전력선 통신선 식자재 사료 철강제품 석유화학 금속 기계 반도체장비 자동차부품 이차전지소재 반도체 전지소재 의료기기 섬유제품 합성수지 자동차차체부품 합성고무 금형제품 동박',
}.items():
    for n in names.split():
        CATEGORIES[n]=(n,kind)
CATEGORIES.update({'디스플레이/반도체용전자재료':('화면·반도체 제조용 소재','supply'),
                   '전자부품유통':('전자 부품 유통','supply'),'금속재료':('금속 소재','supply'),
                   '알루미늄':('알루미늄','supply'),'비철금속':('금속 소재','supply'),
                   'IT서비스':('기업용 정보 서비스','services'),'유가공':('유제품','repeat'),
                   '화장품등':('화장품 등','repeat'),'면제품류':('라면 등 면 제품','repeat'),'양념소스류':('양념과 소스','repeat'),
                   '소맥분':('밀가루','supply'),'공연':('공연','concert'),
                   'EV전지':('전기차 배터리','supply'),'납축전지':('납축 전지','supply')})

def representative(items, matches, ksic, lines):
    if len(matches)!=1:
        return False
    # A single late hit can be a subsidiary. Don't treat it as an issuer-wide product.
    first=next((r for r in items if classify(r,ksic)[0] not in ('제외','부문','자산')),None)
    if first is None or classify(first,ksic)[1] not in matches:
        return False
    if any(x[3] in ('연결 외부매출','연결 순매출','연결 부문표') and x[7] for x in lines):
        return False
    return True

def contract_supplier(text):
    return bool(re.search(r'ODM|OEM|주문자상표|수탁생산|전문의류제조|식품소재|화장품원료|화장품소재|브랜드업체에공급|유통회사에공급|제품을제안하고개발',text,re.I))

def model_kind(kind, text):
    return 'supply' if kind=='repeat' and contract_supplier(text) else kind

def overview(text,ksic):
    # The introductory description must identify the business. A mention in a risk
    # factor, an industry trend or a subsidiary list is insufficient.
    if not text or re.search('지주회사|다각화|부동산임대|사업부문으로구분|개사업부문|개의사업부문|업계의현황|산업의특성',text):
        return None
    if re.search('당사의사업은크게|각사업의주요제품|사업별로보면|구분되며|사업으로구분',text[:220]):return None
    specific=[
        ('20423','화장품원료|화장품소재','화장품 원료','supply'),
        ('511','항공운송|항공사','항공권','air'),
        ('46','반도체테스트소켓','반도체 검사 부품','supply'),
        ('203','유기질비료|유기비료','비료','supply'),
        ('21','소모성의료기기|의료용흡인기','의료 소모품','supply'),
        ('26','블랭크마스크','반도체·화면 제조용 소재','supply'),
        ('20','제조공정용특수화학제품','전자 제품 제조용 화학 소재','supply'),
        ('10','식품소재','식품 원료','supply'),
        ('10','유제품|유가공품|우유류','우유 등 유제품','repeat'),
        ('10','과자류|비스킷|스낵류','과자','repeat'),
        ('10','라면|면류','라면 등 면 제품','repeat'),
        ('20423','화장품','화장품','repeat'),
        ('14','의류|의복','의류','repeat'),
        ('303','자동차부품|자동차용부품','자동차 부품','parts'),
        ('303','시트|차량용시트','자동차 시트','parts'),
        ('29','반도체제조장비|반도체공정장비|반도체검사장비','반도체 생산·검사 장비','equipment'),
        ('261','반도체설계|팹리스|시스템반도체','반도체','supply'),
        ('28','전선|케이블','전선·케이블','supply'),
        ('58','모바일게임|온라인게임|PC게임','게임','game'),
        ('63','웹툰|웹소설','온라인 콘텐츠','services'),
        ('71','광고대행|종합광고|광고기획','광고 서비스','ads'),
    ]
    if not re.search(r'당사|회사는|주요사업|제조|생산|판매|서비스|공급|기업|운영',text[:220]):
        return None
    for prefix,pattern,label,kind in specific:
        if ksic.startswith(prefix) and re.search(pattern,text[:220],re.I):
            return model_kind(kind,text),label
    if not re.search(r'당사|회사는|주요사업|주력사업|전문기업',text[:200]):
        return None
    # Require evidence of a sale or supply near the product.
    pairs=set()
    for prefix,pattern,label,kind in RULES:
        if not ksic.startswith(prefix) or kind not in ('repeat','game','supply','parts','services','equipment','ads','line'):
            continue
        if re.search(pattern,text,re.I):
            pairs.add((model_kind(kind,text),label))
    if len(pairs)!=1:return None
    kind,label=pairs.pop()
    if not re.search(r'제조|공급|판매|생산|납품|제공|운영|서비스',text[:220]):
        return None
    if kind=='repeat' and re.search('원료|소재|수출전문|기업고객',text):return None
    if label.endswith('유통') and '유통' not in text:return None
    if label=='생산·검사 장비' and not re.search('장비|설비',text):return None
    if label=='의료 제품' and not re.search('의료기기|의료제품|치과|임플란트',text):return None
    return kind,label

def verify_files(catalog, sample, review, cache, recheck, original):
    # CSV output in v4.6 guards formula-like cells with a single quote.
    def read(name):
        with (review/name).open(encoding='utf-8-sig', newline='') as f:
            return list(csv.reader(f))[1:]
    def cell(v):
        if v is None:
            return ''
        return ("'" if isinstance(v,str) and v.lstrip().startswith(('=', '+', '-', '@')) else '')+str(v)
    for file,key in [('candidates','candidates'),('business','business_review'),('statements','statements')]:
        expected=Counter(tuple(r if key=='candidates' else [r[0],*r[3:-1]]) for r in read(file+'.csv'))
        found=Counter()
        for code in sample:
            parsed=json.loads((recheck/(catalog[code][3]+'.json')).read_text())
            for r in parsed[key]:
                found[tuple(map(cell,r if key=='candidates' else [code,*r]))]+=1
        if expected!=found:
            raise ValueError(f'{file}: missing {sum((expected-found).values())}, extra {sum((found-expected).values())}')
    manifest={r[0]:r for r in read('sha256.csv')}
    if set(manifest)!=sample:raise ValueError('sample manifest')
    size=0
    for code,(_,_,_,receipt,*_) in catalog.items():
        f=(original if code in sample else cache)/(receipt+'.zip')
        digest=hashlib.sha256(f.read_bytes()).hexdigest()
        if code in sample:
            doc=json.loads((recheck/(receipt+'.json')).read_text())
            if (manifest[code][2:]!=[receipt,str(f.stat().st_size),digest] or
                doc['receipt']!=receipt or doc['code']!=code or doc['zip_sha256']!=digest):
                raise ValueError('source mismatch '+code)
        size+=f.stat().st_size
    print('verified',len(catalog),'ZIP bytes',size)

def sale_model(ksic,summary,items):
    # Supplement a missing product only when both the sector and a selling
    # activity agree. Do not infer multi-year revenue from orders.
    text=summary[:600]
    if not text or re.search('지주회사|다각화|부동산임대|각사업의주요제품|[2-9]개의?사업부문|업계의현황|수주잔고|진행률|기술이전|방산|조선소|플랜트건설',text):
        return None
    if not re.search('당사|회사는|주요제품|주요사업|주력사업|전문기업',text):return None
    if not re.search('제조|생산|판매|공급|납품|제공|영위|서비스|운영',text):return None
    if ksic.startswith(('58','62','63')) and re.search('계정당|사용자당|인당월|인당과금|계정별과금',text) and re.search('월정액|월요금|월구독|월과금|매월',text):
        return 'seat','업무용 프로그램'
    products=' '.join(re.sub(r'\s+','',r[2]) for r in items if r[4] in ('제품','매출'))[:180]
    if not products or re.search('부동산|의류판매|건강기능식품|주식회사|지분법|수주잔고',products):return None
    matches=set()
    for prefixes,pattern,kind,label in [
        (('26','27','29'),'반도체.{0,12}(검사|테스트|제조|공정|생산).{0,6}(장비|설비)|반도체장비|증착장비','equipment','반도체·화면 생산 장비'),
        (('26','27','29'),'반도체부품|반도체소자|반도체칩|집적회로|실리콘부품|테스트소켓|프로브카드','parts','반도체 관련 부품'),
        (('26','27','28'),'인쇄회로|PCB|MLCC|커넥터|콘덴서|회로기판|전자부품|센서|카메라모듈|LED모듈','parts','전자 부품'),
        (('26','27','28'),'네트워크장비|통신장비|무선통신기기|중계기|안테나','supply','통신 장비'),
        (('26','27'),'CCTV|영상감시|영상보안|보안카메라','supply','영상 보안 장비'),
        (('26','28','30','25','22','29'),'자동차부품|차량용부품|자동차용부품|차체부품|자동차전장|제동장치|조향장치|자동차시트|자동차내장','parts','자동차 부품'),
        (('20','22','24','28'),'음극재|양극재|이차전지소재|전해액|분리막|배터리소재','supply','배터리 소재'),
        (('20','22'),'합성수지|합성고무|석유화학|폴리우레탄|폴리프로필렌|폴리에틸렌|플라스틱원료|화학소재','supply','화학 소재'),
        (('20','22','17'),'포장재|포장용기|골판지|연포장|골판지원지|종이상자','supply','포장재'),
        (('23','24','25'),'철강제품|냉연|스테인리스|스테인레스|열연|특수강|철판|강판|철근|강관|알루미늄|비철금속','supply','금속 소재'),
        (('23','24'),'시멘트|레미콘|건축자재|건축용유리','supply','건축 자재'),
        (('28',),'케이블|전력선|전선|전력기기|변압기|차단기','supply','전력 관련 제품'),
        (('21','27','46'),'의료기기|임플란트|진단키트|의료기구|체외진단|의료소모품','supply','의료 제품'),
        (('21',),'전문의약품|일반의약품|의약품제조|의약품판매|완제의약품|치료제','medicine','의약품'),
        (('10','11'),'음료|유제품|유가공품|우유|면류|과자|라면|냉동식품|제과|가공식품|육가공','repeat','식품·음료'),
        (('20','46','47'),'화장품|스킨케어|기초화장|색조화장','repeat','화장품'),
        (('14','46','47'),'의류|의복|패션의류|캐주얼|아웃도어','repeat','의류'),
        (('47',),'편의점|백화점|대형마트|할인점','store','매장 판매'),
        (('58',),'모바일게임|온라인게임|PC게임|게임서비스|게임개발','game','게임'),
        (('49','50','52'),'화물운송|화물자동차|택배|컨테이너운송','freight','화물 운송'),
        (('85','58'),'수강료|강좌|강의','course','유료 강좌'),
        (('59','90'),'공연티켓|공연매출|콘서트','concert','유료 공연')
    ]:
        if ksic.startswith(prefixes) and re.search(pattern,products,re.I) and re.search(pattern,text,re.I):
            matches.add((model_kind(kind,text),label))
    return matches.pop() if len(matches)==1 else None

def build(source,review,parsed,output,ledger,cache=None,recheck=None,original=None):
    catalog={x[0]:x for x in map(json.loads,source.read_text().splitlines())}
    assert len(catalog)==2446
    sample=set((review/'codes.txt').read_text().strip().split(','))
    rows=defaultdict(list)
    segments=defaultdict(list)
    with (review/'business.csv').open(encoding='utf-8-sig') as f:
        for row in list(csv.reader(f))[1:]:
            assert row[2]==catalog[row[0]][3]
            segments[row[0]].append(row[3:])
    with (review/'candidates.csv').open(encoding='utf-8-sig') as f:
        data=csv.reader(f)
        next(data)
        for r in data:
            rows[r[0]].append(r)
    assert set(rows)==sample and len(sample)==300 and sum(map(len,rows.values()))==2498
    for file in parsed.glob('*.json'):
        x=json.loads(file.read_text())
        code=x['code']
        assert code not in rows and catalog[code][3]==x['receipt']==file.stem
        if cache and hashlib.sha256((cache/(file.stem+'.zip')).read_bytes()).hexdigest()!=x['zip_sha256']:
            raise ValueError('ZIP mismatch '+code)
        rows[code]=x['candidates']
        segments[code]=x['business_review']
    if set(rows)!=set(catalog) or len(catalog)!=2446:
        raise ValueError('incomplete corpus')
    if not (cache and original and recheck):raise ValueError('all source directories required')
    verify_files(catalog,sample,review,cache,recheck,original)
    intros={}
    context={}
    for code,(_,_,_,receipt,*_) in catalog.items():
        payload=json.loads(((recheck if code in sample else parsed)/(receipt+'.json')).read_text())
        context[code]=re.sub(r'\s+','',payload['sections'].get('개요',''))[:600]
        intros[code]=context[code][:360]
    index={}
    counts=defaultdict(Counter)
    with ledger.open('w',encoding='utf-8-sig') as stream:
        w=csv.writer(stream)
        w.writerow(['code','receipt','section','table','row','decision','model'])
        for code,(ticker,name,ksic,receipt,*_) in catalog.items():
            group='300' if code in sample else '2146'
            if not rows[code]:counts[group]['후보 없음']+=1
            counts[group]['처리']+=1
            matches={}
            for r in rows[code]:
                assert r[:2]==[code,receipt] and r[3]==name
                status,pair=classify(r,ksic)
                counts[group][status]+=1
                w.writerow([code,receipt,*r[4:7],status,pair[0] if pair else ''])
                if pair:
                    matches.setdefault(pair,r[4:7])
            if len(matches)>1:
                counts[group]['복수 유형 보류']+=1
            if len(matches)==1 and not representative(rows[code],matches,ksic,segments[code]):
                counts[group]['대표성 보류']+=1
                continue
            if len(matches)==1:
                (kind,label),loc=next(iter(matches.items()))
                adjusted=model_kind(kind,intros[code])
                if adjusted!=kind:
                    counts[group]['납품 전환']+=1
                index[code]=[receipt,adjusted,label,*loc]
                counts[group]['자동 연결 후보']+=1
    for code,(_,_,ksic,receipt,*_) in catalog.items():
        group='300' if code in sample else '2146'
        text=intros[code]
        if any(x[3] in ('연결 외부매출','연결 순매출','연결 부문표') and x[7] for x in segments[code]):
            continue
        if (re.search('순수지주회사|총[2-9]개의사업부문|각사업의주요제품',text)
                or (ksic.startswith(('26','27','28','29')) and
                    any(re.search('건강기능식품|화장품제조|식품제조|의류판매',r[2]) for r in rows[code]))):
            index.pop(code,None)
            continue
        pair=overview(text,ksic)
        old=index.get(code)
        # Keep table matches, except for a clearly identified intermediate material.
        if not pair or (old and pair[1] not in ('반도체·화면 제조용 소재','식품 원료','화장품 원료')):continue
        if not old and len({classify(r,ksic)[1] for r in rows[code]}-{None})>1:continue
        if not old and any(classify(r,ksic)[1] and classify(r,ksic)[1][0] in ('contract','orders') for r in rows[code]):continue
        index[code]=[receipt,*pair,'개요',0,0]
        counts[group]['개요 사용']+=1
    # Each entry contains a controlled label and evidence coordinates only.
    output.write_text('const FinoteBusinessEvidence={\n'+',\n'.join(json.dumps(k)+':'+json.dumps(v,ensure_ascii=False) for k,v in sorted(index.items()))+'\n};\n')
    parts={}
    for code,lines in sorted(segments.items()):
        detail=breakdown(lines)
        if detail:
            for item in detail[2]:
                item[1]=model_kind(item[1],intros[code])
            parts[code]=[catalog[code][3],*detail]
    with output.open('a') as js:
        js.write('const FinoteBusinessParts={\n'+',\n'.join(json.dumps(k)+':'+json.dumps(v,ensure_ascii=False) for k,v in parts.items())+'\n};\n')
    signals={}
    for code,(_,_,ksic,receipt,*_) in catalog.items():
        if code in parts or any(x[3].startswith('연결') and x[7] for x in segments[code]):continue
        pair=sale_model(ksic,context[code],rows[code])
        if pair and (code not in index or (pair[0]=='seat' and index[code][1]=='services')):
            signals[code]=[receipt,*pair]
    with output.open('a') as js:
        js.write('const FinoteBusinessSignals={\n'+',\n'.join(json.dumps(k)+':'+json.dumps(v,ensure_ascii=False) for k,v in sorted(signals.items()))+'\n};\n')
    print(json.dumps(counts,ensure_ascii=False))
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for arg in ['source','review','parsed','output','ledger']:
        p.add_argument(arg,type=Path)
    for arg in ['--cache','--original','--recheck']:
        p.add_argument(arg,type=Path,required=True)
    build(**vars(p.parse_args()))

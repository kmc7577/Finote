"""Offline. Read collector v4.6 outputs. Never publish a filing body or a candidate cell."""
from pathlib import Path
import argparse, csv, json, re
from collections import Counter, defaultdict

# Both industry and a product cell must support a family. Never infer a brand.
RULES = [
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
    ('28', '리튬|배터리|전지|전극|분리막|음극재|양극재|전구체|충전지', '배터리 관련 제품', 'supply'),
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
CATEGORIES.update({'면제품류':('라면 등 면 제품','repeat'),'양념소스류':('양념과 소스','repeat'),
                   '소맥분':('밀가루','supply'),'공연':('공연','concert'),
                   'EV전지':('전기차 배터리','supply'),'납축전지':('납축 전지','supply')})

def build(source,review,parsed,output,ledger):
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
        rows[code]=x['candidates']
        segments[code]=x['business_review']
    index={}
    counts=defaultdict(Counter)
    with ledger.open('w',encoding='utf-8-sig') as stream:
        w=csv.writer(stream)
        w.writerow(['code','receipt','section','table','row','decision','model'])
        for code,(ticker,name,ksic,receipt,*_) in catalog.items():
            group='300' if code in sample else '2146'
            if code not in rows:continue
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
            if len(matches)==1:
                (kind,label),loc=next(iter(matches.items()))
                index[code]=[receipt,kind,label,*loc]
                counts[group]['자동 연결 후보']+=1
    # Each entry contains a controlled label and evidence coordinates only.
    output.write_text('const FinoteBusinessEvidence={\n'+',\n'.join(json.dumps(k)+':'+json.dumps(v,ensure_ascii=False) for k,v in sorted(index.items()))+'\n};\n')
    parts={}
    for code,lines in sorted(segments.items()):
        detail=breakdown(lines)
        if detail:
            parts[code]=[catalog[code][3],*detail]
    with output.open('a') as js:
        js.write('const FinoteBusinessParts={\n'+',\n'.join(json.dumps(k)+':'+json.dumps(v,ensure_ascii=False) for k,v in parts.items())+'\n};\n')
    print(json.dumps(counts,ensure_ascii=False))
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for arg in ['source','review','parsed','output','ledger']:
        p.add_argument(arg,type=Path)
    build(**vars(p.parse_args()))

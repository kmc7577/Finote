'use strict'

// FY2025 DART. Figures below are in thousands unless explicitly converted.
// Apply once, before hashing the new catalogue. Never patch a saved input.
const assert = require('node:assert/strict')
const thousand = 1_000, million = 1_000_000
const antennas = '선박용 안테나 등 별도 판매 상품'
const sleep = '불면증 치료제'
const bone = '골다공증 치료제'

function revise(d, group, patch) {
  const questions = d.questions.filter(q => q.active && q.group === group)
  assert(questions.length, d.code + ' ' + group)
  for (const q of questions) {
    Object.assign(q, patch)
    q.review = q.driver + ' 변화. ' + q.scope
  }
  return questions
}

// Compare the same business's sales and operating result. The denominator for
// the proxy margin can include intercompany business. It is never a sales base.
function segment(d, groups, segment, sales, profit, table) {
  const variableBaseWon = sales * thousand
  const variableWon = (sales - profit) * thousand
  const why = '외부 판매의 이익률을 따로 알 수 없어 내부 거래를 포함한 ' + segment +
    ' 영업이익률 ' + (100 * profit / sales).toFixed(2) + '%를 썼어요. (2025년 ' + table + ')'
  d.cost.groups ??= {}
  for (const group of groups) {
    d.cost.groups[group] = {rule:'margin', ok:true, segment, variableBaseWon, variableWon, why}
  }
  d.cost.why = '사업마다 남는 돈이 달라서 매출이 바뀐 만큼 해당 사업의 비용도 같은 비율로 바꿨어요. 실제 거래 조건이 다르면 이익도 달라질 수 있어요.'
}

function add(d, key, template, calibration, details) {
  const id = d.code + '-q513-' + key
  assert(!d.questions.some(q => q.id === id))
  assert.equal(calibration.horizon, 24)
  assert.equal(calibration.parts, 1)
  d.questions.push({
    id, oldIds:[], kind:'sales', active:true, profit_on_hold:false,
    axis:template.axis, driver_key:template.driver_key, choices:[...template.choices],
    account:'해당 상품군의 매출', calc:'가정', researchIds:[],
    calibration:structuredClone(calibration), ...details,
    review:details.driver + ' 변화. ' + details.scope
  })
}

function medicine(d, key, details) {
  const template = d.questions[0]
  const series = template.calibration.fallback ?? template.calibration
  assert.equal(series.series, 'ARG32')
  assert.equal(template.driver_key, 'volume')
  add(d, key, template, {
    ...series,
    limit:'국내 의약품 전체의 실질 판매 변화여서 이 약의 처방 건수와 다를 수 있어요. 감소 사례가 적어 양방향 변화 크기를 썼어요.'
  }, details)
}

function handok(d) {
  d.reviewNotice = '스틸녹스는 한독이 계속 공급한다고 가정해요. 계약이 언제 끝나는지는 공개되지 않았어요.'
  medicine(d, 'sleep', {
    group:sleep, product:'한독 스틸녹스', driver:'스틸녹스 처방 건수', base_won:12_437 * million,
    source:'Ⅱ 주요 제품 표 35 스틸녹스 12,437백만 원, 주요계약 8번 표 80, 매출실적 표 2025 내수',
    question:'한독이 공급하는 불면증 약 스틸녹스가 더 많이 처방될까요?',
    lead:'잠을 못 자서 진료받는 사람이 늘면 처방이 늘 수 있어요. 의사가 다른 약이나 약을 쓰지 않는 치료를 권할 수도 있어요.',
    scope:'한독 본사의 스틸녹스 국내 판매에만 반영해요. 계약이 이어지고 처방당 수량과 가격은 같다고 봐요. 외부 판매 변화만 더하고 솔리안과 판촉 수수료는 그대로 둬요.'
  })
}

function ckd(d) {
  d.intro = '종근당은 프롤리아주 같은 골다공증 약과 콜레스테롤·혈압·속쓰림 치료제 등을 병원과 약국, 도매상에 팔아요. 2025년 연결 실적을 기준으로 2027년을 전망해요.'
  d.reviewNotice = '골다공증 약 두 가지는 함께 봐요. 한 약에서 다른 약으로 바꾼 처방은 새 수요로 더하지 않아요.'
  medicine(d, 'bone', {
    group:bone, product:'프롤리아주·이베니티', driver:'골다공증 약 처방 건수',
    base_won:(146_718 + 24_746) * million,
    source:'Ⅱ 표 31 골다공증 치료제 프롤리아주 146,718 + 이베니티 24,746백만 원. 표 33·63, Ⅲ 연결 표 156 대조',
    question:'종근당의 골다공증 약 프롤리아주와 이베니티의 전체 처방 건수가 늘까요?',
    lead:'검사로 골다공증을 발견해 치료를 시작하는 사람이 늘 수 있어요. 다른 회사 약을 처방받으면 이 두 약의 처방은 줄 수 있어요.',
    scope:'두 약의 매출에만 적용해요. 약별 비중과 한 번에 쓰는 양, 실제 납품 가격은 같다고 봐요. 건강보험에서 정한 약값이 바뀌어도 그만큼 더 받는다고 계산하지 않아요.'
  })
}

function samyung(d) {
  d.intro = '삼영이엔씨는 배에서 쓰는 통신기와 항해 장비를 만들고 안테나 같은 상품도 따로 팔아요. 2025년 별도 실적을 기준으로 2027년을 전망해요.'
  d.reviewNotice = '안테나는 따로 판매한 상품에만 반영해요. 방산 장비는 2027년에 넘길 금액을 알 수 없어 2025년 매출을 유지해요.'
  d.cost.limit = '안테나 등 사서 되파는 상품에도 전체 원가와 판매 관련 비용의 비율을 써요. 직접 만드는 장비보다 매입 비용 비중이 높으면 이익을 크게 잡을 수 있어요.'
  revise(d, '선박용 통신·안전 장비', {
    scope:'삼영이엔씨가 만든 선박용 통신·안전 장비만 계산해요. 따로 파는 안테나와 항해 장비, 방산 계약은 제외해요.'
  })
  const item = {
    group:antennas, product:'따로 파는 선박용 안테나 등', base_won:2_789 * million,
    source:'Ⅱ 표 24·48 상품 안테나 외 내수 1,679 + 수출 1,110백만 원, 표 52 판매방법, 표 54·Ⅺ 표 417 계약 대조',
    scope:'선박용 안테나를 예로 들어 따로 사서 되파는 상품 전체에 적용해요. 상품 구성은 그대로 두고 직접 만든 통신기와 방산 계약의 안테나 장치는 제외해요.'
  }
  const [vol, price] = d.questions
  assert.equal(vol.calibration.series, 'AV309513AA')
  assert.equal(price.calibration.series, 'AP309513AA')
  add(d, 'antenna-volume', vol, {
    ...vol.calibration, limit:'국내 판매와 안테나 이외 상품은 다르게 움직일 수 있어요. 감소 사례가 적어 양방향 변화 크기를 썼어요.'
  }, {
    ...item, driver:'안테나 등 상품 판매량', question:'삼영이엔씨가 통신기와 따로 파는 선박용 안테나가 더 많이 팔릴까요?',
    lead:'배에서 통신기는 그대로 두고 고장 난 안테나만 바꿀 수 있어요. 기존 안테나가 잘 작동하면 더 오래 쓸 수 있어요.'
  })
  add(d, 'antenna-price', price, {
    ...price.calibration, limit:'무선 장비를 만드는 회사의 가격과 안테나를 사서 되파는 가격은 다를 수 있어요. 증가 사례가 적어 양방향 변화 크기를 썼어요.'
  }, {
    ...item, driver:'같은 안테나의 판매가격', question:'삼영이엔씨가 따로 파는 같은 규격의 선박용 안테나 한 개 가격이 오를까요?',
    lead:'안테나를 사 오는 값이 오르면 판매가도 오를 수 있어요. 같은 규격의 다른 제품을 쉽게 구할 수 있으면 값을 깎아 줄 수도 있어요.'
  })
}

function farmsco(d) {
  d.reviewNotice = '사료와 식품은 그룹 밖에 판 금액만 바꿔요. 하이포크를 예로 들어 식품 전체를 전망해요.'
  d.recommendationReason = '사료와 돼지고기 가격에 따라 한 해 이익이 달라질 수 있어 순자산과 수익성을 함께 살펴봐요.'
  const source = 'Ⅲ 연결 주석 32 표 849 고객과의 계약에서 생기는 수익, 표 835 및 주석 41 표 1024 대조'
  revise(d, 'feed', {
    source:source + ' · 사료 969,631,056천 원', base_won:969_631_056 * thousand,
    scope:'외부 고객에게 판 사료에만 적용해요. 그룹 안에서 키우는 돼지에게 먹인 사료나 돼지고기 판매는 제외해요.'
  })
  const [pork] = revise(d, 'pork', {
    source:source + ' · 식품 474,466,149천 원', base_won:474_466_149 * thousand,
    scope:'하이포크를 예로 들어 외부 고객에게 판 식품 전체에 적용해요. 한 번에 사는 양과 제품 비중은 유지하고 사료와 살아 있는 돼지의 가치 변화는 제외해요.'
  })
  pork.question = '하이포크 같은 팜스코 돼지고기를 사는 전체 횟수가 늘까요?'
  pork.lead = '집에서 고기를 자주 구워 먹으면 다시 사는 날이 빨라져요. 다른 회사 고기로 바꾸거나 집에서 덜 먹으면 구매가 줄 수 있어요.'
  segment(d, ['feed'], '사료 사업', 1_092_932_614, 55_988_231, '연결 표 1024')
  segment(d, ['pork'], '식품 사업', 475_237_939, 1_417_325, '연결 표 1024')
}

function cubic(d) {
  d.reviewNotice = '실내 가공은 자회사에 판 금액을 뺐어요. 남은 조정액 약 1.42억 원은 어느 쪽 거래인지 몰라 두 사업의 합계가 회사 매출보다 조금 커요.'
  const [outer] = revise(d, 'exterior', {
    base_won:204_389_954 * thousand, source:'Ⅱ 표 27 외장재 및 Ⅲ 연결 표 76 삼신화학공업 매출 204,389,954천 원, 별도 표 224 원재료 거래 대조',
    scope:'그릴 등 외장재는 자회사 전체 매출을 기준으로 외부 납품만 달라진다고 봐요. 본사가 산 원재료의 품목을 몰라 따로 빼지 않아 효과가 클 수 있어요.'
  })
  outer.question = '한국큐빅의 자회사가 자동차 그릴 같은 외장 부품을 더 많이 납품할까요?'
  const [inner] = revise(d, 'interior', {
    base_won:(28_753_686 - 5_776_157) * thousand,
    source:'Ⅱ 표 27 내장재, Ⅲ 연결 표 76 본사 매출 28,753,686 − 별도 주석 30 표 224 삼신화학공업 매출 5,776,157천 원',
    scope:'본사 매출을 실내 부품 가공으로 봐요. 자회사에 판 금액은 빼고 남은 금액으로 외부 가공 매출을 추정했어요. 외장재에는 이 답을 쓰지 않아요.'
  })
  inner.question = '다른 회사가 한국큐빅에 무늬를 넣어 달라고 맡기는 자동차 실내 부품이 늘까요?'
  segment(d, ['interior'], '본사 실내 가공', 28_753_686, 3_450_217, '연결 표 76')
  segment(d, ['exterior'], '자회사 외장재', 204_389_954, 4_482_081, '연결 표 76')
}

function daesang(d) {
  d.reviewNotice = '식품과 원료 모두 그룹 안에서 판 금액까지 포함한 매출을 기준으로 삼아요. 외부 판매만 달라진다고 봐서 효과가 실제보다 클 수 있어요.'
  d.recommendationReason = '식품 구매 횟수와 다른 회사에 파는 원료의 양을 따로 봐요. 순손실로 한 해 이익을 비교하기 어려워 순자산을 기준으로 삼아요.'
  const source = 'Ⅲ 연결 주석 4 표 210 및 주석 32 표 872 식품 3,817,220 + 소재 1,460,452 − 조정 876,367백만 원'
  const [food] = revise(d, '식품', {source,
    scope:'종가 김치와 청정원 장류로 식품 전체를 대표해요. 한 번에 사는 양과 제품 구성을 유지해요. 내부 거래를 포함한 매출에 답을 적용하고 외부 판매 증감만 더해요.'})
  food.question = '종가 김치나 청정원 장류 같은 대상 식품을 사는 전체 횟수가 늘까요?'
  food.lead = '김치를 직접 담그던 집이 사 먹기 시작하거나 단골이 더 자주 살 수 있어요. 다른 브랜드로 옮기면 구매가 줄 수 있어요.'
  const [material, price] = revise(d, '식품 소재', {source,
    scope:'전분과 전분당으로 라이신 등 소재 전체를 대표해요. 내부 거래를 포함한 매출을 기준으로 외부 납품만 바꿔요. 대상 식품에 쓴 원료는 다시 더하지 않아요.'})
  material.question = '다른 식품 회사들이 대상의 전분이나 감미료 같은 원료를 더 많이 살까요?'
  price.question = '대상이 다른 회사에 파는 같은 양의 전분당 가격이 오를까요?'
  segment(d, ['식품'], '식품 사업', 3_817_220_000, 115_745_000, '연결 표 210')
  segment(d, ['식품 소재'], '소재 사업', 1_460_452_000, 54_039_000, '연결 표 210')
}

function hyosung(d) {
  d.reviewNotice = '타이어 보강재로 산업자재 전체를, 의류용 실로 섬유 전체를 전망해요. 내부 거래를 포함한 금액이 기준이라 외부 판매 효과가 실제보다 클 수 있어요.'
  const source = 'Ⅱ 표 61 및 Ⅲ 연결 주석 5 표 206 산업자재 3,431,123 + 섬유 341,123 + 기타 84,296 − 조정 573,497백만 원, 주석 29 표 895 대조'
  revise(d, 'industrial', {source,
    scope:'타이어 보강재를 예로 들어 에어백 원단 등 산업자재 전체에 적용해요. 내부 거래를 포함한 매출을 기준으로 외부 판매만 바꾸고 섬유와 필름은 제외해요.'})
  const [, price] = revise(d, 'textile', {source,
    scope:'크레오라를 예로 들어 폴리에스터와 스판덱스 등 섬유 전체에 적용해요. 내부 거래를 포함한 매출을 기준으로 외부 판매만 바꾸고 산업자재와 필름은 제외해요.'})
  price.question = 'HS효성첨단소재가 같은 양과 굵기의 크레오라 실을 팔고 받는 가격이 오를까요?'
  price.lead = '비슷하게 늘어나는 실이 많으면 옷을 만드는 회사가 값을 깎을 수 있어요. 필요한 실을 구하기 힘들면 더 내고 살 수도 있어요.'
  segment(d, ['industrial'], '산업자재', 3_431_123_000, 127_480_000, '연결 표 206')
  segment(d, ['textile'], '섬유', 341_123_000, 35_447_000, '연결 표 206')
}

function dongwha(d) {
  d.reviewNotice = '베트남 약국은 적자였어요. 더 팔 때 비용이 얼마나 늘지 몰라 약국 매출은 그대로 두고, 약과 의료기기를 구분해 계산해요.'
  const source = 'Ⅱ 제품 표 31·매출 표 38, Ⅲ 연결 영업부문 표 101'
  revise(d, '소화제', {source:source + ' 활명수류 82,617백만 원', calc:'가정',
    scope:'까스활명수를 예로 들어 활명수류 전체에 반영해요. 다른 소화제나 베트남 약국에서 다시 판 금액에는 적용하지 않아요.'})
  revise(d, '감기약', {source:source + ' 판콜류 57,858백만 원', calc:'가정',
    scope:'판콜에이와 판콜에스의 비중은 그대로 두고 판콜류 판매에만 적용해요. 베트남 약국 판매는 따로 더하지 않아요.'})
  const [implant] = revise(d, '정형외과 의료기기', {source:source + ' 정형외과용 임플란트 26,245백만 원', calc:'가정',
    scope:'정형외과 수술용 임플란트의 국내 판매와 수출에만 반영해요. 다른 의료기기와 약은 제외해요.'})
  implant.question = '뼈나 관절 수술에 쓰는 동화약품그룹의 임플란트가 더 많이 팔릴까요?'
  segment(d, ['소화제','감기약','상처 치료제','잇몸약'], '제약업', 388_156_091, 6_339_124, '연결 표 101')
  segment(d, ['정형외과 의료기기'], '의료기기 제조업', 28_262_498, 3_930_417, '연결 표 101')
}

function hyundai(d) {
  d.reviewNotice = '새 차는 현대차 본사의 판매액을 기준으로 봐요. 해외 법인이 다시 판 금액과 부품·정비는 따로 더하지 않아요. 할부와 리스는 별도로 봐요.'
  const scope = '본사 판매액에는 계열사 공급도 들어 있어요. 계열사 거래를 유지하고 외부 판매만 변한다고 봐요. 해외 법인 재판매와 부품·정비·금융은 제외해요.'
  const [car] = revise(d, '개인용 신차', {
    source:'Ⅱ 표 83 본사 승용 20,546,829 + RV 40,474,018백만 원, Ⅲ 연결 표 1157 차량 순매출과 구분',
    scope:'승용차와 SUV 등 신차에 적용해요. 한 사람이 사는 대수와 차종 비중은 유지해요. ' + scope})
  car.question = '현대차의 새 승용차나 SUV를 사는 사람이 늘까요?'
  const [truck, price] = revise(d, '사업용 차량', {
    source:'Ⅱ 표 83 본사 소형상용 3,977,332 + 대형상용 3,842,103백만 원, Ⅲ 연결 표 1157 차량 순매출과 구분',
    scope:'밴과 트럭을 예로 들어 상용차 전체를 전망해요. ' + scope})
  truck.question = '일할 때 쓰는 현대차의 새 밴이나 트럭이 더 많이 팔릴까요?'
  price.question = '현대차가 같은 크기와 사양의 밴이나 트럭 한 대를 팔고 받는 가격이 오를까요?'
}

function kt(d) {
  d.intro = 'KT는 휴대폰과 인터넷, TV 요금을 받고 통신 기기도 팔아요. 기업의 통신과 전산 업무도 도와요. 2025년 연결 실적을 기준으로 2027년을 전망해요.'
  d.reviewNotice = '통신 요금과 기기값을 나눠요. KT가 기기를 사 오는 데도 돈이 들어서 판매 대수가 늘어도 이익은 조금만 늘어요.'
  const group='통신 기기 판매'
  const annual=2_845_442*million
  const sales=(6375+6411+9291+6377)*100*million
  const purchases=(6612+6267+9303+6224)*100*million
  assert(Math.abs(annual-sales)<200*million)
  d.cost.groups = {[group]:{ok:true,rule:'margin',segment:'KT 본사 단말',variableBaseWon:sales,variableWon:purchases,
    why:'기기 판매액의 99.83%를 구입비로 봐요. 수수료와 지원금은 그대로 둬요. 지원금이 늘면 이익이 오히려 줄 수 있어요.'}}
  d.cost.why='통신 서비스는 전사 비용률을 유지해요. 기기는 판매 대수에 맞춰 구입비만 바꿔요.'
  add(d,'devices',d.questions[0],{
    series:'ARG131',rates:[-0.0551111,-0.0254477,0,0.0355561,0.0516627,0,0],grade:'가정',
    method:'겹치지 않는 구간의 25·75백분위',why:'국내 통신기기의 물가 영향을 뺀 판매 규모가 2년 동안 얼마나 변했는지 참고했어요.',
    limit:'국내 시장의 변화여서 KT의 판매 대수와 다를 수 있어요. 감소 구간이 적어 양쪽 방향의 변화를 참고했어요.',
    n:5,source:'한국은행 ECOS 901Y100/A/1999/2025/G131/T2',horizon:24,down:2,up:3,parts:1,
    version:'Q4.4-v1',pooled:[-1],years:[2013,2016,2019,2022,2025]
  },{
    group,product:'휴대폰 등 통신 기기',driver:'기기 판매 대수',driver_key:'volume',axis:'quantity',base_won:annual,
    source:'KT 2025년 사업보고서 Ⅱ 표 91 및 별도 주석 25 재화 판매, 4Q25 실적 발표 13쪽 별도 단말수익·구입비 4개 분기',
    question:'KT가 휴대폰 같은 통신 기기를 더 많이 팔까요?',
    lead:'새 휴대폰을 살 때 KT에서 요금제와 함께 살 수 있어요. 기기를 따로 사서 KT에 가입할 수도 있어요.',
    scope:'KT 본사의 통신 기기 판매만 바꿔요. 기기 종류별 비중과 대당 가격, 내부 거래는 유지하고 요금은 따로 계산해요.'
  })
  const source = 'Ⅳ 영업실적 KT 별도 사업별 매출, Ⅱ 표 91·Ⅲ 별도 주석 2.22 및 표 1999 재화 판매와 구분'
  const [, mobile] = revise(d, '이동통신', {source:source + ' · 무선 7조 1,554억 원',
    scope:'휴대폰 요금제로 로밍과 알뜰폰 망 제공을 포함한 본사 무선 서비스 전체를 전망해요. 묶어 판 기기값은 제외하고 한 사람당 회선 수는 유지해요.'})
  mobile.question = '기기값을 빼고 같은 KT 휴대폰 요금제에 매달 내는 돈이 오를까요?'
  revise(d, '유선 인터넷', {source:source + ' · 초고속인터넷 2조 5,335억 원',
    scope:'가정에서 쓰는 인터넷으로 본사 초고속인터넷 사업을 대표해요. 내부 거래는 유지하고 휴대폰과 TV 요금은 빼요.'})
  revise(d, 'TV·미디어', {source:source + ' · 미디어 2조 1,189억 원',
    scope:'인터넷 TV 가입 가구 수로 본사 미디어 사업을 전망해요. 가구당 요금과 유료 영상 구매액은 그대로 두고 인터넷 이용료와 기기값은 제외해요.'})
}

function tsci(d) {
  d.reviewNotice = '보안 장비를 팔 때와 장비 관리를 맡을 때 받는 돈을 나눠요. 다른 전산 서비스는 계약별 매출과 비용을 구분하기 어려워 그대로 둬요.'
  const [q] = revise(d, 'maintenance', {calc:'가정',
    source:'Ⅱ 표 50 유지보수 3,480,228 + 서비스 수입 17,229,705 = Ⅲ 연결 주석 24 표 246 유지보수 20,709,933천 원, 원가 표 248 대조',
    scope:'장비 관리로 따로 표시한 매출에만 적용해요. 회사당 관리 계약 수와 요금은 그대로 두고, 장비 판매와 별도 서비스 수입은 빼요.'})
  q.question = '티사이언티픽에 기존 보안 장비의 점검과 수리를 맡기는 회사가 늘까요?'
  q.lead = '보안 장비를 계속 쓰려면 점검이 필요해요. 밖에 맡기는 회사도 있고 직원이 직접 관리하는 회사도 있어요.'
}

function kakao(d) {
  const [q] = revise(d, '모빌리티', {
    source:'Ⅲ 연결 영업부문 표 336·338 카카오모빌리티 739,311,256 − 그룹 안 거래 13,196,795천 원',
    scope:'카카오 T 택시 호출을 예로 들어 주차 등 이동 서비스 전체의 외부 매출에 적용해요. 이용 한 번에 회사가 받는 금액과 서비스 비중은 유지해요.'})
  q.question = '카카오 T에서 택시를 타거나 주차하는 등 유료 서비스를 쓰는 전체 횟수가 늘까요?'
  q.lead = '막차가 끊긴 뒤 택시를 부르거나 주차장을 찾는 사람이 늘 수 있어요. 버스나 지하철을 이용하면 두 서비스 모두 덜 쓸 수 있어요.'
  q.calibration = {
    version:'Q5.13', grade:'가정', horizon:24, parts:1, series:'ASI51ACAB',
    source:'한국은행 ECOS 901Y038/A/1999/2025/I51ACAB/2',
    method:'겹치지 않는 24개월 구간의 25·75백분위',
    why:'택시 이용에 가까운 국내 육상 여객 운송업의 실질 생산 변화를 참고했어요.',
    limit:'버스 등도 들어 있어 카카오 T의 실제 이용 횟수와 달라요. 증가 사례가 적어 양방향 변화 크기를 썼어요.',
    n:8, up:2, down:6, pooled:[1], years:[2004,2007,2010,2013,2016,2019,2022,2025],
    rates:[-0.04808077050171625,-0.02352345430835212,0,0.024534147818286688,0.06063194788706599,0,0]
  }
  revise(d, '디지털 만화', {source:'Ⅲ 연결 영업부문 표 338 픽코마 597,541,105 − 그룹 안 거래 23,329,538천 원'})
}

const updates = {
  '000020':dongwha, '002390':handok, '005380':hyundai, '030200':kt, '035720':kakao,
  '057680':tsci, '065570':samyung, '185750':ckd, '001680':daesang, '021650':cubic,
  '036580':farmsco, '298050':hyosung
}
module.exports = d => {
  if (updates[d.code]) {
    assert.equal(d.engineEnd, '2025-12-31')
    updates[d.code](d)
  }
  return d
}

module.exports.mix = (code, record) => {
  if (code === '030200') return {
    receipt:'20260323001553',end:'2025-12-31',scope:'CFS',sales:28_244_161*million,
    groups:{'이동통신':7_155_400*million,'유선 인터넷':2_533_500*million,'TV·미디어':2_118_900*million,'통신 기기 판매':2_845_442*million},
    rows:[
      {name:'금융·위성방송·부동산 등과 내부 거래 조정 합계',amount:(28_244_161-19_324_024)*million},
      {name:'기업 통신·집전화 등 본사 서비스',amount:(16_478_582-7_155_400-2_533_500-2_118_900)*million}
    ],
    rounding:0,source:'Ⅱ 표 44·91 및 Ⅳ 본사 사업별 실적, 연결 영업부문 주석',
    note:'본사 매출에서 외부 판매 변화만 반영해요. 금융 등에는 그룹 안에서 주고받은 금액을 한 번 빼고 남은 금액을 표시했어요.'
  }
  if (code === '185750') return {
    receipt:'20260318001376', end:'2025-12-31', scope:'CFS', sales:1_692_403_990_000,
    groups:{
      '혈중 콜레스테롤 치료제':143_692_000_000, '혈압 치료제':106_845_000_000,
      '위식도역류 치료제':76_804_000_000, [bone]:171_464_000_000
    },
    rows:[
      {name:'뇌혈관 질환 치료제 글리아티린', amount:80_633_000_000},
      {name:'당뇨병 약 자누비아 등', amount:74_252_000_000},
      {name:'간장 질환 치료제 고덱스', amount:71_780_000_000},
      {name:'이모튼·타크로벨 등 나머지 공개 품목', amount:485_692_000_000},
      {name:'품목을 따로 밝히지 않은 매출', amount:481_243_000_000}
    ],
    rounding:-1_010_000, source:'Ⅱ 표 31 완제의약품 제품 및 상품, Ⅲ 연결 표 156',
    note:'같은 병에 쓰여도 질문에 나온 약만 바꿔요. 품목별 금액은 백만 원 단위로 반올림했어요.'
  }
  if (code === '036580') return {
    receipt:'20260320000233', end:'2025-12-31', scope:'CFS', sales:1_554_134_930_000,
    groups:{feed:969_631_056_000, pork:474_466_149_000},
    rows:[
      {name:'가축을 길러 판매하는 사업', amount:100_545_230_000},
      {name:'임대 등 기타', amount:6_248_479_000},
      {name:'가축 등의 평가이익', amount:3_244_020_000}
    ],
    rounding:-4000, source:'Ⅲ 연결 주석 32 표 849·835 고객계약수익과 생물자산 평가이익',
    note:'사료와 식품은 그룹 안에서 주고받은 금액을 뺀 뒤의 매출이에요.'
  }
  if (code === '002390' || code === '065570') {
    const [name, group, amount] = code === '002390'
      ? ['불면증약 스틸녹스',sleep,12_437_000_000]
      : ['안테나 등 판매',antennas,2_789_000_000]
    const i = record.rows.findIndex(r => r.name === name && r.amount === amount)
    assert(i >= 0 && !(group in record.groups))
    record.rows.splice(i, 1)
    record.groups[group] = amount
  }
  return record
}

'use strict';

// Q5.15. Inputs are individual working copies of the studies and mix records.
// No archived study (including studies used only for a calibration) is edited.
const assert = require('node:assert/strict');
const transport = Math.round(1_751_412_047_000 * (32_924 / 2_080_581));
const newGroups = {
  '038680': ['설치 완료 등 용역', '전산 시스템 설치', 26_179_320_297],
  '102950': ['퓨리토피아', '공기살균정화기', 1_607_000_000],
  '267290': ['냉난방·수송·열병합·연료전지용 등', '수송용 도시가스', transport, '냉난방·열병합·연료전지용 등'],
};

function mix(code, record) {
  if (!newGroups[code]) return record;
  const [row, group, amount, remainder] = newGroups[code];
  if (record.groups[group] === amount) return record;
  const index = record.rows.findIndex(r => r.name === row);
  assert(index >= 0 && !Object.hasOwn(record.groups, group), code);
  const balance = record.rows[index].amount - amount;
  if (remainder) {
    assert(balance > 0);
    record.rows[index] = { name: remainder, amount: balance };
    record.note = '가스 판매액에서 산업용·가정용·일반용·수송용 추정액을 뺐어요. 나머지 용도별 매출은 확인하기 어려워요.';
    record.source = record.source.replace('질문 3개', '질문 4개').replace('표 629', '원문 표 632');
  } else {
    assert.equal(balance, 0);
    record.rows.splice(index, 1);
  }
  record.groups[group] = amount;
  return record;
}

// Follow the existing directional quartiles. A direction with fewer than
// three observations borrows magnitudes from both sides, explicitly disclosed.
function historical(first, levels, why, source, limit) {
  const changes = levels.slice(2).map((v,i) => v / levels[i] - 1);
  const quantile = (v,p) => {
    const i = (v.length-1) * p;
    return v[Math.floor(i)] + (v[Math.ceil(i)]-v[Math.floor(i)]) * (i % 1);
  };
  const pooled = [];
  function side(direction) {
    const same = changes.filter(x => x * direction > 0);
    if (same.length < 3) pooled.push(direction);
    const values = (same.length < 3 ? changes : same).map(Math.abs).sort((a,b) => a-b);
    return [quantile(values, .25), quantile(values, .75)];
  }
  const [smallDown, bigDown] = side(-1);
  const [smallUp, bigUp] = side(1);
  const down = changes.filter(x => x < 0).length;
  const up = changes.filter(x => x > 0).length;
  for (const sign of pooled) {
    const n = sign === 1 ? up : down;
    limit += ' ' + (sign === 1 ? '증가' : '감소') + ' 사례가 ' + n + '건이라 전체 변동 폭으로 가정했어요.';
  }
  return {
    version: 'Q5.15', grade: '가정', horizon: 24, parts: 1, n: changes.length, down, up,
    years: changes.map((_,i) => first + i + 2), pooled, why, source, limit,
    method: '해마다 2년 전과 비교한 변화 폭의 25·75백분위예요. 기간이 겹쳐요.',
    rates: [-bigDown, -smallDown, 0, smallUp, bigUp, 0, 0],
  };
}

function add(d, example, slug, overrides, calibration, index = d.questions.length) {
  const q = structuredClone(example);
  const spec = newGroups[d.code];
  if (spec) Object.assign(q, { group: spec[1], base_won: spec[2] });
  Object.assign(q, {
    id: d.code + '-q515-' + slug, oldIds: [], researchIds: [], calc: '가정',
    calibration: structuredClone(calibration),
  }, overrides);
  assert(!d.questions.some(other => other.group === q.group && other.driver_key === q.driver_key));
  d.questions.splice(index, 0, q);
}

const patches = {
  '038680'(d, [contracts, fee, deliveries, price]) {
    deliveries.question = '에스넷이 기업에 납품을 마친 전산 시스템이 더 많아질까요?';
    deliveries.lead = '여러 지점에서 서버를 한꺼번에 바꾸면 납품이 늘 수 있어요. 기존 서버를 더 오래 쓰면 줄 수 있어요.';
    price.question = '에스넷이 같은 전산 시스템을 팔고 받는 제품값이 오를까요?';
    deliveries.scope = price.scope = '납품을 마칠 때 한꺼번에 매출로 잡은 제품만 봐요. 설치비와 유지보수료, 진행 단계마다 받는 돈은 빼요.';
    contracts.scope = fee.scope = '계약 기간에 걸쳐 받는 관리 요금만 봐요. 장비 판매와 처음 설치할 때 받는 돈은 빼요.';
    add(d, fee, 'install-price', {
      driver: '같은 작업의 설치비', product: '에스넷의 전산 시스템 설치 서비스',
      question: '에스넷이 같은 프로그램을 설치해 주고 받는 설치비가 오를까요?',
      lead: '현장에 갈 기술자를 구하기 어려우면 설치비가 오를 수 있어요. 원격으로 쉽게 설치할 수 있으면 내려갈 수도 있어요.',
      source: '20260317000794 Ⅲ 연결 주석 2.19 소프트웨어 판매와 설치용역 구분, 25(1) 표159 한 시점 용역매출 26,179,320,297원',
      scope: '작업을 마칠 때 받는 용역비를 설치비로 대표해요. 설치 건수는 그대로 두고 제품값과 정기 관리비는 빼요.',
    }, { ...fee.calibration, limit: '프로그램 설치 외에 다른 전산 서비스도 포함한 가격이에요.' });
  },

  '088910'(d, [volume, price, byproduct]) {
    volume.driver = '손질한 닭고기 판매량';
    volume.lead = '치킨집과 급식소에서 닭고기 메뉴를 자주 내면 주문이 늘어요. 돼지고기나 생선으로 바꾸면 줄 수 있어요.';
    volume.scope = price.scope = '직접 손질해 파는 닭고기만 봐요. 살아 있는 닭과 병아리, 사료 원료는 빼요.';
    byproduct.question = '동우팜투테이블이 같은 양의 닭 부산물을 사료 회사에 파는 값이 오를까요?';
    byproduct.driver = '같은 양의 사료 원료 가격';
    byproduct.scope = '닭을 손질하고 나온 사료 원료만 봐요. 외부에 파는 양은 따로 확인하기 어려워 그대로 둬요.';
    byproduct.source += ' · Ⅱ 표29 부산물(단미사료), 표28 배합사료 첨가제';
  },

  '090430'(d, [volume, price, household, shampoo]) {
    volume.lead = '쓰던 라네즈 크림을 다 쓰고 다시 사거나 새로 써 보는 사람이 늘 수 있어요. 다른 회사 제품으로 바꾸면 덜 팔려요.';
    price.question = '아모레퍼시픽이 같은 라네즈 화장품 한 개를 팔고 받는 값이 오를까요?';
    volume.scope = price.scope = '설화수와 라네즈로 화장품 사업 전체를 전망해요. 제품 구성은 그대로 두고 샴푸 같은 생활용품은 빼요.';
    household.driver = '헤어·생활용품 판매량';
    shampoo.question = '아모레퍼시픽이 같은 용량의 려 샴푸 한 병을 팔고 받는 값이 오를까요?';
  },

  '094820'(d, [maintenance, power, contract]) {
    maintenance.question = '일진파워가 원전 외의 발전소에서 마친 정비 작업이 늘까요?';
    maintenance.driver = '발전소 정비 작업 건수';
    maintenance.scope = '발전소를 평소에 손보거나 미리 점검하고 청구한 작업만 봐요. 건당 요금은 그대로 두고 원전 공사와 화학공장 설비 제작은 빼요.';
    power.lead = '계열사가 연료전지 발전소를 시험 가동한 뒤 더 오래 돌리면 팔 전기가 늘어요. 고장이나 점검으로 멈추면 줄 수 있어요.';
    contract.question = '일진파워의 원전 공사 두 건에서 마지막 달에 할 일이 한 달 평균보다 많을까요?';
    contract.lead = '2027년 1월 21일까지 마칠 일이에요. 앞선 작업이 늦어지면 1월에 더 남고, 미리 해두면 덜 남아요.';
    d.caveat = '화학공장에 쓸 열교환기 등의 계약에서 2027년에 끝낼 분량을 확인하기 어려워 이 매출은 유지했어요.';
  },

  '094840'(d, [devices, price, fees]) {
    devices.question = '슈프리마에이치큐가 경비 회사에 파는 출입 보안 장비가 늘까요?';
    devices.lead = '새 사무실이 늘거나 층마다 출입문에 장비를 달면 여러 대가 필요해요. 정문에서만 확인하면 적게 사요.';
    devices.scope = price.scope = '경비 회사에 납품하는 장비로 출입·출퇴근 기록용 장비 매출을 전망해요. 관계사에서 받는 사용료는 따로 봐요.';
    fees.question = '관계사 슈프리마가 자기 이름으로 파는 출입 보안 시스템이 늘까요?';
    fees.lead = '슈프리마에이치큐는 관계사에서 이름을 쓰는 대가를 받아요. 새로 보안을 강화하는 곳도, 열쇠를 계속 쓰는 곳도 있어요.';
    fees.scope = '관계사 판매에 따라 브랜드 사용료와 자문료가 같은 비율로 움직인다고 봐요. 자문료가 정해져 있다면 효과가 더 작아요. 관계사의 판매액은 더하지 않아요.';
  },

  '102950'(d, [boards, price]) {
    boards.scope = price.scope = '본사가 외부에 납품하는 전자칠판만 봐요. 교탁과 정화기, 충전기는 빼고 그룹 안의 거래는 그대로 둬요.';
    d.cost.why = '전자칠판에는 흑자인 본사 비용률을 써요. 충전기와 정화기는 설비 여유가 있어 매출에 따라 달라지는 비용을 따로 봐요.';
    d.cost.limit = '제품마다 매입비나 수수료가 달라 실제로 남는 돈과 차이가 날 수 있어요.';
    d.caveat = d.caveat.replace(/본사 대부분을 차지하는 전자칠판에만 적용해요. /, '');
    const group = newGroups[d.code][1];
    d.cost.groups[group] = {
      ...d.cost.groups['충전기 공급'],
      why: '정화기 생산 설비는 약 58%만 쓰고 있어요. 기존 설비와 인력으로 더 만들 수 있다고 보고 본사 매출원가와 지급수수료·운반비 비율을 유지해요.',
      evidence: '20260401004906 Ⅱ 표48 퓨리토피아 695대 / 1,200대. Ⅲ 별도 매출 78,466,601,069원, 매출원가 42,035,621,843원, 주석29 지급수수료 22,444,040천원·운반비 654,023천원.',
      limit: '정화기 매출이 5% 늘면 영업이익은 약 1,365만 원 늘어요. 본사 판매관리비가 모두 같은 비율로 늘면 약 228만 원이에요.',
    };
    // Same 24-month domestic appliance proxy as q21-342870-appliances-volume.
    const cal = require('../q54/proxies.json')['q21-342870-appliances-volume'];
    add(d, boards, 'air-volume', {
      product: '퓨리토피아 공기살균정화기', driver: '공기살균정화기 판매 대수',
      question: '아하가 공기를 걸러 살균하는 퓨리토피아를 더 많이 팔까요?',
      lead: '사람이 많이 모이는 곳에 살균 기능까지 갖춘 기기를 들일 수 있어요. 이미 쓰는 공기청정기로 충분하다면 바꾸지 않을 수도 있어요.',
      source: '20260401004906 Ⅱ 표31·48·55 본사 퓨리토피아 1,607백만 원. Ⅲ 수익인식 정책상 납품 시점에 반영.',
      scope: '본사가 외부에 납품하는 퓨리토피아만 봐요. 한 대 가격과 내부 거래는 그대로 두고 체온계는 빼요.',
    }, { ...cal, limit: '공기청정기와 용도가 비슷해 국내 가전 판매를 참고했어요. 사업장 납품과는 다를 수 있고 감소 사례가 적어 양쪽 변화 폭을 썼어요.' });
  },

  '181710'(d, [game, basket, kcp]) {
    game.driver = '게임 유료 결제 건수';
    game.lead = '한게임에서 돈을 쓰는 사람이 늘거나 새 아이템을 살 때마다 결제하면 건수가 늘어요. 무료 아이템만 쓰면 줄어요.';
    kcp.driver = '외부 가맹점 결제 건수';
    kcp.question = 'NHN KCP가 가맹점에서 처리하는 카드 결제 건수가 늘까요?';
    kcp.lead = 'NHN KCP를 쓰는 가게가 늘거나 손님이 자주 사면 건수가 늘어요. 손님이 뜸해지면 줄 수 있어요.';
    kcp.scope = 'NHN KCP의 매출로 외부 결제 수수료를 가늠해요. 결제 건수와 한 번에 쓰는 돈을 곱하고 수수료율과 내부 거래액은 유지해요. 그룹 게임 결제와 페이코는 빼요.';
    kcp.source += ' · Ⅱ 결제사업의 결제량과 결제금액, Ⅲ 대금 재지급 과정의 수수료';
    kcp.calibration.why = '금융지원 서비스업의 24개월 실질 생산 변화를 결제 건수의 단서로 썼어요.';
    const proxy = require('../q54/proxies.json')['q21-139480-retail-price'];
    add(d, basket, 'kcp-spend', {
      group: kcp.group, product: kcp.product, base_won: kcp.base_won,
      scope: kcp.scope + ' 건당 일정액을 받는 거래가 많으면 결제 금액의 영향이 작아져요.',
      source: kcp.source, driver: '카드 결제 한 건의 금액',
      question: 'NHN KCP가 처리하는 카드 결제 한 건의 금액이 커질까요?',
      lead: '같은 횟수로 장을 봐도 한 번에 물건을 더 담으면 결제 금액이 커져요. 저렴한 상품을 고르면 작아질 수 있어요.',
    }, { ...proxy, limit: '같은 물건을 사는 데 드는 돈을 기준으로 봐요. 장바구니 구성 변화는 알기 어렵고 물가 하락 사례가 적어 양쪽 변화 폭을 썼어요.' });
  },

  '189690'(d, [forms, formPrice, reports, cloud]) {
    forms.scope = formPrice.scope = '오즈이폼으로 전자서식 사업을 전망해요. 프로그램 도입과 관리 계약의 비중은 그대로 두고 보고서와 온라인 전자계약은 빼요.';
    reports.scope = '오즈리포트로 보고서 사업을 전망해요. 프로그램 도입과 관리 계약의 비중을 유지하고 전자서식과 온라인 전자계약은 빼요.';
    reports.calc = '가정';
    reports.source = '20250916000173 Ⅱ 표29·42 리포트 부문 12,336,224천 원, 주요 제품 가격 추이의 거래처별 할인 차이';
    add(d, formPrice, 'reports-price', {
      group: reports.group, base_won: reports.base_won, product: reports.product,
      source: reports.source, scope: reports.scope, driver: '오즈리포트 같은 조건의 판매가',
      question: '포시에스가 같은 기능의 오즈리포트를 팔고 받는 값이 오를까요?',
      lead: '보고서를 자동으로 만드는 기능을 다른 제품으로 바꾸기 어렵다면 할인이 줄 수 있어요. 비슷한 제품이 많아지면 값을 더 깎아 줄 수 있어요.',
    }, { ...formPrice.calibration, limit: '국내 소프트웨어 가격이라 개별 계약의 할인은 알기 어려워요. 하락 사례가 없어 두 방향에 같은 크기를 가정했어요.' }, 3);
    // The filing does not isolate paid overages. Replace, never migrate, the old answer.
    cloud.oldIds ??= [cloud.id];
    cloud.id = d.code + '-q515-cloud-buyers';
    cloud.driver_key = 'buyers';
    cloud.driver = '이폼사인 유료 이용 회사 수';
    cloud.question = '돈을 내고 이폼사인으로 전자계약을 맺는 회사가 늘까요?';
    cloud.lead = '멀리 있는 거래처와 온라인으로 계약하면 오갈 일이 줄어요. 계약이 드물면 무료 서비스만 쓰거나 종이로 처리할 수도 있어요.';
    cloud.scope = '정액과 건별 요금을 합친 온라인 전자계약 매출만 봐요. 회사 한 곳이 내는 돈과 요금제 비중은 유지해요.';
    cloud.calibration.why = '국내 소프트웨어 공급업의 실질 생산이 2년 동안 달라진 폭으로 유료 이용 회사 수의 변화를 가늠했어요.';
    cloud.calibration.limit = '실제 이용 회사 수를 센 값과 달라요. 감소 사례가 적어 양쪽 변화 폭을 썼어요.';
    d.caveat = '6월 결산이라 달력 기준의 2027년 결과와 바로 비교하기 어려워요. 회사마다 이폼사인 요금제와 계약서 발송량이 달라 실제 수입은 달라질 수 있어요.';
  },

  '267290'(d, [factory, home]) {
    home.lead = '새로 가스를 연결하는 집이 늘거나 겨울 추위가 길면 더 많이 써요. 단열이 잘되거나 보일러 온도를 낮추면 덜 써요.';
    d.cost.why = '도시가스 요금은 도매요금에 지역별 공급비를 더해 정해요. 같은 양을 사고파는 가격은 유지하고 판매량에 맞춰 매입비 등 비용도 같은 비율로 바꿔요.';
    add(d, factory, 'vehicle-volume', {
      product: '천연가스 버스 등 차량용 도시가스', driver: '차량용 가스 판매량',
      question: '경동도시가스가 시내버스 같은 차량에 파는 천연가스의 양이 늘까요?',
      lead: '천연가스 버스가 더 자주 다니면 충전할 가스가 늘어요. 전기버스로 바꾸는 노선이 많아지면 줄 수 있어요.',
      scope: '시내버스로 차량용 도시가스 판매를 전망해요. 판매량 비중으로 매출을 나눠 실제 차량용 요금과 차이가 날 수 있어요. 수소 충전은 빼요.',
      source: '20260316000333 Ⅱ 판매전략 시내버스, 표43 수송용 32,924 / 전체 2,080,581천 세제곱미터 × Ⅲ 연결 원문 표632 상품매출 1,751,412,047천 원',
    }, historical(2018, [40365,39775,37209,36350,35659,35925,35496,32924],
      '경동도시가스가 차량에 판매한 가스의 양을 2년 간격으로 비교했어요.',
      'DART Ⅱ.7 당사 용도별 매출량 추이 수송용 20230314001158 · 20260316000333',
      '천연가스를 쓰는 버스가 줄어든다면 과거와 다른 폭으로 움직일 수 있어요.'));
  },

  '267790'(d, [swim, price, gear, gearPrice]) {
    swim.question = '배럴의 래시가드와 실내 수영복이 더 많이 팔릴까요?';
    price.question = '배럴이 같은 래시가드 한 벌을 팔고 받는 값이 오를까요?';
    swim.scope = price.scope = '물놀이와 실내 수영을 위한 의류만 봐요. 요가복·일상복과 수영용품은 빼요.';
    gearPrice.question = '배럴이 같은 물안경 한 개를 팔고 받는 값이 오를까요?';
    gearPrice.lead = '인기 있는 물안경이 부족하면 할인 없이도 팔려요. 비슷한 제품이 많아지면 할인을 늘릴 수 있어요.';
    gear.scope = gearPrice.scope = '물안경과 수영모자로 수영용품 등 용품 매출을 전망해요. 수영복과 별도로 파는 운동복은 빼요.';
  },

  '273640'(d, [high, highPrice, lowPrice]) {
    high.question = '와이엠텍이 전기차와 충전기 등에 쓰는 고전압 스위치를 더 많이 팔까요?';
    lowPrice.scope = '전동차와 조명용 스위치로 저전압 제품 전체를 전망해요. 제품 구성은 유지하고 전기차와 충전기용 고전압 스위치는 빼요.';
    lowPrice.source = '20260320000600 Ⅱ 표33·46 DC Relay 등 2,258,126천 원. 내수 2,254,386천 원, 수출 3,740천 원.';
    const revenue = [1185712,1304186,1363725,2459817,1493938,2258126];
    const ppi = [100,102.19,105.52,106.88,109.21,108.96];
    add(d, high, 'low-volume', {
      group: lowPrice.group, base_won: lowPrice.base_won, product: lowPrice.product,
      source: lowPrice.source, scope: lowPrice.scope, driver: '저전압 스위치 판매량',
      question: '와이엠텍이 전동차나 조명에 쓰는 저전압 스위치를 더 많이 팔까요?',
      lead: '낡은 전동차를 고치거나 건물 조명을 한꺼번에 바꾸면 새 스위치가 필요할 수 있어요. 기존 스위치를 그대로 쓰면 주문이 줄 수 있어요.',
    }, historical(2020, revenue.map((v,i) => v / ppi[i]),
      '저전압 제품 매출에서 국내 스위치 가격 변화를 걷어 내고 2년 동안 판매량이 얼마나 달라졌을지 가늠했어요.',
      'DART Ⅱ.4 DC Relay 등 20230316000890 · 20260320000600, 한국은행 ECOS 404Y014/A/2020/2025/310123AA',
      '제품 구성과 개별 계약 가격도 달라져요. 2023년 큰 매출 증가로 증가 폭이 커질 수 있어요.'), 2);
  },

  '403850'(d, [content, goods, price, licence]) {
    content.lead = '아이들이 아기상어 영상을 친구에게 알려 주면 처음 보는 가족이 늘 수 있어요. 아이가 커서 다른 만화로 옮겨 가기도 해요.';
    content.scope = '영상과 노래, 앱, 공연을 즐기는 가족으로 광고를 포함한 콘텐츠 매출을 전망해요. 여러 번 봐도 한 가족으로 세고 가족당 수입은 유지해요.';
    goods.question = '핑크퐁과 아기상어 장난감이나 교구가 더 많이 팔릴까요?';
    goods.lead = '노래에 맞춰 놀 수 있는 장난감 버스를 선물로 고를 수 있어요. 이미 비슷한 장난감이 있으면 새로 사지 않을 수도 있어요.';
    goods.scope = price.scope = '회사가 직접 파는 장난감과 교구로 실물 상품 전체를 전망해요. 다른 회사에서 받는 캐릭터 사용료는 빼요.';
    licence.scope = '직접 상품을 사는 가족과 구분해 캐릭터 사용료를 내는 회사만 세요. 회사 한 곳이 내는 돈과 계약 기간은 유지해요.';
  },
};

module.exports = function four(d) {
  if (Object.hasOwn(patches, d.code)) {
    patches[d.code](d, [...d.questions]);
    for (const q of d.questions) q.review = q.driver + ' 변화. ' + q.scope;
  }
  return d;
};
module.exports.mix = mix;

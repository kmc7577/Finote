// Never imported by landing. Q4.9 denotes the worker ABI. Each variant has its own digest.
'use strict';
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const estimates = require('./estimates.json');
const {ratesFor} = require('./widths.cjs');
const {original} = require('./worker.cjs');

const prompts = {
  '005930-Q01': ['갤럭시 스마트폰이 더 많이 팔릴까요?',
    '새 기능이 마음에 들면 일찍 바꿀 수 있어요. 지금 쓰는 폰으로 충분하면 더 오래 쓰겠죠.',
    '스마트폰 등 제품군의 판매 대수', '한국에서 수출한 물량에는 해외 공장과 국내 판매가 빠져요.'],
  '005930-Q02': ['삼성전자가 파는 갤럭시 스마트폰 한 대의 평균 가격이 오를까요?',
    '고급형을 많이 고르면 평균 가격이 오르고, 보급형이 인기라면 내려갈 수 있어요.',
    '스마트폰 등 제품군의 대당 평균 가격', '수출 가격과 삼성의 실제 판매 모델 구성은 달라요.'],
  '005930-Q03': ['같은 용량으로 따지면 삼성전자 메모리가 더 많이 팔릴까요?',
    'AI 서버 한 대에 들어가는 메모리가 늘어도 고객이 쌓아 둔 재고가 많으면 주문을 미룰 수 있어요.',
    '메모리 전체의 판매 용량', '집적회로 수출에는 메모리 외 제품도 들어가요.'],
  '005930-Q04': ['같은 용량으로 따지면 삼성전자 메모리의 평균 가격이 오를까요?',
    '서버용 고성능 메모리가 더 많이 팔리면 평균 가격이 오를 수 있어요. 공급이 넘치면 가격이 크게 떨어지기도 해요.',
    '메모리 전체의 용량당 평균 가격', '두 수출 지수를 같은 비중으로 섞었어요. 삼성의 제품별 판매 비중과 달라요.'],
  '005930-Q05': ['삼성 TV와 모니터가 더 많이 팔릴까요?',
    '큰 화면으로 바꾸는 가정도 있고 기존 화면을 오래 쓰는 가정도 있어요.',
    'TV·모니터 등 제품군의 판매 대수', '국내 가전 판매에는 다른 가전이 들어가고 해외 판매는 빠져요.'],
  '005930-Q06': ['삼성 TV·모니터 한 대의 평균 판매가격이 오를까요?',
    '큰 화면이나 고급형을 고르면 평균이 오르고 할인 경쟁이 심하면 내려갈 수 있어요.',
    'TV·모니터 등 제품군의 대당 평균 가격', '국내 TV 지수로 해외와 모니터까지 대표해요.'],
  '271560-Q01': ['초코파이·포카칩 같은 오리온 과자가 더 많이 팔릴까요?',
    '처음 사는 사람과 자주 사 먹는 사람을 떠올려 보세요. 한 번에 사는 양이 줄면 전체 판매량도 줄 수 있어요.',
    '국내외 과자 전체의 판매량', '국내 음식료품 판매로 해외를 포함한 과자 판매량을 가정해요.'],
  '271560-Q04': ['같은 양으로 보면 오리온 과자의 평균 판매가격이 오를까요?',
    '오리온이 할인 후 받는 가격을 생각해 보세요. 비싼 과자가 더 팔리면 오르고, 묶음 할인이 커지면 내릴 수 있어요.',
    '국내외 과자의 할인 후 같은 무게당 평균 가격', '국내 떡·빵·과자류 통계와 해외 판매 조건은 달라요. 할인은 다시 빼지 않아요.']
};

function variant(code, mode, profiles) {
  const data = original(code,profiles);
  if (mode === 'old') return data;
  assert(['rolling','pilot'].includes(mode));
  const pilot = mode === 'pilot';
  const previous = data.inputDigest;
  data.experiment = {mode, previous, version:'Q5.1', publishable:false};
  const rows = data.questions;
  data.questions = rows.filter(q => !pilot || prompts[q.id]).map(q => {
    const c = q.calibration;
    const s = estimates[[c.series,c.horizon,12].join('-')];
    assert(s && s.months===c.horizon && s.source===c.source);
    const parts = pilot ? 1 : c.parts;
    const {values, previous:earlier, ...support} = s;
    const rates = ratesFor(values,parts);
    const spans = [rates,...earlier.map(v=>ratesFor(v,parts))];
    const spanPP = rates.map((_,i) => {
      const v = spans.map(rs=>rs[i]);
      return (Math.max(...v)-Math.min(...v))*100;
    });
    const gap = s.pooled.map(sign => (sign<0?'하락':'상승')+' 관측 '+
      (sign<0?s.down:s.up)+'건, 겹치지 않는 구간 '+(sign<0?s.disjointDown:s.disjointUp)+
      '개라 양방향 변동 크기를 이용한 가정이에요.').join(' ');
    const direction = sign => {
      if (parts > 1) return '비교 전용 · 세 요인에 나눈 가정';
      if (!s.pooled.includes(sign)) return '시장 지표 기반 가정';
      return (sign<0?s.down:s.up) === 0 ? '같은 방향 관측 없음 · 가상 비교' : '같은 방향 자료 부족 · 가상 비교';
    };
    const info = {
      status:[direction(-1),direction(-1),'유지',direction(1),direction(1),'모름','건너뛰기'],
      ...support, series:c.series, horizon:c.horizon, parts, rates, spanPP, grade:'가정',
      version:'Q5.1-'+mode, method:'모든 연도별 구간의 방향별 25·75백분위',
      why:s.label+' 지표에서 '+s.months+'개월 간격으로 비교했어요.'+
        (parts>1?' 비교용으로 전체 배율을 세 요인에 똑같이 나눴어요.':''),
      limit:[prompts[q.id]?.[3] || '국내 음식료품 판매로 해외까지 대표해요.',gap].filter(Boolean).join(' ')
    };
    if (!pilot) return {...q, calibration:info};
    const [question,lead,scope] = prompts[q.id];
    const volume = q.axis==='quantity';
    const oldIds = code==='271560' && volume ? rows.filter(x=>x.axis==='quantity').map(x=>x.id) : [q.id];
    return {...q, id:q.id.replace('-Q','-Q51-'), oldIds, question,lead,scope,
      review:'실험용 대리 지표 · 회사 자료 대조 필요', calibration:info,
      driver:volume?'판매량':'평균 판매가격', driver_key:volume?'volume':'price',
      choices:[...(volume?['많이 줄어요','조금 줄어요','비슷해요','조금 늘어요','많이 늘어요']:
        ['많이 내려요','조금 내려요','비슷해요','조금 올라요','많이 올라요']),'잘 모르겠어요','건너뛰기']};
  });
  assert.deepEqual(data.questions.flatMap(q=>q.oldIds??[q.id]), rows.map(q=>q.id));
  data.inputDigest = createHash('sha256').update(JSON.stringify([previous,data.experiment,data.questions]))
    .digest('hex').slice(0,16);
  return data;
}
module.exports = {variant};

'use strict';
// Research-only fork. Keep both old reports immutable and Q4.9 worker-compatible.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {variant: previous} = require('../q51/pilot.cjs');
const data = require('./issuer.json');

function group(history, axis, sign) {
  const matched = history.moves.filter(m=>sign*m[axis]>0);
  const magnitudes = matched.map(m=>Math.abs(m[axis])).sort((a,b)=>a-b);
  let end = -Infinity, disjoint = 0;
  for (const row of matched) {
    if (row.quarter-end >= history.months/3+4) {
      disjoint++;
      end = row.quarter;
    }
  }
  function percentile(p) {
    const pos = (magnitudes.length-1)*p;
    const lo = Math.floor(pos);
    return sign*(magnitudes[lo]+(magnitudes[Math.ceil(pos)]-magnitudes[lo])*(pos-lo));
  }
  const pair = matched.length>=3 ? [percentile(.25),percentile(.75)]
    .map(x=>Number(x.toFixed(7))).sort((a,b)=>a-b) : [];
  const use = pair.length===2 && pair[0]<pair[1] && pair.every(x=>x*sign>0 && x>-1);
  return {observations:matched.length,disjoint,source:use?'issuer-exploratory':'Q5.1-control',
    pair:use?pair:null};
}

function scale(history, q, phone) {
  const market = q.calibration;
  assert.equal(history.months,market.horizon);
  const [down, up] = [-1,1].map(s=>group(history,q.axis,s));
  const rates = [...(down.pair??market.rates.slice(0,2)),0,...(up.pair??market.rates.slice(3,5)),0,0];
  const label = side=>side.pair?'기업 자료로 시험한 가정 · 비중복 구간 부족':'시장 지표 비교용 · 회사 관측 부족';
  const volume = q.axis==='quantity';
  const why = phone ? (volume?'삼성전자의 네 분기 스마트폰 판매·출하 대수를 합쳤어요.':
    '분기별 달러 평균가격을 각 분기 판매·출하 대수에 맞춰 평균 냈어요.') :
    (volume?'국내 파이와 스낵의 추정 순매출에서 대표 제품의 가격 영향을 분리했어요.':
      '초코파이와 포카칩의 국내 kg당 가격 변화를 비교 시작 때의 파이와 스낵 매출 비중으로 섞었어요.');
  return {
    version:'Q5.2-issuer',series:phone?'MX-phone-'+q.axis:'OR-domestic-'+q.axis,
    source:history.sources,grade:'가정',parts:1,horizon:history.months,rates,down,up,
    status:[label(down),label(down),'유지',label(up),label(up),'모름','건너뛰기'],
    method:'방향별 변화 크기 25·75백분위 시험. 관측 3건 미만이면 Q5.1 비교값만 유지',
    why:why+' 두 기간의 끝은 '+history.months+'개월 차이예요.',
    limit:phone?'판매량과 출하량을 이어 썼어요. 환율은 그대로 두고 스마트폰 등 제품군에 적용했어요.':
      '두 브랜드가 각 제품군을 대표한다고 봤어요. 판매량 추정에 제품 구성 변화가 남고 할인액도 나눠 잡았어요.',
    fallback:(!down.pair||!up.pair) ? {source:market.source,series:market.series,
      why:market.why,originalStatus:market.status} : null
  };
}

function variant(code,mode,profiles) {
  if (['old','pilot'].includes(mode)) return previous(code,mode,profiles);
  const phone = code==='005930';
  assert(mode==='issuer'||(!phone && mode==='scope'));
  const x = previous(code,'pilot',profiles);
  const history = data[code];
  x.experiment={version:'Q5.2',mode,previous:x.inputDigest,publishable:false};
  for (const q of x.questions) {
    q.previousId=q.id;
    q.id=q.id.replace('-Q51-',mode==='scope'?'-S52-':'-Q52-');
    if (phone && q.group!=='스마트폰') continue;
    if (mode==='issuer') q.calibration=scale(history,q,phone);
    q.review='연구용 가정 · 자동 이관 제외';
    q.calc='가정';
    if (!phone) {
      const volume = q.axis==='quantity';
      q.base_won=history.baseWon;
      q.group='국내 파이·스낵 제품';
      q.scope='오리온 국내 파이·스낵 내수 제품만. 수출·상품·해외 법인과 나머지 실적 유지';
      q.source='20260318001320 II.4 매출실적 · 내수 제품 매출에 본사 순매출 비율 적용';
      q.question=volume?'국내에서 오리온 파이와 스낵이 더 많이 팔릴까요?':
        '같은 무게로 보면 국내에서 오리온이 파이와 스낵을 파는 평균 가격이 오를까요?';
      q.lead=volume?'초코파이와 포카칩을 떠올려 보세요. 더 자주 먹거나 한 번에 사는 양이 줄 수도 있어요.':
        '매장에 납품할 때 할인하고 받는 가격이에요. 묶음 할인이나 비싼 제품의 인기에 따라 달라져요.';
      if (mode==='scope') q.calibration.limit='비교용으로 Q5.1의 시장 지표를 국내 파이·스낵으로 좁혀 적용했어요.';
    }
  }
  x.inputDigest=createHash('sha256').update(JSON.stringify([x.experiment,x.questions])).digest('hex').slice(0,16);
  return x;
}
function compare(profiles) {
  const study = require('../q51/compare.cjs').compare(profiles,{variant,study:'Q5.2',
    modes:code=>code==='005930'?['old','pilot','issuer']:['old','pilot','scope','issuer']});
  for (const stage of study.result.filter(s=>s.mode==='issuer')) {
    const history = data[stage.code];
    const [quantity,price] = stage.questions;
    for (const row of stage.cases) {
      const v = row.response[quantity.id].pct, p = row.response[price.id].pct;
      if (!v || !p) continue;
      const matches = history.moves.filter(m=>m.quantity*v>0 && m.price*p>0).length;
      row.joint = {group:quantity.group, matches,total:history.moves.length,
        note:matches ? '같은 방향 조합의 과거 건수예요. 확률을 뜻하지 않아요.' :
          '조사한 기간에는 두 변화가 이렇게 함께 나타난 적이 없어요. 선택한 답은 그대로 계산했어요.'};
    }
  }
  return study;
}
if (require.main===module) {
  const file=process.env.NARU_PEERS_FILE;
  console.log(JSON.stringify(compare(file?JSON.parse(require('node:fs').readFileSync(file)):null)));
}
module.exports={variant,compare,group};

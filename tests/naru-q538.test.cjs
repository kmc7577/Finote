const test = require('node:test');
const assert = require('node:assert/strict');
const {valueBridge,methodGuide,blockedReason} = require('../landing/lib/value-bridge.ts');

const input={engineScope:'CFS',target_period:'2027년 연간'};
const bridge={start:'2026-09-30',end:'2027-12-31',startWon:120000000000,issueWon:1000000000,
  interimMonths:3,interimWon:7000000000,targetWon:-10000000000,knownWon:4000000000,
  estimatedWon:0,endWon:114000000000,endShares:100000000,assumedPayout:true};
const report={method:'pbr',netWon:-9000000000,bridge,
  valuation:{unit:'원',state:'추천',value:1710,inputs:{multiple:1.5},steps:[['주당 기준',1140,'원']]}};

test('Q5.38 · 손실은 빼고 공시 배당과 증자를 한 번씩만 반영한다',()=>{
  const view=valueBridge(input,report);
  assert.deepEqual(view.rows.filter(r=>r.value!==undefined).map(r=>r.kind),
    ['start','plus','plus','minus','minus','minus','total']);
  assert.equal(view.rows.slice(0,6).reduce((n,r)=>n+r.value,0),bridge.endWon);
  assert.equal(view.rows[3].amount,'100억 원');
  assert.equal(view.rows[5].amount,'0원');
  assert.match(view.notes.join(' '),/35%.*가정/);
  assert.equal(view.result,'1,710원');
  assert.equal(view.rows.at(-1).amount,'1.5배');
});
test('Q5.38 · 기준 금액이 없는 옛 기록은 저장된 단위와 결과만 쓴다',()=>{
  for (const b of [undefined,{...bridge,knownWon:null}]) {
    const view=valueBridge(input,{...report,bridge:b});
    assert.equal(view.rows.length,2);
    assert.equal(view.rows[0].amount,'1,140원');
    assert.equal(view.result,'1,710원');
    assert.doesNotMatch(JSON.stringify(view),/이미 공시한 배당|NaN|undefined/);
  }
});
test('Q5.38 · 16개 평가법을 구분하고 비율과 보류 상태를 원으로 바꾸지 않는다',()=>{
  const ids='pbr per per-normal peg psr ev-ebitda ev-ebit ev-sales dcf fcfe reverse-dcf rim ddm nav sotp pffo'.split(' ');
  const guides=ids.map(methodGuide);
  assert.equal(new Set(guides).size,16);
  guides.forEach(text=>assert.notEqual(text,methodGuide('other')));
  for(const method of ['peg','reverse-dcf','pbr']) {
    const view=valueBridge(input,{...report,method,valuation:{...report.valuation,state:method==='pbr'?'비추천':'사용 가능'}});
    assert.equal(view.available,false);
    assert.equal(view.rows.length,0);
    assert.equal(view.result,'계산 보류');
  }
  assert.doesNotMatch(blockedReason('reverse-dcf','가격을 입력해 주세요.'),/입력/);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reportStory } = require('../landing/lib/report-story.ts');

// 기준 매출 100억 원, 영업이익률 10%, 한 주 가치 10,000원인 가상 사례.
function example() {
  const input = {
    code:'000001', target_period:'2027년 연간',
    questions:['판매량','평균 판매가격'].map((driver,i)=>({
      id:'q'+i, active:true, group:'과자', product:'쿠키', driver, axis:i?'price':'quantity',
      choices:['많이 감소','조금 감소','비슷할 것 같아요','조금 증가','많이 증가','모름','건너뛰기']
    }))
  };
  const output = {
    base:{valuation:{value:10000},salesWon:100e8,opWon:10e8},
    report:{
      valuation:{value:10450},salesWon:104.5e8,opWon:10.45e8,
      answers:{q0:{index:3,pct:10}, q1:{index:1,pct:-5}},
      businesses:[{name:'과자',amount:100e8,delta:4.5e8}]
    },
    effects:[
      {id:'q0',sales:9.5e8,op:.95e8,value:950},
      {id:'q1',sales:-5.5e8,op:-.55e8,value:-550}
    ]
  };
  return { input, output };
}

test('판매량 +10%와 가격 −5%를 함께 적용한 4.5억 원과 각 답을 하나씩 되돌린 차이를 구분한다',()=>{
  const {input,output}=example();
  const s=reportStory(input,output);
  assert.equal(s.focusId,'q0');
  assert.match(s.headline,/예상 한 주 가치 \+950원/);
  assert.match(s.answerText,/쿠키.*판매량.*조금 증가.*나루.*\+10%/);
  assert.match(s.impact,/매출 \+9\.50억 원.*영업비용 \+8\.55억 원.*영업이익 \+0\.95억 원/);
  assert.match(s.detail,/비슷할 것 같아요.*10,450원 → 9,500원/);
  assert.match(s.combined,/평균 판매가격 −5%.*반대 방향.*과자.*\+4\.50억 원/);
  assert.match(s.next,/쿠키 · 판매량.*수량/);
  assert.equal(s.steps[1].difference,'+450원');
});

test('적자 축소와 확대를 금액으로 표시하고 계산 보류 시 주당가치 효과를 노출하지 않는다',()=>{
  const {input,output}=example();
  output.blocked='배수 미확인';
  output.report.opWon=-2e8;
  const loss=reportStory(input,output);
  assert.match(loss.impact,/영업손실 0\.95억 원 감소/);
  assert.match(loss.performance,/영업손실 2억 원/);
  assert.deepEqual(loss.steps,[]);
  assert.doesNotMatch(JSON.stringify(loss),/예상 한 주 가치|10,450원/);
  output.effects[1].op=-1.5e8;
  const wider=reportStory(input,output);
  assert.match(wider.impact,/영업손실 1\.50억 원 증가/);
  assert.match(wider.next,/평균 판매가격.*같은 제품/);
});

test('모름·건너뛰기와 명시적 유지 모두 실적 변화 순위에서 뺀다',()=>{
  const {input,output}=example();
  output.report.answers={q0:{index:5,pct:0,status:'모름'},q1:{index:6,pct:0,status:'건너뛰기'}};
  output.report.businesses[0].delta=0;
  Object.assign(output.report,output.base);
  const none=reportStory(input,output);
  assert.match(none.headline,/아직/);
  assert.match(none.unresolved,/모름 1개.*건너뛰기 1개/);
  assert.equal(none.impact,'');
  assert.equal(none.combined,'');
  output.report.answers.q0={index:2,pct:0,status:'유지'};
  const held=reportStory(input,output);
  assert.match(held.headline,/1개.*비슷/);
  assert.doesNotMatch(held.unresolved,/모름/);
  assert.equal(held.focusId,'q1');
});

test('서로 다른 상품의 반대 방향 매출을 분리하고 1원 미만 차이를 보존한다',()=>{
  const {input,output}=example();
  Object.assign(input.questions[1],{group:'음료',product:'주스'});
  output.report.businesses=[{name:'과자',amount:100e8,delta:10e8},{name:'음료',amount:100e8,delta:-5e8}];
  output.effects[0]={id:'q0',sales:10e8,op:1e8,value:.25};
  output.effects[1]={id:'q1',sales:-5e8,op:-.5e8,value:-.125};
  const s=reportStory(input,output);
  assert.match(s.combined,/과자.*\+10억 원.*주스.*−5억 원/);
  assert.match(s.headline,/\+0\.25원/);
  assert.match(s.detail,/−0\.25원.*반올림 전/);
});

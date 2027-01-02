'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {reportStory} = require('../landing/lib/report-story.ts');

function sample() {
  const input = {
    code:'000001',name:'예시',target_period:'2027년',
    peerProfile:{peers:['000002'],names:['이웃']},
    questions:['구매자 수','가격','구매 횟수'].map((driver,i)=>({
      id:'q'+i,product:'과자',driver,active:true,choices:['','','','조금 늘어요']
    }))
  };
  const output = {
    base:{valuation:{value:1000}}, effects:[{id:'q0',sales:5e8,op:1e8,value:40}],
    report:{valuation:{value:960},salesWon:105e8,opWon:10e8,
      comparison:{choice:'000002',previous:1050,change:-90,peers:[],start:'202501',end:'202512',base:10,value:9.14,own:10},
      answers:{q0:{index:3,pct:5},q1:{index:5,pct:0,status:'모름'},q2:{index:6,pct:0,status:'건너뛰기'}}}
  };
  return {input, output};
}

test('실적과 비교기업 선택의 방향이 반대일 때 단계별 효과와 답 하나의 효과를 구별한다',()=>{
  const {input,output}=sample();
  const s=reportStory(input,output);
  assert.deepEqual(s.steps.map(x=>x.amount),['1,000원','1,050원','960원']);
  assert.match(s.explanation,/실적 답변만.*50원 올랐어요.*같은 실적에서 이웃.*10\.0000배에서 9\.1400배.*90원 내렸어요/);
  assert.doesNotMatch(s.explanation,/한 칸/);
  assert.match(s.detail,/960원 → 920원/);
  assert.match(s.unresolved,/모름 1개.*건너뛰기 1개/);
  assert.match(s.next,/과자 · 구매자 수/);
});

test('가치 산출 보류 시 금액을 대신 만들지 않고 영업이익으로 설명한다',()=>{
  const {input,output}=sample();
  output.blocked='자료 부족';
  output.report.valuation.value=null;
  output.effects[0].value=null;
  const s=reportStory(input,output);
  assert.deepEqual(s.steps,[]);
  assert.match(s.headline,/영업이익/);
  assert.doesNotMatch(s.detail,/예상 한 주 가치|NaN|null/);
});

test('판단을 유보한 경우 매출 유지 전망으로 단정하지 않는다',()=>{
  const {input,output}=sample();
  delete output.report.answers.q0;
  const s=reportStory(input,output);
  assert.match(s.headline,/아직/);
  assert.match(s.unresolved,/미응답 1개/);
});

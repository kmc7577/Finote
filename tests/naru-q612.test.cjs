'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {basis,noDirectionNote,scaleNote} = require('../landing/lib/product-story.ts');
const {valueMovement,peerSummary} = require('../landing/lib/report-types.ts');
const {outcomeParts,reportStory} = require('../landing/lib/report-story.ts');
const {terminalShareWarning} = require('../landing/lib/value-bridge.ts');

test('먼 미래 비중이 100%를 넘는 경우 음의 현금흐름을 설명한다',()=>{
  for (const n of [NaN,Infinity,0,80,100]) assert.equal(terminalShareWarning(n),'');
  assert.match(terminalShareWarning(100.1),/100%를 넘어요/);
  assert.match(terminalShareWarning(1331.09),/나갈 돈이 더 많아요.*1,331%/);
});

const fixture=()=>({id:'test-price',active:true,product:'쿠키',driver:'판매가격',group:'과자',axis:'price',
  choices:['많이 내려요','조금 내려요','비슷해요','조금 올라요','많이 올라요','모름','건너뛰기'],
  calibration:{version:'Q5.5',kind:'issuer',source:'제품 가격',rates:[-.1,-.02,0,.04,.12,0,0],
    up:3,down:0,n:3,status:['이 방향은 대체','이 방향은 대체'],
    fallback:{source:'시장 통계',n:25,up:25,down:0,version:'Q4.4-v1'}}});

test('실제 사용한 방향별 자료의 표본 수를 표시하고 보류·유지·다른 방향에 옮기지 않는다',()=>{
  const q=fixture();
  for(const i of [0,1])assert.match(scaleNote(q,i),/시장 통계 25개 구간에는 감소 사례가 없었어요/);
  for(const i of [undefined,null,2,3,4,5,6])assert.equal(noDirectionNote(q,i),'');
  q.calibration.fallback.down=1;
  assert.equal(noDirectionNote(q,1),'');
  q.calibration.up=0;q.calibration.down=3;
  assert.match(scaleNote(q,4),/회사·제품 자료 3개 구간에는 증가 사례가 없었어요/);
  const f=q.calibration.fallback;
  f.down=0; f.n=0;
  assert.equal(noDirectionNote(q,0),'');
  f.n=25;delete f.down;
  assert.equal(noDirectionNote(q,0),'');
  f.down=0; q.calibration.review520={down:{n:2,ind:0,market:true,label:'제품 가격'}};
  assert.equal(noDirectionNote(q,0),'');
});

test('같은 대체 사유가 판매량과 가격에 쓰이면 각 자료를 구분한다',()=>{
  const q=fixture();
  q.calibration.version='Q5.4-split';
  q.calibration.status[1]='하락 사례가 적어 시장 통계를 참고했어요.';
  for (const [axis,source] of [['quantity','실질 판매 지표'],['price','생산자 가격 지표']]){
    q.axis=axis;
    q.calibration.fallback.why=source;
    const note=basis(q,1);
    assert.match(note,/회사 자료에서 감소한 사례가 적어/);
    assert.ok(note.includes(source));
    if (axis==='quantity') assert.doesNotMatch(note,/가격/);
  }
});

test('가격 배율을 거꾸로 적용한 가정은 감소율 관측처럼 쓰지 않는다',()=>{
  const q=fixture();
  Object.assign(q.calibration.fallback,{version:'Q5.37',method:'감소는 배율을 거꾸로 적용'});
  assert.match(scaleNote(q,0),/배율로 나눠/);
});

test('과거 저장본의 비교 표시가 참이어도 결론은 실제 실적 효과와 비교 효과로 쓴다',()=>{
  const q=fixture();
  const input={code:'000001',name:'쿠키사',target_period:'2027년',questions:[q],cost:{rule:'margin'},
    peerProfile:{peers:['a','b'],names:['가나','다라']}};
  const comparison={previous:175865,change:14774,choice:'a',larger:true,base:1.3895,value:1.5063,
    start:'202401',end:'202510',own:1.35,peers:[{id:'a',weight:.4,multiple:2},{id:'b',weight:.2,multiple:.8}]};
  const out={base:{valuation:{value:177229}},report:{comparison,answers:{'test-price':{index:1,pct:-2,status:'선택'}},
    valuation:{value:190639},salesWon:200e8,opWon:20e8,netWon:16e8,businesses:[]},
    effects:[{id:q.id,value:-1364,sales:-5e8,op:-.5e8}]};
  assert.equal(outcomeParts(out).performance,-1364);
  const story=reportStory(input,out);
  assert.match(story.explanation,/1,364원 내렸어요.*가나.*14,774원 올랐어요/);
  assert.doesNotMatch(story.explanation+peerSummary(input,comparison).explanation,/한 칸/);
  comparison.larger=false;
  assert.equal(reportStory(input,out).explanation,story.explanation);
  assert.equal(valueMovement(0),'그대로예요');
  assert.equal(valueMovement(-.4),'1원 미만 내렸어요');
  out.report.answers[q.id]={index:6,pct:0,status:'건너뛰기'};
  out.base.valuation.value=comparison.previous;
  assert.match(reportStory(input,out).explanation,/보류.*가나/);
});

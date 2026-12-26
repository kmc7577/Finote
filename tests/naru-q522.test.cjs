'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {reportStory, valueExplanation, plainReason} = require('../landing/lib/report-story.ts');
const {basis, evidence, scaleNote} = require('../landing/lib/product-story.ts');

test('한 주 가치에는 이번 이익과 평소 이익 중 워커가 쓴 수치를 표시한다', () => {
  const steps = [['주당 기준',1200,'원'],['입력한 배수',10,'배']];
  const r = {method:'per-normal',eps:1500,valuation:{steps,value:12000}};
  assert.match(valueExplanation(r),/평소 한 주당 이익 1,200.00원 × 10.0000배 ≈ 12,000원/);
  r.method = 'pbr';
  assert.match(valueExplanation(r),/한 주당 순자산 1,200/);
  r.method = 'per';
  assert.match(valueExplanation(r),/한 주당 이익 1,200/);
  r.valuation.steps = [['주당 기준',1200,'억 원'],steps[1]];
  assert.equal(valueExplanation(r),'');
  r.valuation.steps = steps;
  r.valuation.value = null;
  assert.equal(valueExplanation(r),'');
});

test('은행의 초과이익·배당·주식 수를 쓰는 계산에서 항목과 단위를 구분한다', () => {
  const formula = (method,value,steps,shares) => valueExplanation({method,valuation:{value,steps,inputs:{shares}}});
  const rim = formula('rim',9500,[['기초 보통주 BPS',10000,'원'],['예상 기간 초과이익 현재가치',500,'원'],
    ['이후 초과이익 현재가치',-1000,'원'],['마지막 예상 BPS',18000,'원']]);
  assert.match(rim,/10,000원 \+ 전망 기간 500원 − 그 이후 1,000원 ≈ 9,500원/);
  assert.doesNotMatch(rim,/18,000/);
  assert.match(formula('ddm',1000,[['예상 기간 배당 현재가치',250,'원'],['이후 배당 현재가치',750,'원']]),/250원.*750원.*1,000원/);
  assert.match(formula('dcf',2000,[['보통주 몫',20,'억 원']],1e6),/20.00억 원 ÷ 1,000,000주 ≈ 2,000원/);
  assert.equal(formula('dcf',2000,[['보통주 몫',20,'억 원']],0),'');
});

test('계산 보류 시 이전에 받은 한 주 가치와 식을 재사용하지 않는다', () => {
  const input = {code:'123456',target_period:'2027년',questions:[{id:'a',active:true,driver:'판매량',product:'쿠키'}]};
  const valuation = {value:10000,steps:[['주당 기준',1000,'원'],['입력한 배수',10,'배']]};
  const report = {method:'per',answers:{a:{index:6,pct:0,status:'건너뛰기'}},salesWon:10e8,opWon:-1e8,valuation};
  const result = reportStory(input,{report,base:{valuation},effects:[],blocked:'비교할 자료 부족'});
  assert.equal(result.formula,'');
  assert.deepEqual(result.steps,[]);
  assert.match(result.unresolved,/건너뛰기 1개/);
  assert.doesNotMatch(JSON.stringify(result),/10,000원/);
});

test('새 변화 폭의 근거와 실제 보기 두 개, 큰 폭의 연도별 민감도를 구분한다', () => {
  const up = {method521:'비교한 폭의 중간 부분을 썼어요.',note521:'기준 시기에 따라 달라져요.',label:'제품 가격',
    n:5,ind:3,risk:.03,block521:.123,raw:[.03,.10],source:'공시 표',limit:'표본이 적어요.',finding:'판매가 확인'};
  const q = {id:'example',calibration:{horizon:12,rates:[-.2,-.1,0,.04,.09,0,0],review520:{up}}};
  assert.match(scaleNote(q,3),/제품 가격.*기준 시기/);
  assert.doesNotMatch(scaleNote(q,3),/12.3%p/);
  assert.match(basis(q,4),/중간 부분.*조정 전 \+3%.*\+10%.*\+4%.*\+9%/);
  assert.doesNotMatch(basis(q,4),/25%|75%/);
  assert.match(evidence(q,4),/공시 표.*한 건.*3.0%p.*3건.*12.3%p.*Q5.21/);
  for(const i of [2,5,6]) assert.equal(scaleNote(q,i),'');
});

test('추천 이유를 풀어 쓰더라도 뒤에 붙은 계산 경고와 다른 버전의 문안은 보존한다', () => {
  const recommendationReason = '발전 설비와 규제 요금의 영향을 고려했다. 가정과 공장의 사용량 차이가 커 고객 수로 나누지 않고 구입비 정산은 제외한다.';
  const input = {recommendationReason};
  assert.match(plainReason(input,recommendationReason+' 배당 자료 미수집.'),/전기요금.*순자산.*배당 자료 미수집/);
  assert.equal(plainReason(input,'다른 방법의 근거'),'다른 방법의 근거');
  assert.equal(plainReason({recommendationReason:'다른 기준'}),'다른 기준');
});

test('Q5.22 reviewed explanations require matching issuer, version and source, preserving warnings',()=>{
  const {reasons522}=require('../landing/lib/reasons522.ts');
  const catalog=require('../landing/lib/active-catalog.json');
  assert.ok(Object.keys(reasons522).length>170);
  for(const [code,{before,after,digest}] of Object.entries(reasons522)){
    const input={code,inputDigest:digest,recommendationReason:before};
    assert.equal(digest,catalog[code].digest);
    assert.equal(plainReason(input),after);
    assert.equal(plainReason(input,before+' 배당 자료 미수집.'),after+' 배당 자료 미수집.');
    assert.notEqual(plainReason({...input,inputDigest:'retired'}),after);
    assert.notEqual(plainReason({...input,recommendationReason:before+' 변경'}),after);
    assert.ok(!/재검토 후|근거 보강 필요|[Qq]5[.]|목표주가|매수 추천/.test(after));
  }
  assert.match(reasons522['028260'].after,/방화6구역/);
  assert.match(reasons522['035720'].after,/광고/);
  assert.match(reasons522['035900'].after,/음원/);
});

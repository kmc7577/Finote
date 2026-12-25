const test = require('node:test');
const assert = require('node:assert/strict');
const {chartRows,revenueCoverage}=require('../landing/lib/revenue-coverage.ts');
const {percent}=require('../landing/lib/common-size.ts');
const bank={code:'323410',receipt:'20260318000884',engineEnd:'2025-12-31',engineScope:'OFS',questions:[]};
const businesses=[['자체 대출',2025637],['타사 대출 연결',43690],['결제 수수료',172964]]
  .map(([name,amount])=>({name,amount:amount*1e6}));

test('카카오뱅크 2025 별도 영업수익에서 질문 밖 금액은 8,440억 원이다',()=>{
  const total=3086291e6;
  // DART 20260318000884, 별도 포괄손익계산서와 이자·수수료 주석 (백만원)
  const interest=6130+10452+258336+148170+8135;
  const fees=2238+55849+10544+18877+6297;
  const residual=(interest+fees+221269+43205+54498)*1e6;
  assert.equal(residual,844000e6);
  assert.equal(total,residual+businesses.reduce((s,b)=>s+b.amount,0));
  const x=revenueCoverage(bank,businesses,total,'영업수익');
  assert.equal(x.remainder.ratio,100*residual/total);
  assert.match(x.note,/채권 이자/);
  const {rows}=chartRows(x.parts,x.remainder);
  assert.deepEqual(rows.map(r=>[r.name,percent(r.ratio,100)]),[
    ['대출 이자','65.6%'],['카드 수수료','5.6%'],['대출 중개 수수료','1.4%'],['나머지 영업수익','27.3%']]);
  for(const data of [{engineEnd:'2026-12-31'},{engineScope:'CFS'},{receipt:'amended'}]){
    assert.doesNotMatch(revenueCoverage({...bank,...data},businesses,total,'영업수익').note,/채권/);
  }
  assert.doesNotMatch(revenueCoverage(bank,businesses.slice(1),total,'영업수익').note,/채권/);
});
test('나머지는 비중이 가장 높아도 마지막에 단독 표시하며 질문 사업과 함께 묶지 않는다',()=>{
  const parts=[1,4,2,5,3,6].map(n=>({name:String(n),ratio:n}));
  const remainder={name:'나머지 매출',ratio:79};
  const {rows,rest}=chartRows(parts,remainder);
  assert.deepEqual(rows.map(r=>r.ratio),[6,5,4,3,3,79]);
  assert.deepEqual(rest.map(r=>r.ratio),[2,1]);
  assert.equal(rows.at(-1),remainder);
  assert.equal(chartRows(parts).rest.length,0);
});
test('전액 반영·만 원 반올림·합계 초과에서는 가짜 나머지가 생기지 않는다',()=>{
  const split=amount=>revenueCoverage(bank,[{name:'A',amount}],1e6,'매출');
  for(const d of [-5000,0,5000]){
    assert.equal(split(1e6+d).remainder,undefined);
    assert.equal(split(1e6+d).parts[0].ratio,100);
    assert.equal(split(1e6+d).excess,false);
  }
  assert.equal(split(1200000).excess,true);
  assert.equal(split(1200000).remainder,undefined);
  assert.equal(split(50000).remainder.ratio,95);
});

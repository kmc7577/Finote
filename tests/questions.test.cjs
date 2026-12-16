const test=require('node:test');
const assert=require('node:assert/strict');
const Q=require('../dist/questions.js');
const companies=require('./load-model.cjs').companies;
const c=companies[0],demo=companies[3];
const complete=(company,answers,edits={})=>({...Q.empty(company),at:'result',answers,edits});
const manual=value=>({type:'manual',value});
const unchanged={price:'0',volume:'0',cost:'0'};
const estimate=(c,d)=>Q.forecast(c,Q.model(c,d));
const close=(v,actual)=>assert.ok(Math.abs(v-actual)<1e-6,v+' != '+actual);
test('11 · 같은 방향의 중앙값 두 개, 유지와 추세, 단일 사례를 분리한다',()=>{
 const history=[12,-6,8,5,10].map(rate=>({rate}));
 assert.deepEqual(['1','2','0','unsure','-1','-2',undefined].map(k=>Q.propose(history,k).rate),[6.5,11,0,8,null,null,null]);
 assert.equal(Q.propose(history,'-1').example,-6);
 const falling=[-8,-2,-7,-5,-3].map(rate=>({rate}));
 assert.equal(Q.propose(falling,'-1').rate,-2.5);
 assert.equal(Q.propose(falling,'-2').rate,-7.5);
 assert.equal(Q.propose(falling,'1').source,'missing');
 assert.equal(Q.propose(falling,undefined).source,'empty');
});
test('11 · 최근 다섯 개의 연속 연간 변화만 선택한다',()=>{
 const pts=Q.history([[2015,1],[2017,2],[2018,3],[2019,4],[2020,5],[2021,6],[2022,7],[2023,8]],'sales');
 assert.deepEqual(pts.map(x=>x.year),[2019,2020,2021,2022,2023]);
 assert.equal(Q.history([[2020,1],[2022,2]],'sales').length,0);
});
test('11 · 모든 가격·수량 조합에서 모순되거나 한쪽만 모르면 전체 매출을 되묻는다',()=>{
 for(const price of Q.choices)for(const volume of Q.choices){
  const a={price,volume,cost:'0'},m=Q.model(c,complete(c,a));
  const clarify=(price==='unsure')!==(volume==='unsure')||+price*+volume<0;
  assert.equal(m.seq.includes('total'),clarify);
  if(clarify){
   assert.equal(m.at,'total');
   assert.equal(Q.forecast(c,m),null);
   assert.equal(Q.model(c,complete(c,{...a,total:'0'})).sales.rate,0);
  }else{
   assert.equal(m.at,'result');
   assert.equal(m.sales.choice,price==='unsure'?'unsure':String(Math.abs(+price)>Math.abs(+volume)?+price:+volume));
  }
 }
});
test('11 · 매출 증가율은 회사에 한 번만 적용하고 동일한 답을 중복 반영하지 않는다',()=>{
 const d=complete(c,{price:'1',volume:'1',cost:'unsure'}),m=Q.model(c,d);
 assert.equal(m.sales.rate,8.09);
 assert.equal(m.cost.rate,.96);
 assert.equal(m.sales.source,'history');
 assert.equal(m.cost.source,'trend');
 const projection=Q.forecast(c,m);
 close(projection.sales,c.rows.at(-1)[1]*1.0809);
 close(projection.op,436666.6730541168);
});
test('11 · 모두 비슷하면 기준 영업이익을 보존하고 모두 모르면 과거 변화를 이용한다',()=>{
 for(const co of companies){
  const base=co.rows.at(-1),same=estimate(co,complete(co,unchanged));
  assert.equal(same.sales,base[1]);
  assert.equal(same.op,base[2]);
  const unknown=Q.model(co,complete(co,{price:'unsure',volume:'unsure',cost:'unsure'}));
  assert.equal(unknown.sales.source,'trend');
  assert.equal(unknown.cost.source,'trend');
  assert.notEqual(unknown.sales.rate,0);
 }
});
test('11 · 가격을 바꾸면 이전 매출 판단과 수동 수치를 지우고 비용 답은 보존한다',()=>{
 const d=complete(c,{price:'1',volume:'-1',total:'0',cost:'1'},{sales:manual(8),cost:manual(.5)});
 const changed=Q.choose(d,'price','-2');
 assert.equal(changed.answers.total,undefined);
 assert.equal(changed.edits.sales,undefined);
 assert.equal(changed.edits.cost.value,.5);
 assert.equal(Q.model(c,changed).seq.includes('total'),false);
 assert.equal(Q.model(c,Q.choose(changed,'price','1')).pending,'total');
 assert.equal(Q.choose(d,'price','1'),d);
});
test('11 · 매출 10% 증가와 100원당 비용 1원 증가에서 두 효과가 합치고 원래 값으로 복귀한다',()=>{
 const d=complete(demo,{price:'1',volume:'0',cost:'1'},{sales:manual(10),cost:manual(1)});
 const m=Q.model(demo,d),a=Q.forecast(demo,m);
 assert.equal(m.sales.source,'manual');
 assert.equal(m.sales.original.source,'history');
 assert.deepEqual(a,{sales:1100,op:121,salesEffect:12,costEffect:-11});
 assert.equal(Q.forecast(demo,m,'cost').op,132);
 assert.equal(Q.forecast(demo,m,'sales').op,110);
 assert.equal(Q.forecast(demo,m).op,121);
});
test('11 · 자료 부족 시 매출 또는 이익을 유보하고 한 사례는 명시적으로 선택한다',()=>{
 const d=complete(c,{...unchanged,price:'-1'}),m=Q.model(c,d);
 assert.equal(m.sales.source,'single');
 assert.deepEqual(estimate(c,d),{sales:null,op:null});
 const opt={...d,edits:{sales:{type:'accept'}}};
 assert.equal(Q.model(c,opt).sales.source,'accepted');
 assert.ok(estimate(c,opt).sales<c.rows.at(-1)[1]);
 assert.equal(estimate(demo,complete(demo,{...unchanged,price:'-2'})).sales,null);
 const costOnly=estimate(demo,complete(demo,{...unchanged,cost:'1'}));
 assert.deepEqual(costOnly,{sales:1000,op:null});
 const noCost={rows:[[2024,500],[2025,550]]};
 const partial=complete(noCost,{price:'0',volume:'0'});
 assert.deepEqual(estimate(noCost,partial),{sales:550,op:null});
 assert.ok(!Q.model(noCost,partial).seq.includes('cost'));
});
test('11 · 수동값, 손실, 비용 하한, 기준 실적 변경과 미응답 처리',()=>{
 for(const value of ['','12.123','1,5','1e5','3%','-'])assert.ok(Number.isNaN(Q.parseValue(value)));
 assert.equal(Q.parseValue('−5.25'),-5.25);
 assert.equal(Q.possible(demo,'sales',-101),false);
 assert.equal(Q.possible(demo,'cost',-89),false);
 assert.equal(Q.possible(demo,'cost',-88),true);
 const loss={rows:[[2024,300,0],[2025,200,-40]]};
 assert.equal(estimate(loss,complete(loss,unchanged,{sales:manual(10)})).op,-44);
 assert.equal(estimate(loss,complete(loss,unchanged,{sales:manual(-100)})).op,0);
 assert.equal(estimate(c,Q.empty(c)),null);
 assert.equal(Q.draft(c,complete(demo,unchanged)).at,'sales');
 assert.equal(Q.valid({...Q.empty(demo),answers:{price:'bad'}}),false);
});

// 질문 흐름 정리 · 가격과 판매량을 따로 묻지 않고 매출 하나만 묻는다
const legacyOnly={price:'1',volume:'-1',total:'0',cost:'1'};
test('질문 흐름 · 새 답은 매출과 비용 두 질문뿐이고 전체 매출을 되묻지 않는다',()=>{
 for(const co of companies){
  const cost=Q.hasCost(co.rows.at(-1));
  for(const sales of Q.choices){
   const d=complete(co,cost?{sales,cost:'0'}:{sales}),m=Q.model(co,d);
   assert.deepEqual(m.seq,cost?['sales','cost']:['sales']);
   assert.equal(m.at,'result');
   assert.equal(m.legacy,false);
   assert.equal(m.sales.choice,sales);
  }
 }
 const fresh=Q.model(c,Q.empty(c));
 assert.equal(fresh.at,'sales');assert.equal(fresh.pending,'sales');
 assert.equal(Q.model(c,{...Q.empty(c),at:'price'}).at,'sales');
});
test('질문 흐름 · 매출 답 하나는 이전의 가격·판매량 두 답과 같은 매출 변화율이다',()=>{
 for(const price of Q.choices)for(const volume of Q.choices){
  const old=Q.model(c,complete(c,{price,volume,total:'0',cost:'0'})),combined=Q.combine({price,volume});
  const answer=combined==='ask'?'0':combined;
  const now=Q.model(c,complete(c,{sales:answer,cost:'0'}));
  assert.equal(now.sales.rate,old.sales.rate,price+' '+volume);
  assert.equal(now.sales.source,old.sales.source);
 }
 // 8.09%는 2025년 매출 실적 변화와 같은 값이고 두 번 곱하지 않는다.
 assert.equal(Q.model(c,complete(c,{sales:'1',cost:'0'})).sales.rate,8.09);
});
test('질문 흐름 · 이전 답은 이전 규칙 그대로 열리고 새 답과 섞이지 않는다',()=>{
 const d=complete(c,legacyOnly),m=Q.model(c,d);
 assert.ok(Q.isLegacy(d));assert.equal(m.legacy,true);
 assert.deepEqual(m.seq,['price','volume','total','cost']);
 assert.deepEqual(Q.model(c,complete(c,{price:'1',volume:'2',cost:'0'})).seq,['price','volume','cost']);
 assert.ok(!Q.isLegacy(complete(c,{sales:'1',cost:'0'})));
 assert.ok(!Q.isLegacy(Q.empty(c)));
 assert.equal(Q.valid(d),true);
 assert.equal(Q.valid(complete(c,{sales:'1',cost:'0'})),true);
 assert.equal(Q.valid({...Q.empty(c),answers:{total:'bad'}}),false);
 assert.equal(Q.valid({...Q.empty(c),answers:{sales:'3'}}),false);
});
test('질문 흐름 · 매출 답을 바꾸면 직접 입력한 매출만 지우고 비용 입력은 남긴다',()=>{
 const d=complete(c,{sales:'1',cost:'1'},{sales:manual(8),cost:manual(.5)});
 const changed=Q.choose(d,'sales','-2');
 assert.equal(changed.edits.sales,undefined);
 assert.equal(changed.edits.cost.value,.5);
 assert.equal(changed.answers.cost,'1');
 assert.equal(Q.choose(d,'sales','1'),d);
 assert.equal(Q.choose(d,'total','1'),d);
 assert.equal(Q.choose(d,'volume','bad'),d);
});

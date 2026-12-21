'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const cx=require('../scripts/naru-q28-check.cjs')(), engine=vm.runInContext('NaruQ28',cx);
const q={id:'a',driver_key:'buyers',group:'과자',base_won:1000}, price={...q,id:'b',driver_key:'price'};
test('Q28 product interaction, edit, unknown, skip and storage isolation',()=>{
 const a={a:3,b:3},run=answers=>engine.groupAnswers([q,price],answers);
 assert.ok(Math.abs(run(a).steps[0].delta-102.5)<1e-9);
 a.a=1;assert.ok(Math.abs(run(a).steps[0].delta+2.5)<1e-9);
 assert.deepEqual([2,5,6,null].map(i=>run({a:i}).states.a.status),['유지','모름','건너뛰기','미응답']);
 assert.throws(()=>run({old:3}));assert.throws(()=>run({a:7}));
 assert.throws(()=>engine.groupAnswers([q,{...price,driver_key:'volume'}],{}));
 assert.throws(()=>engine.groupAnswers([q,{...price,base_won:0}],{}));
 assert.equal(cx.localStorage,undefined);
});
test('Q28 negative margins, identified fixed cost and missing evidence',()=>{
 const run=policy=>engine.operatingDelta({name:'x',delta:100},policy,1000,-100);
 assert.equal(run({rule:'margin',ok:true}),-10);
 assert.ok(Math.abs(run({rule:'fixedDep',ok:true,variableWon:900})-10)<1e-9);
 assert.equal(run({rule:'hold',ok:false}),null);
 assert.throws(()=>run({rule:'linked',ok:true,variableWon:null}));
});
test('Q28 group cost denominator, elimination amount and scale',()=>{
 const cost={rule:'hold',ok:false,groups:{x:{rule:'linked',ok:true,variableBaseWon:200,variableWon:150}}};
 assert.equal(engine.operatingDelta({name:'x',delta:80},cost,500,30),20);
 assert.equal(engine.operatingDelta({name:'y',delta:80},cost,500,30),null);
 const g=engine.groupAnswers([q,price],{a:3},1.5);
 assert.ok(Math.abs(g.steps[0].delta-75)<1e-9);
 assert.throws(()=>engine.groupAnswers([q,q],{}));
});
test('Q28 caller identity and filing mismatch cannot start a live valuation',()=>{
 const c=vm.runInContext("companies.find(c=>c.code==='005930'&&!c.demo)",cx);
 const d={code:c.code,version:'Q2.8',questions:[{...q,active:true}],sales:1e6,cost:{ok:true,rule:'margin'}};
 const a=engine.open(c,d),b=engine.open(c,d),r=a.project({a:3});
 assert.equal(r.projection,null);assert.equal(a.evaluate(r,'per').value,null);
 assert.equal(a.methods(r).filter(x=>x.referenceOnly).length,16);
 assert.throws(()=>b.methods(r));assert.throws(()=>engine.open(c,{...d,code:'1'}));
});
test('Q28 opt-in preserves expense sensitivities without changing the historical margin path',()=>{
 const derive=vm.runInContext('FinoteProjection.derive',cx);
 const base={sales:100,op:-90,net:-10,pretax:-40,tax:-30,automatic:true,annualDifference:true};
 const scenario={sales:110,op:-85,targetOnly:true,months:12};
 assert.equal(derive(base,scenario).ni,-11);
 assert.equal(derive(base,{...scenario,holdExceptionalBridge:true}).ni,-5);
 assert.equal(derive({...base,financial:true},{...scenario,holdExceptionalBridge:true}).ni,-11);
});
test('Q28 end shares are not interchangeable with rounded-EPS proxies',()=>{
 const c=vm.runInContext("pubCompanies().find(c=>c.code==='161580')",cx);
 const d={code:'161580',version:'Q2.8',questions:[],receipt:'20260324000644',
  commonEvidence:{common:true,issued:23402747,own:0,end:23402747,prior:23116402,date:'2025-12-31',receipt:'20260324000644',source:'사업보고서'}};
 assert.doesNotThrow(()=>engine.open(c,d));
 d.commonEvidence.own=1;
 assert.throws(()=>engine.open(c,d),/기말 보통주/);
});

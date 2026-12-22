'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const cx=require('../scripts/naru-q28-check.cjs')();
const engine=vm.runInContext('NaruQ28',cx);
const company=vm.runInContext("pubCompanies().find(c=>c.code==='161580')",cx);
const h=vm.runInContext('FinoteBusiness.prepare',cx)(company).h;
const base={code:company.code,version:'Q2.9',receipt:h.receipts[0],questions:[]};
const facts={receipt:base.receipt,end:h.end,scope:h.scope,source:'test'};
const start=v=>engine.open(company,{...base,verifiedStatement:{...facts,...v}});
test('Q29 optional facts must match the original filing and units',()=>{
 for(const v of [{source:' '},{receipt:'bad'},{end:'2001-01-01'},{scope:'bad'},{netWon:1e18},{parentWon:1},{own:1},{dividendWon:-1}]){
  assert.throws(()=>start(v));
 }
 assert.doesNotThrow(()=>start({issued:100,own:3,common:97,dividendWon:0}));
 assert.throws(()=>start({issued:100,own:2,common:97}));
 assert.throws(()=>start({issued:100,own:3,common:97,preferred:2}));
 assert.throws(()=>start({issued:100,own:3,common:97,preferred:2,equalResidual:true,splitFactor:2}));
});
test('Q29 subsequent count is dated, sourced and never split twice',()=>{
 const post={observedCommon:97,observedOn:'2026-11-01',shareSource:'https://example.org/annual'};
 assert.doesNotThrow(()=>start(post));
 for(const x of [{observedOn:h.end},{shareSource:''},{common:97},{splitFactor:2},{additionalCommon:1}]){
  assert.throws(()=>start({...post,...x}));
 }
 assert.throws(()=>start({bridge:{pretaxWon:1,discontinuedWon:0,taxWon:0}}));
 assert.equal(cx.localStorage,undefined);
});
test('Q29 discontinued result stays in history and changes only opt-in terminal-year projections',()=>{
 const derive=vm.runInContext('FinoteProjection.derive',cx);
 const b={sales:100,op:10,net:-2,annualDifference:true,automatic:true};
 const future={sales:110,op:12,months:12,targetOnly:true,growth:10};
 const current={...b,continuingOnly:{pre:10,tax:2}};
 assert.ok(Math.abs(derive(current,future).ni-9.6)<1e-8);
 assert.equal(derive(current,{...future,targetOnly:false}).ni,derive(b,{...future,targetOnly:false}).ni);
 assert.equal(derive(b,future).ni,0);
 assert.equal(b.net,-2);
});
test('Q29 preferred extra is capped at profit and is not charged to losses',()=>{
 const derive=vm.runInContext('FinoteProjection.derive',cx);
 const b={sales:100,op:10,net:10,automatic:true,annualDifference:true,parentRatio:1,ordinaryRatio:.8,forecastPreferenceWon:1e8};
 for(const [op,expected] of [[10,7.2],[.5,0],[-10,-8]]){
  const x=derive(b,{sales:100,op,months:12,targetOnly:true});
  assert.ok(Math.abs(x.commonNI-expected)<1e-8);
 }
});

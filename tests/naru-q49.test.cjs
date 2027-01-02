'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const engine=vm.runInNewContext(fs.readFileSync(require.resolve('../landing/q30/runtime/naru-q28.js'),'utf8')+'\nNaruQ28');
function row(id,axis,rates=[-.11,-.03,0,.05,.13,0,0]){
  return {id,axis,group:'과자',driver_key:axis==='quantity'?'buyers':'price',base_won:100,calibration:{rates,source:'test',version:'fixture',method:'test',why:'test'}};
}
const a=row('a','quantity'),b=row('b','price');
test('Q4 quantity × price uses one net base and one interaction',()=>{
  const [g]=engine.groupAnswers([a,b],{a:3,b:3},1,true).steps;
  assert.equal(g.factor,1.1025);
  assert.ok(Math.abs(g.delta-10.25)<1e-10);
  const policy={rule:'margin',ok:true};
  const gain=engine.operatingDelta({delta:10},policy,100,100-70-20);
  assert.equal(10+gain,110-77-22);
  assert.equal(engine.operatingDelta({delta:10},policy,100,-20),-2);
  assert.equal(engine.operatingDelta({delta:10},policy,100,0),0);
  assert.equal(engine.operatingDelta({delta:10},{rule:'linked',ok:true,variableWon:60},100,10),4);
});
test('Q4 rejects absent evidence, overlapping total and component, invalid choices',()=>{
  for (const q of [{...a,calibration:null},row('a','quantity',[-1,-.1,0,.04,.12,0,0]),row('a','quantity',[0])])
    assert.throws(()=>engine.groupAnswers([q],{},1,true));
  for (const q of [{...a,id:'c',driver_key:'volume'},{...a,id:'c'},{...b,base_won:90}])
    assert.throws(()=>engine.groupAnswers([a,q],{},1,true));
  assert.throws(()=>engine.groupAnswers([a],{a:7},1,true));
  assert.equal(engine.groupAnswers([a],{a:1},1,true).states.a.pct,-3);
  assert.equal(engine.groupAnswers([a],{a:1}).states.a.pct,-5);
});
test('Q4 retains distinct non-forecast choices',()=>{
  const unchanged=[2,5,6,null].map(i=>engine.groupAnswers([a],{a:i},1,true));
  assert.equal(new Set(unchanged.map(x=>x.states.a.status)).size,4);
  assert.ok(unchanged.every(x=>x.steps[0].delta===0));
});

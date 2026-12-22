'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const root=path.resolve(__dirname,'../landing/q30');
const dataset=require('../landing/q30/pilot.json');
const scripts=require('../landing/q30/scripts.json');
function runtime(){
  let out;
  const self={postMessage:v=>{out=v;}};
  const ctx=vm.createContext({URL,console,structuredClone,self});
  for(const src of [...scripts,'q30/worker.js']){
    const f=src.startsWith('q30/')?path.join(root,['q30/bootstrap.js','q30/worker.js'].includes(src)?'':'runtime',src.slice(4)):path.join(root,'../../dist',src);
    vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:src});
  }
  return data=>{self.onmessage({data});return out;};
}
// Independent Q2.9.1 audit snapshots, in won per common share.
const golden={
  '005930':[438630.569446,440769.573479,440769.573479,440390.847468,440390.847468,439152.505819,439152.505819],
  '271560':[208149.651039,...Array(4).fill(218765.282356)]
};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' vs '+b);
for(const [code,input] of Object.entries(dataset)) test('Q3.0 '+code+' answer, report and valuation round trip',()=>{
  const run=runtime(),answers={};
  const init=run({input,answers});
  assert.ifError(init.error);
  const base=init.report;
  near(base.valuation.value,golden[code][0]);
  assert.equal(base.method,input.recommended);
  assert.equal(init.methods.length,16);
  for(const [i,q] of input.questions.entries()){
    for(const [index,rate] of [-.10,-.05,0,.05,.10,0,0].entries()){
      const res=run({answers:{[q.id]:index}});
      assert.ifError(res.error);
      const r=res.report;
      assert.equal(r.answers[q.id].index,index);
      assert.ok(Math.abs(r.salesWon-base.salesWon-q.base_won*input.scale*rate)<1);
      near(res.effects[i].value,r.valuation.value-base.valuation.value);
      if(index===3)near(r.valuation.value,golden[code][i+1]);
      if(!rate)near(base.valuation.value,r.valuation.value);
    }
  }
  const [first,second]=input.questions;
  const pair={[first.id]:3,[second.id]:3};
  const changed=run({answers:pair});
  assert.ok(Math.abs(changed.report.salesWon-base.salesWon-first.base_won*input.scale*.1025)<1);
  for(const m of changed.methods.filter(x=>x.usable)){
    const alt=run({answers:pair,method:m.id}).report;
    assert.equal(alt.method,m.id);
    near(alt.valuation.value,m.value);
    for(const key of ['salesWon','opWon','netWon','eps','bps'])near(alt[key],changed.report[key]);
  }
  // 화면의 항로 그림: 첫 답만 넣은 값을 거쳐 마지막 점이 리포트와 같아야 한다.
  assert.equal(changed.path.length,input.questions.length);
  near(changed.path[0].value,golden[code][1]);
  near(changed.path.at(-1).value,changed.report.valuation.value);
  assert.ok(Math.abs(changed.path.at(-1).op-changed.report.opWon)<1);
  near(run({answers:pair}).report.valuation.value,changed.report.valuation.value);
  assert.ok(run({answers:{[first.id]:7}}).error);
  assert.ok(run({input:{...input,receipt:'bad'},answers}).error);
});

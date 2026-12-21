'use strict';
// Run without a network connection. Optional argument: the original review300 codes.txt.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {B,filings,catalog,helpers}=require('./naru-catalog.cjs');
const {prepare,calculate,report}=require('./naru-report.cjs');
const near=(a,b)=>a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<Math.max(1e-8,Math.abs(b)*1e-10);
const count=()=>({companies:0,inputs:0,choices:0,impact:0,scenarios:0,mixed:0,ready:0,linked:0,range:0,zeroLinked:0,noSales:0});
function audit(sample){
  if(sample){
    assert.equal(sample.size,300);
    for(const k of sample)assert(filings.has(k),k);
  }
  const total=count(),pilot=count(),other=count(),used=new Set();
  for(const code of filings.keys()){
    const plan=prepare(code),base=calculate(plan,{});
    const stats=sample?.has(code)?pilot:other;
    const add=(k,n=1)=>{total[k]+=n;stats[k]+=n;};
    add('companies');
    if(base.value!==null)add('ready');
    if(!plan.questions.some(q=>q.engineKey))add('noSales');
    assert(near(base.sales,plan.ctx.h.row[1]),code);
    assert(near(base.op,plan.ctx.h.row[2]),code);
    // No v4 answer may change meaning; only the new planning keys are accepted.
    const old=code==='005930'?B.prepare(plan.ctx.c):plan.ctx;
    const mixed={},legacy={};
    let linked=0;
    for(const [n,q] of plan.active.entries()){
      const {key,engineKey}=q;
      used.add(q.id);
      assert(q.question&&q.hint&&q.formula&&q.report.watch,code+' '+key);
      assert.equal(q.choices.length,7);
      add('inputs');
      mixed[key]=legacy[engineKey]=[2,-1,1,-2][n%4];
      let changed=false;
      for(const v of B.directions){
        const x=calculate(plan,{[key]:v}),expected=B.compute(old,{[engineKey]:v});
        for(const metric of ['sales','op','value'])assert(near(x[metric],expected[metric]),code+' '+key+' '+metric);
        assert(near(x.net,expected.x.ni));
        if(!Number.isInteger(v)||v===0){
          assert(near(x.value,base.value)&&near(x.sales,base.sales));
        }else if(Number.isFinite(x.value)&&Number.isFinite(base.value)&&!near(x.value,base.value))changed=true;
        add('choices');
      }
      if(changed)linked++;
      const [story,impact,summary,alternate,watch]=report(plan,{[key]:1});
      const plus=calculate(plan,{[key]:1});
      assert.equal(story.judgments.length,1);assert.equal(story.judgments[0].key,key);
      assert.equal(impact.impacts.length,1);assert(near(impact.impacts[0].neutralValue,base.value));
      assert(near(summary.forecast.value,plus.value));
      assert.equal(watch.watch.length,1);assert.equal(watch.watch[0].keys[0],key);
      add('impact');
      if(Number.isFinite(base.value)&&Number.isFinite(plus.value)&&Math.abs(plus.value-base.value)>1e-7){
        const [scenario]=alternate.scenarios;
        assert.equal(scenario.key,key);
        assert(near(scenario.rows[1].value,base.value));
        assert(near(scenario.rows[2].value,B.compute(old,{[engineKey]:-1}).value));
        add('scenarios');
      }
    }
    const all=report(plan,mixed);
    const forecast=B.compute(old,legacy).value;
    assert(near(all[2].forecast.value,forecast));
    const comparisons=Array.from(plan.active,q=>{
      const reset=B.compute(old,{...legacy,[q.engineKey]:0}).value;
      return {key:q.key,size:Number.isFinite(forecast)&&Number.isFinite(reset)?Math.abs(forecast-reset):0};
    });
    const peak=Math.max(0,...comparisons.map(x=>x.size));
    const winners=comparisons.filter(x=>x.size>1e-7&&Math.abs(peak-x.size)<1e-7).map(x=>x.key);
    assert.deepEqual(all[1].winners.map(x=>x.key),winners,code);
    assert.deepEqual(all[3].scenarios.map(x=>x.key),winners,code);
    for(const s of all[3].scenarios){
      const q=plan.active.find(x=>x.key===s.key);
      for(const r of s.rows){
        const check=B.compute(old,{...legacy,[q.engineKey]:r.answer});
        assert(near(check.value,r.value)&&near(check.sales,r.sales)&&near(check.op,r.op)&&near(check.x.ni,r.net));
      }
    }
    if(plan.active.length>1)add('mixed');
    add('linked',linked);
    if(!linked)add('zeroLinked');
    if(linked>=5&&linked<=10)add('range');
    assert(linked<=10);
    assert(near(calculate(plan,{}).value,base.value));
  }
  assert.equal(total.companies,2446);
  return {total,...(sample?{pilot,other}:{}),declared:catalog.length,used:catalog.filter(x=>used.has(x.id)).length,
    helpers:helpers.filter(x=>used.has(x.id)).length,
    unused:catalog.filter(x=>!used.has(x.id)).map(x=>x.id)};
}
if(require.main===module){
  const sample=process.argv[2]?new Set(fs.readFileSync(process.argv[2],'utf8').trim().split(/[,\s]+/)):null;
  console.log(JSON.stringify(audit(sample),null,2));
}
module.exports=audit;

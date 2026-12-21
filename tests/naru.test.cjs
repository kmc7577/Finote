'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {B,companies,topics,catalog,helpers,index}=require('../scripts/naru-catalog.cjs');
const {prepare,calculate,report,exportPlan}=require('../scripts/naru-report.cjs');
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<Math.max(1e-7,Math.abs(b)*1e-11),a+' vs '+b);
const ss=prepare('005930');
test('137 distinct records, no resurrection of retired IDs or overlap with report IDs',()=>{
  assert.equal(catalog.filter(q=>q.origin==='원본').length,49);
  assert.equal(catalog.filter(q=>q.origin==='확장').length,88);
  assert.equal(index.size,137+helpers.length);
  assert.equal(index.has('B-02'),false);
  assert.equal(index.get('B-03').label,'고객이 맡기는 일의 양');
  for(const q of catalog){
    assert(!q.id.startsWith('REPORT-'));
    assert(q.hint&&q.description&&q.formula);
    if(q.id==='S-01'){assert.equal(q.question,null);continue;}
    assert(q.question&&q.report.increase&&q.report.same&&q.report.decrease&&q.report.counterfactual&&q.report.watch);
    assert.equal(q.choices.length,q.gate?0:7);
    for(const other of q.excludes)assert(index.get(other).excludes.includes(q.id));
  }
  for(const [,ids] of Object.values(B.patterns)){
    for(const k of ids)assert(!index.get(k).excludes.some(id=>ids.includes(id)),k);
  }
});
test('seven planning questions, five reusable definitions, two explicit scope holds, separate valuation',()=>{
  assert.deepEqual(ss.questions.map(x=>x.id),['C-01','C-02','M-01','B-19','M-02','C-01','C-02']);
  assert.deepEqual(new Set(ss.questions.map(q=>q.id)),new Set(Object.keys(topics)));
  assert.equal(ss.valuation.id,'V2');
  assert.equal(ss.active.length,6);
  for(const q of ss.questions){
    assert.match(q.question,/2027년.*최근 1년.*어떻게 달라질까요/);
    assert(q.hint&&q.unit&&q.scope&&q.report.watch);
  }
  for(const key of ['ai-servers','memory-per-server','1-M-01','V1','other']){
    assert.throws(()=>report(ss,{[key]:1}));
  }
  for(const v of ['1',3,NaN,null,undefined,false])assert.throws(()=>report(ss,{'tv-price':v}));
  assert.equal(ss.company.aiMemory.shareOfMemory,null);
  assert.equal(ss.questions.filter(q=>q.gate&&q.choices.length===0).length,2);
  assert.equal(B.prepare(companies.get('005930')).plan.group[1].ids[0],'M-01');
});
test('independent revenue and operating cost reconciliation, phone and TV have different weights',()=>{
  const base=calculate(ss,{}),phone=107084352/500626123,tv=22675828/500626123,memory=336314110/500626123;
  const changed=calculate(ss,{'phone-buyers':2,'phone-price':-1,'tv-buyers':-1,'memory-price':1});
  close(changed.sales,base.sales*(1+phone*.045-tv*.05+memory*.05));
  close(changed.op,base.op*(1+phone*.045-tv*.05)+base.sales*memory*.05);
  close(changed.steps[0].delta,base.sales*phone*.045);
  close(changed.steps[2].delta,-base.sales*tv*.05);
  close(changed.value,changed.perShare*changed.multiple);
  close(calculate(ss,{}).value,base.value);
});
test('five report sections track explicit judgments and compare only one variable at a time',()=>{
  const answers={'phone-buyers':-1,'memory-price':1,'tv-price':'skip','tv-buyers':'unknown'};
  const [story,impact,summary,alternative,watch]=report(ss,answers);
  assert.deepEqual(report(ss,answers).map(s=>s.id),['REPORT-01','REPORT-02','REPORT-03','REPORT-04','REPORT-05']);
  assert.equal(story.judgments.length,2);
  assert.equal(story.held.length,2);
  assert.equal(impact.winners[0].key,'memory-price');
  assert.deepEqual(watch.watch.flatMap(x=>x.keys),['phone-buyers','memory-price']);
  const rows=alternative.scenarios[0].rows;
  assert.deepEqual(rows.map(x=>x.answer),[1,0,-1]);
  for(const row of rows){
    const c=calculate(ss,{...answers,'memory-price':row.answer});
    close(row.value,c.value);close(row.op,c.op);close(row.net,c.net);
  }
  close(impact.winners[0].delta,rows[0].value-rows[1].value);
  close(summary.changes.value,rows[0].value-calculate(ss,{}).value);
  assert.equal(Math.round(rows[0].value),445813);
  assert.equal(Math.round(rows[1].value),437585);
  assert.equal(Math.round(rows[2].value),429357);
});
test('all positive, all negative, neutral, omitted and tied judgments stay distinct',()=>{
  for(const v of [2,-2,0,'unknown','skip']){
    const answers=Object.fromEntries(ss.active.map(q=>[q.key,v]));
    const [story,impact,,alt,watch]=report(ss,answers);
    assert.equal(story.judgments.length,Number.isInteger(v)?6:0);
    if(v===0||typeof v==='string'){
      assert.equal(impact.winners.length,0);
      assert.equal(alt.scenarios.length,0);
      assert.equal(watch.watch.length,v===0?6:0);
      close(calculate(ss,answers).value,calculate(ss,{}).value);
    }else assert(story.judgments.every(x=>x.answer===v));
  }
  const tie=report(ss,{'phone-buyers':1,'phone-price':1});
  assert.equal(tie[1].winners.length,2);
  assert.equal(tie[3].scenarios.length,2);
  assert.equal(report(ss,{})[0].omitted.length,6);
});
test('market multiples move valuation only, never carried over between PER and PBR',()=>{
  const per=prepare('005930','PER');
  for(const plan of [ss,per]){
    const x=calculate(plan,{}),y=calculate(plan,{[plan.valuation.key]:1});
    close(y.sales,x.sales);close(y.op,x.op);close(y.net,x.net);close(y.value,x.value*1.1);
    assert.equal(plan.valuation.choices[5].factor,null);
    assert.equal(plan.valuation.choices[6].factor,null);
  }
  assert.throws(()=>calculate(per,{V2:1}));
});
test('non-Samsung routes, segment caps and missing valuation outputs',()=>{
  const travel=prepare('032350'),x=calculate(travel,{}),y=calculate(travel,{'0-T-01':1});
  close(y.sales-x.sales,x.sales*.05*89141435/653447659);
  for(const code of ['271560','005380','035420','003490','253450','000020']){
    const p=prepare(code);
    const doc=exportPlan(p,{[p.active[0].key]:1});
    assert.equal(doc.report.length,5);
    assert.equal(doc.report[1].winners.length,1);
    assert(!JSON.stringify(doc).includes('undefined'));
  }
  for(const code of ['323410','330590']){
    const p=prepare(code),r=report(p,p.active.length?{[p.active[0].key]:1}:{});
    assert.equal(r[2].forecast.value,null);
    assert.equal(r[2].changes.value,null);
    assert.equal(r[1].winners.length,0);
    assert.equal(r[3].scenarios.length,0);
  }
});

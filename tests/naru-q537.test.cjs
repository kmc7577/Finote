'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applyQ4}=require('../landing/scripts/q4.mjs');
const {studies}=require('../landing/scripts/studies.mjs');
const {automatic}=require('../landing/scripts/automatic.mjs');
const {reviewed}=require('../landing/scripts/reviewed.mjs');
const {aligned}=require('../landing/scripts/aligned.mjs');
const {spaced}=require('../landing/scripts/spacing.mjs');
const {strengthen}=require('../landing/scripts/strengthen.mjs');
const {refine}=require('../landing/scripts/refine.mjs');
const {tune}=require('../landing/scripts/tune.mjs');
const {chartRows,revenueCoverage}=require('../landing/lib/revenue-coverage.ts');
const {revise}=require('../landing/scripts/q537.mjs');
const prior=require('../landing/lib/q532-catalog.json');
const current=require('../landing/lib/q537-catalog.json');
const changes=require('../tools/q537/questions.json');
const estimates=require('../landing/lib/q537-mix.json');
const replacement='057680-q537-maintenance-price';

test('Q5.37 검토 130건과 200개사의 이전 질문, 답변, 계산 범위',()=>{
  const ids=new Set(),applied=new Set();
  let oldTotal=0,total=0;
  for(let n=1;n<=20;n++) for(const e of require('../landing/q4/'+String(n).padStart(2,'0')+'.json')){
    const input=applyQ4(require('../landing/q31/'+e.code+'.json'),e);
    const base=reviewed(automatic(input,studies(input)));
    const original=tune(refine(strengthen(spaced(aligned(base)))),null);
    const saved=structuredClone(original);
    const d=revise(original);
    assert.deepEqual(original,saved);
    // Private peer inputs change some hashes. Check the transition here, exact hashes with real exports.
    assert.equal(d.inputDigest!==original.inputDigest,current[e.code].digest!==prior[e.code].digest,e.code);
    oldTotal+=original.questions.length;
    total+=d.questions.length;
    for(const row of changes.filter(x=>original.questions.some(q=>q.id===x.id))){
      const old=original.questions.find(q=>q.id===row.id);
      assert.ok(old,row.id);
      const q=d.questions.find(q=>q.id===(row.ref==='A31'?replacement:row.id));
      if(row.retire)assert.ok(!q);
      else if(row.ref!=='A08')assert.equal(q.question,row.question??old.question,row.ref);
      if(row.ref==='A08')assert.match(q.question,/체르나보다.*1월/);
      applied.add(row.ref);
    }
    const groups=new Map();
    for(const q of d.questions){
      assert(!ids.has(q.id));ids.add(q.id);
      assert(!groups.has(q.group)||groups.get(q.group)===q.base_won);
      groups.set(q.group,q.base_won);
      if(q.id!==replacement){
        assert.deepEqual(q.calibration.rates,original.questions.find(x=>x.id===q.id).calibration.rates);
      }
    }
    if(estimates[e.code]){
      const m=estimates[e.code];
      assert.deepEqual(Object.fromEntries(groups),m.groups);
      const cov=revenueCoverage(d,[...groups].map(([name,amount])=>({name,amount})),m.sales,'매출');
      assert.ok(cov.remainder?.breakdown?.length,e.code);
      const {rows}=chartRows(cov.parts,cov.remainder);
      assert(Math.abs(rows.reduce((s,p)=>s+p.ratio,0)-100)<.01,e.code);
    }
    if(e.code==='057680'){
      const q=d.questions.find(x=>x.id===replacement);
      assert.deepEqual(q.oldIds,[]);
      assert.ok(d.retiredIds.includes('057680-coupon-price'));
      assert.equal(q.base_won,3480228000);
      assert.equal(q.group,'maintenance');
      assert.equal(q.driver_key,'price');
      assert.deepEqual(d.questions.filter(x=>x.group===q.group).map(x=>x.axis),['quantity','price']);
      const [low,down,z,up,high,u,k]=q.calibration.rates;
      assert.ok(low<down&&down<0&&0<up&&up<high);
      assert.ok(Math.abs((1+down)*(1+up)-1)<1e-9&&Math.abs((1+low)*(1+high)-1)<1e-9);
      assert.deepEqual([z,u,k],[0,0,0]);
    }
    if(e.code==='002390')assert.ok(d.retiredIds.includes('002390-Q05'));
  }
  assert.deepEqual([oldTotal,total,applied.size],[839,838,130]);
});

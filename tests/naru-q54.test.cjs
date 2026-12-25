const test = require('node:test');
const assert = require('node:assert/strict');
const {applyQ4} = require('../landing/scripts/q4.mjs');
const {studies} = require('../landing/scripts/studies.mjs');
const {automatic,calibrate}=require('../landing/scripts/automatic.mjs');
const {worker,original}=require('../tools/q51/worker.cjs');
const active=require('../landing/lib/active-catalog.json');
const proposals=require('../tools/q54/short.json');
const panels=require('../tools/q54/observed.json');

test('Q5.4 preserves saved inputs and every historical question mapping',()=>{
  const seen=new Set(), observed=new Set(), catalog={};
  let reviewed=0,newFactors=0;
  for(let i=1;i<=20;i++)for(const patch of require('../landing/q4/'+String(i).padStart(2,'0')+'.json')){
    const k=patch.code;
    const raw=applyQ4(require('../landing/q31/'+k+'.json'),patch);
    const opts=studies(raw), before=JSON.stringify([raw,opts]);
    const x=automatic(raw,opts);
    assert.equal(JSON.stringify([raw,opts]),before);
    assert(![raw,...Object.values(opts)].some(v=>v.inputDigest===x.inputDigest));
    catalog[k]={digest:x.inputDigest,questions:x.questions.length};
    assert.deepEqual(x.questions.flatMap(q=>q.oldIds??[q.id]).sort(),raw.questions.map(q=>q.id).sort());
    assert.equal((opts.focus??raw).questions.length<4,!!proposals[k]);
    if(proposals[k])reviewed++;
    for(const q of x.questions){
      assert.ok(!seen.has(q.id)&&q.source&&q.scope&&q.base_won>0&&q.lead&&q.question);
      seen.add(q.id);
      if(q.oldIds?.length===0)newFactors++;
      const c=q.calibration,r=c.rates;
      assert.equal(r.length,7);
      assert(r[0]>-1 && r[0]<r[1] && r[1]<0 && r[3]>0 && r[3]<r[4]);
      for(const n of [2,5,6])assert.equal(r[n],0);
      if(panels[q.id]){
        observed.add(q.id);
        if(c.used){
          const old=(opts.focus??raw).questions.find(a=>a.id===q.id);
          for(const side of [-1,1]){
            if(c.used.includes(side)) assert(panels[q.id].moves.filter(x=>x.rate*side>0).length>=3);
            else for(const n of [2+side,2+side*2])assert.equal(r[n],old.calibration.rates[n]);
          }
        } else assert(q.holdReason || (c.version==="Q5.5" && q.priorHold));
      }
    }
  }
  assert.deepEqual(catalog,active);
  assert.deepEqual(observed,new Set(Object.keys(panels)));
  assert.equal(reviewed,54);
  assert.equal(newFactors,seen.size-790);
});
test('Q5.4 rejects duplicate observations and mixed horizons',()=>{
  const q={id:'fake',calibration:{parts:1,horizon:24,rates:[]}};
  const row={start:2022,end:2024,rate:.1};
  assert.throws(()=>calibrate(q,{moves:[row,row]}));
  assert.throws(()=>calibrate(q,{moves:[{...row,start:2023}]}));
});
test('Q5.4 Orion 49 cases independently apply each new price only to its own volume',()=>{
  const raw=original('271560'), opts=studies(raw), input=automatic(raw,opts);
  const project=worker(), base=project({input}).report;
  const home=Math.round(591666e6*1145838/1277439),rest=3327818352e3-home;
  const [qty,price]=input.questions;
  for(let i=0;i<7;i++)for(let j=0;j<7;j++){
    const part=({questions:[q,p]},b)=>{
      const v=q.calibration.rates[i],u=p.calibration.rates[j];
      return b*(v+u+v*u);
    };
    const expected=part(opts.study,home)+part(opts.focus,rest);
    const r=project({answers:{[qty.id]:i,[price.id]:j}}).report;
    assert(Math.abs(r.salesWon-base.salesWon-expected)<1);
    assert(Math.abs(r.businesses[0].delta-expected)<1);
  }
  const bad=structuredClone(input);
  bad.questions[0].segments[0].base++;
  assert.throws(()=>worker()({input:bad}));
});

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
const {basis,evidence,scaleNote}=require('../landing/lib/product-story.ts');
const prior=require('../landing/lib/q520-catalog.json');
const live=require('../landing/lib/active-catalog.json');
const patches=require('../tools/q521/decisions.json');
const panels=require('../tools/q521/panels.json');
const checks=require('../tools/q521/crosschecks.json');

test('Q5.21 retains all old digests, restores both directions and traces all revised labels',()=>{
  let issuers=0, sides=0, edits=0, total=0;
  const seen=new Set();
  for(let n=1;n<=20;n++) for(const entry of require('../landing/q4/'+String(n).padStart(2,'0')+'.json')) {
    const input=applyQ4(require('../landing/q31/'+entry.code+'.json'),entry);
    const old=strengthen(spaced(aligned(reviewed(automatic(input,studies(input))))));
    const before=structuredClone(old),d=refine(old);
    assert.deepEqual(before,old);
    assert.equal(prior[d.code].digest,old.inputDigest);
    assert.equal(live[d.code].digest,d.inputDigest);
    assert.equal(old.questions.length,d.questions.length);
    if(old.inputDigest!==d.inputDigest)issuers++;
    for(const [i,q] of d.questions.entries()){
      const o=old.questions[i];
      total++;
      if(!patches[q.id]){assert.deepEqual(q,o);continue;}
      assert.equal(q.id,o.id);
      assert.equal(q.base_won,o.base_won);
      const c=q.calibration;
      assert.deepEqual(c.rates.slice(5),o.calibration.rates.slice(5));
      assert.equal(c.rates[2],0);
      for(const [side,s] of [['up',1],['down',-1]]){
        const patch=patches[q.id][side];
        const a=2+s,b=2+2*s;
        if(!patch?.raw) for (const j of [a,b]) {
          assert.equal(c.rates[j],o.calibration.rates[j]);
          assert.equal(q.choices[j],o.choices[j]);
        }
        if(!patch)continue;
        sides++;seen.add(q.id);
        assert.equal(c.review520[side].method521,patch.method521);
        for(const j of [a,b]) {
          assert.ok(basis(q,j).includes(patch.method521));
          assert.ok(evidence(q,j).includes('Q5.21'));
          assert.ok(scaleNote(q,j).includes(patch.note521));
          assert.ok(s*c.rates[j]>0);
        }
        if(!patch.raw)continue;
        edits++;
        assert.ok(patch.n>=6 && patch.ind>=3 && patch.risk<.1 && patch.block521>.1);
        assert.equal(s,1);
        assert.ok(c.rates[a]<c.rates[b] && c.rates[a]!==o.calibration.rates[a]);
        assert.doesNotMatch(q.choices[a],/조금/);
      }
    }
  }
  assert.deepEqual([issuers,seen.size,sides,edits,total],[31,46,47,15,836]);
  assert.deepEqual(seen,new Set(Object.keys(patches)));
  assert.deepEqual(seen,new Set(Object.values(panels).flatMap(p=>p.targets.map(t=>t[0]))));
});

test('Q5.21: issuer sales, partial coverage and external activity are distinct',()=>{
  for(const k of ['010130-B28-5','010130-B28-7']){
    const r=checks[k];
    for(const [year,v] of Object.entries(r.quarterlyKg))
      assert.equal(v.reduce((a,b)=>a+b,0),r.annual[year]);
    assert.equal(patches[k].up.raw,undefined);
    assert.match(patches[k].up.finding,/본사/);
  }
  assert.equal(patches['192820-N01-total'].up.raw,undefined);
  for(const [id,r] of Object.entries(checks)){
    assert.ok(patches[id] && r.source && r.limit && r.scope,id);
  }
});

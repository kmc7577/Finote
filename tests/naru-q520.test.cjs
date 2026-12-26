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
const {basis,evidence,scaleNote}=require('../landing/lib/product-story.ts');
const current=require('../landing/lib/active-catalog.json');
const checks=require('../tools/q520/basis.json');
const edits=require('../tools/q520/edits.json');

test('Q5.20 preserves snapshots and ties each direction to the chosen evidence',()=>{
  const rows=new Map();
  let changed=0,edited=0,checksMade=0;
  for(let n=1;n<=20;n++) for(const patch of require('../landing/q4/'+String(n).padStart(2,'0')+'.json')) {
    const base=applyQ4(require('../landing/q31/'+patch.code+'.json'),patch);
    const old=spaced(aligned(reviewed(automatic(base,studies(base)))));
    const snapshot=structuredClone(old),live=strengthen(old);
    assert.deepEqual(snapshot,old);
    assert.equal(live.inputDigest,current[patch.code].digest);
    for(const [k,q] of live.questions.entries()) {
      const prev=old.questions[k],c=q.calibration,r=c.rates;
      assert(!rows.has(q.id));
      rows.set(q.id,q);
      assert.equal(q.id,prev.id);
      assert.equal(prev.base_won,q.base_won);
      assert.equal(prev.scope,q.scope);
      assert.deepEqual(c.review520,checks[q.id]);
      assert.equal(q.question,edits[q.id]?.question??prev.question);
      assert.equal(q.lead,edits[q.id]?.lead??prev.lead);
      edited+=+(q.question!==prev.question || q.lead!==prev.lead);
      for(const i of [2,5,6]) {
        assert.equal(r[i],0);
        assert.equal(q.choices[i],prev.choices[i]);
        if(c.review520)assert.match(basis(q,i),/기존 수준/);
      }
      for(const [side,i,j,s] of [['down',1,0,-1],['up',3,4,1]]) {
        const info=c.review520?.[side];
        assert(s*r[j]>s*r[i] && s*r[i]>0);
        const different=r[i]!==prev.calibration.rates[i] || r[j]!==prev.calibration.rates[j];
        assert.equal(different,!!info?.revised);
        changed+=+different;
        if(!info) continue;
        checksMade++;
        for (const a of [i,j]) {
          assert((basis(q,a)+evidence(q,a)).includes(info.limit));
          assert(scaleNote(q,a).includes(info.label));
          assert(evidence(q,a).includes(info.finding));
          assert(evidence(q,a).includes(info.source));
        }
      }
    }
  }
  assert.deepEqual([rows.size,edited,changed,checksMade],[836,90,43,91]);
  const samsung=rows.get('005930-Q52-04');
  assert.match(basis(samsung,4),/4.71%.*44.56%.*8.51%.*29.35%/);
  assert.match(evidence(samsung,4),/5건.*63%.*연간 평균/);
  assert.match(basis(samsung,4),/15개월.*섞지/);
  assert.doesNotMatch(basis(samsung,4),/연간 평균/);
  assert.match(evidence(samsung,1),/45%/);
  assert.match(evidence(rows.get('015760-B28-2'),3),/15건.*한국전력통계/);
  assert.match(basis(rows.get('q21-322000-panel-price'),0),/시장 자료/);
});

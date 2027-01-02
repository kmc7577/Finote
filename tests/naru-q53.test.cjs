const test = require('node:test');
const assert = require('node:assert/strict');
const {applyQ4} = require('../landing/scripts/q4.mjs');
const {studies} = require('../landing/scripts/studies.mjs');
const variants = require('../landing/lib/study-catalog.json');
const catalog = require('../landing/lib/q4-catalog.json');
const {original} = require('../tools/q51/worker.cjs');

test('Q5.3 preserves legacy documents and covers every question exactly once per variation', () => {
  const counts={classic:0,focus:0,study:0,main:0,switched:0};
  const rebuilt={};
  for(let i=1;i<=20;i++) {
    for(const patch of require('../landing/q4/'+String(i).padStart(2,'0')+'.json')) {
      const code=patch.code;
      const old=applyQ4(require('../landing/q31/'+code+'.json'),patch);
      const before=structuredClone(old);
      const group=studies(old);
      assert.deepEqual(old,before);
      assert.equal(old.inputDigest,catalog[code].digest);
      counts.classic+=old.questions.length;
      const use=!!group.focus;
      counts.main+=(use?group.focus:old).questions.length;
      if(use) counts.switched++;
      const known=new Set([old.inputDigest]);
      for(const [kind,data] of Object.entries(group)) {
        const nq=data.questions.length;
        (rebuilt[code]??={})[kind]={digest:data.inputDigest,questions:nq};
        counts[kind]+=nq;
        assert(!known.has(data.inputDigest));
        known.add(data.inputDigest);
        const ids=data.questions.flatMap(q=>q.oldIds??[q.id]);
        assert.deepEqual(ids.sort(),old.questions.map(q=>q.id).sort());
        for(const q of data.questions) {
          assert.equal(q.choices.length,7);
          const r=q.calibration.rates;
          assert(r[0]<r[1] && r[1]<0 && r[3]>0 && r[4]>r[3]);
          assert.equal(r[2],0);
          assert.equal(r[5],0);
          assert.equal(r[6],0);
          if(!q.oldIds || q.calibration.version!=='Q5.3') continue;
          for(let k=0;k<7;k++) {
            const f=old.questions.filter(x=>q.oldIds.includes(x.id));
            const expected=f.reduce((v,x)=>v*(1+x.calibration.rates[k]),q.base_won);
            assert(Math.abs(expected/q.base_won-1-r[k])<1e-12);
          }
        }
      }
    }
  }
  assert.deepEqual(rebuilt,variants);
  assert.deepEqual(counts,{classic:970,focus:403,study:8,main:790,switched:122});
});

test('Q5.3 company-specific data is limited to the studied business',()=>{
  const ss=studies(original('005930'));
  assert.deepEqual(ss.study.questions.slice(2).map(({previousId,...q})=>({...q,id:previousId})),ss.focus.questions.slice(2));
  assert.equal(ss.study.questions[0].calibration.version,'Q5.2-issuer');
  const orion=studies(original('271560'));
  const domestic=Math.round(591666e6*1145838/1277439);
  for(const q of orion.study.questions) {
    assert.equal(q.base_won,domestic);
    assert(q.calibration.fallback);
    assert(q.calibration.source.includes('감소'));
    assert(q.base_won<orion.focus.questions[0].base_won);
  }
});

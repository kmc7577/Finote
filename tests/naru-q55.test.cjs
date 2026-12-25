const test=require('node:test');
const assert=require('node:assert/strict');
const {applyQ4}=require('../landing/scripts/q4.mjs');
const {studies}=require('../landing/scripts/studies.mjs');
const {legacy54,automatic}=require('../landing/scripts/automatic.mjs');
const {applyEvidence}=require('../landing/scripts/evidence.mjs');
const historical=require('../landing/lib/q54-catalog.json');
const current=require('../landing/lib/active-catalog.json');
const evidence=require('../tools/q55/selected.json');

test('Q5.5 keeps historical digests and never overwrites the unsupported side',()=>{
  const used=new Set();
  for(let i=1;i<=20;i++)for(const row of require('../landing/q4/'+String(i).padStart(2,'0')+'.json')){
    const code=row.code;
    const raw=applyQ4(require('../landing/q31/'+code+'.json'),row);
    const opts=studies(raw),old=legacy54(raw,opts),saved=structuredClone(old);
    const next=applyEvidence(old);
    assert.deepEqual(next,automatic(raw,opts));
    assert.deepEqual(old,saved);
    assert.equal(old.inputDigest,historical[code].digest);
    assert.equal(next.inputDigest,current[code].digest);
    assert.deepEqual(next.questions.map(q=>q.id),old.questions.map(q=>q.id));
    next.questions.forEach((q,i)=>{
      const prev=old.questions[i],item=evidence[q.id];
      if(!item) return assert.deepEqual(q,prev);
      assert(!used.has(q.id));
      used.add(q.id);
      assert.notEqual(old.inputDigest,next.inputDigest);
      assert.equal(q.base_won,prev.base_won);
      assert.equal(q.calibration.version,'Q5.5');
      for(const s of [1,-1]){
        const pair=s===1?item.increase:item.decrease;
        for(let k=1;k<=2;k++){
          const j=2+s*k;
          assert.equal(q.calibration.rates[j],pair?s*pair[k-1]:prev.calibration.rates[j]);
          assert.equal(!!q.calibration.status[j],!pair);
        }
      }
    });
  }
  assert.deepEqual(used,new Set(Object.keys(evidence)));
});
test('Q5.5 rejects mismatched firms, periods, insufficient or inverted evidence',()=>{
  const [id,row]=Object.entries(evidence)[0];
  const mock={code:row.code,questions:[{id,axis:row.axis,calibration:{
    parts:1,horizon:row.horizon,version:row.previous,rates:[-.2,-.1,0,.1,.2,0,0]
  }}]};
  assert.doesNotThrow(()=>applyEvidence(mock,{[id]:row}));
  for(const patch of [{code:'wrong'},{horizon:12},{increase:[.2,.15]},{increase:[.1,.2],up:1},
    {decrease:[.3,1]},{source:''},{years:[2027]},{increase:null,decrease:null}]){
    assert.throws(()=>applyEvidence(mock,{[id]:{...row,...patch}}));
  }
});
test('Q5.5 keeps a source locator for each derived series, with no brokerage model input',()=>{
  const ledger=require('../tools/q55/sources.json');
  assert.deepEqual(new Set(Object.keys(ledger)),new Set(Object.values(evidence).map(x=>x.ref)));
  for(const locators of Object.values(ledger)){
    assert(locators.length>0);
    for(const [where,date,link] of locators){
      assert(where && date && link.startsWith('https://'));
      assert(['ecos.bok.or.kr','www.sec.gov','dart.fss.or.kr','kind.krx.co.kr','sdmx.oecd.org','ec.europa.eu',
        'www.hyundaimotorgroup.com','www.newswire.co.kr','www.mk.co.kr','www.lg.co.kr','lg.co.kr','power.larc.nasa.gov'
      ].includes(new URL(link.split(' ')[0]).hostname));
    }
  }
});

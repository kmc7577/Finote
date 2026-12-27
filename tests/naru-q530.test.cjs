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
const {evidence}=require('../landing/lib/product-story.ts');
const {tune}=require('../landing/scripts/tune.mjs');
const {updatedMix}=require('../landing/scripts/aligned.mjs');
const {chartRows,revenueCoverage}=require('../landing/lib/revenue-coverage.ts');
const catalog=require('../landing/lib/q527-catalog.json');
const introduced=require('../landing/lib/q530-mix.json');
const map=require('../tools/q530/wording.json');

test('Q5.32 신규 사업에는 해당 대가만 적용하고 기존 버전과 질문을 보존한다',()=>{
  const seen=new Set(),added=[],reworded=[],changed=[];
  const amounts={'039240':5082768000,'088910':37480000000,'163280':304000000};
  let total=0;
  for(let n=1;n<=20;n++) for(const e of require('../landing/q4/'+String(n).padStart(2,'0')+'.json')){
    const input=applyQ4(require('../landing/q31/'+e.code+'.json'),e);
    const base=reviewed(automatic(input,studies(input)));
    const previous=refine(strengthen(spaced(aligned(base))));
    const frozen=structuredClone(previous);
    const d=tune(previous,null);
    const code=e.code;
    assert.equal(catalog[code].digest,frozen.inputDigest);
    assert.deepEqual(previous,frozen);
    total++;
    assert.equal(d.questions.length,frozen.questions.length+Number(!!amounts[code]));
    for(const [i,q] of d.questions.entries()){
      const old=frozen.questions[i];
      assert(q.source && q.scope && q.active && q.base_won>0 && q.lead && q.question.endsWith('?'));
      assert(!seen.has(q.id));seen.add(q.id);
      if(old){
        assert.equal(old.id,q.id);
        assert.equal(old.base_won,q.base_won);
        if(old.question!==q.question){
          assert.equal(map[code],q.question);
          reworded.push(code);
        }
        if(old.calibration.rates.some((r,j)=>r!==q.calibration.rates[j])){
          assert.equal(q.calibration.review520.up.version529,'Q5.29');
          changed.push(q.id);
        }
      }else{
        assert.equal(q.base_won,amounts[code]);
        assert(!previous.questions.some(v=>v.group===q.group));
        assert.equal(q.calibration.grade,'가정');
        assert.equal(q.calibration.rates.length,7);
        assert.equal(q.axis,'quantity');
        const mix=updatedMix(base,d);
        assert.deepEqual(mix,introduced[code]);
        for(const entry of [previous,d]){
          const businesses=Object.entries(Object.fromEntries(entry.questions.map(v=>[v.group,v.base_won]))).map(([name,amount])=>({name,amount}));
          const coverage=revenueCoverage(entry,businesses,mix.sales,'매출');
          const {rows}=chartRows(coverage.parts,coverage.remainder);
          assert(Math.abs(rows.reduce((s,x)=>s+x.ratio,0)-100)<.01,code);
          assert(coverage.remainder.breakdown?.length);
          if(entry===d) assert(!coverage.remainder.breakdown.some(x=>x.name.includes('병아리')||x.name.includes('바이오가스 모듈')||x.name.includes('가공 수수료')));
        }
        added.push(code);
      }
    }
  }
  assert.deepEqual(added.sort(),Object.keys(amounts).sort());
  assert.deepEqual(reworded.sort(),Object.keys(map).sort());
  assert.deepEqual(changed.sort(),Object.keys(require('../tools/q529/decisions.json')).sort());
  assert.deepEqual([total,seen.size],[200,839]);
});
test('송원산업 배수 보강은 검증한 세 회사와 같은 7개 월말에만 허용한다',()=>{
  const dates=['20260331','20260430','20260529','20260630','20260731','20260831','20261130'];
  const peers=['221980','191410'];
  const input={code:'004430',inputDigest:catalog['004430'].digest,questions:[],recommended:'pbr',
    peerProfile:{peers,methods:{pbr:{dates:dates.slice(-1),own:1,values:[1,1],weight:.4,common:1}}}};
  const example={code:input.code,peers,dates,before:dates.slice(-1),own:2,values:[3,4]};
  const result=tune(input,example).peerProfile.methods.pbr;
  assert.deepEqual([result.common,result.grade,result.weight],[7,'D',.4]);
  assert.equal(tune(input,null).peerProfile.methods.pbr.common,1);
  for(const change of [{dates:dates.slice(1)},{values:[-1,2]},{peers:[...peers].reverse()},{before:[]}]){
    assert.throws(()=>tune(input,{...example,...change}));
  }
});
test('후속 공시 주식 수는 자기주식을 뺀 뒤 적용하고 신규 분석에서만 반영한다',()=>{
  const evidence=require('../tools/q530/shares.json');
  const units={'000890':27333519,'009460':12131189,'083470':21338922};
  for(const code of Object.keys(evidence)){
    const frozen={code,inputDigest:catalog[code].digest,questions:[{id:'a'},{id:'b',axis:'price'}],
      verifiedStatement:{receipt:'20260301123456',end:'2025-12-31',observedCommon:1},receipt:'20260301123456'};
    const d=tune(frozen,null),s=d.verifiedStatement;
    assert.equal(s.common+s.preferred+s.additionalCommon,units[code]);
    assert.equal(s.observedCommon,undefined);
    assert.equal(frozen.verifiedStatement.observedCommon,1);
    assert.equal(d.shareReceipts[0],evidence[code].receipt);
    assert.equal(!!d.shareLimit,code==='009460');
  }
});
test('현대차 발표 자료 주소의 일부를 공시 접수번호로 보여주지 않는다',()=>{
  const q={calibration:{rates:[-0.2,-0.1,0,.1,.2],review520:{up:{ref:'20260318001394 · 00000000001287',label:'자동차',n:4}}}};
  const ref=evidence(q,3);
  assert(ref.includes('20260318001394')&&!ref.includes('00000000001287'));
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applyQ4}=require('../landing/scripts/q4.mjs');
const {studies}=require('../landing/scripts/studies.mjs');
const {automatic}=require('../landing/scripts/automatic.mjs');
const {reviewed}=require('../landing/scripts/reviewed.mjs');
const {aligned,updatedMix}=require('../landing/scripts/aligned.mjs');
const {revenueCoverage,chartRows}=require('../landing/lib/revenue-coverage.ts');
const old=require('../landing/lib/q512-catalog.json');
const current=require('../landing/lib/active-catalog.json');
const mix=require('../landing/lib/q517-mix.json');
const issuers={};
for(let n=1;n<=20;n++)for(const patch of require('../landing/q4/'+String(n).padStart(2,'0')+'.json')){
  const code=patch.code;
  const historical=require('../landing/q31/'+code+'.json');
  const q4=applyQ4(historical,patch);
  const before=reviewed(automatic(q4,studies(q4)));
  const saved=structuredClone(before);
  const after=aligned(before);
  issuers[code]={historical,before,saved,after};
}

test('200개사의 과거 문항과 원본, 최신 선택지, 버전과 이관 관계를 검사한다',()=>{
  const ids=new Set();
  let changed=0,added=0,removed=0;
  assert.equal(Object.keys(issuers).length,200);
  for(const [code,{historical,before,saved,after}] of Object.entries(issuers)){
    assert.deepEqual(before,saved);
    assert.equal(before.inputDigest,old[code].digest);
    assert.deepEqual(current[code],{digest:after.inputDigest,questions:after.questions.length},code);
    if(after!==before) changed++;
    assert.deepEqual(after.questions.flatMap(q=>q.oldIds??[q.id]).concat(after.retiredIds??[]).sort(),
      historical.questions.map(q=>q.id).sort(),code);
    removed+=before.questions.filter(q=>!after.questions.some(a=>a.id===q.id)).length;
    const seen=new Map();
    for(const q of after.questions){
      if(!before.questions.some(b=>b.id===q.id))added++;
      assert(!ids.has(q.id));ids.add(q.id);
      assert(q.active&&q.product&&q.lead&&q.question.endsWith('?')&&q.source&&q.scope&&q.base_won>0,q.id);
      assert.equal(q.choices.length,7);
      const r=q.calibration.rates;
      assert(r.length===7 && r.every(Number.isFinite) && r[0]<r[1] && r[1]<0 && r[3]>0 && r[4]>r[3],q.id);
      assert.deepEqual([r[2],r[5],r[6]],[0,0,0]);
      if(seen.has(q.group)) assert.equal(seen.get(q.group),q.base_won,q.id);
      seen.set(q.group,q.base_won);
    }
    assert.deepEqual(updatedMix(before,after),mix[code],code);
  }
  assert.deepEqual([changed,added,removed,ids.size],[66,17,2,836]);
});
test('수정한 매출 구성은 계산 기준과 일치하고 고정 항목은 뒤에 둔다',()=>{
  for(const [code,entry] of Object.entries(mix)){
    const {after}=issuers[code];
    const businesses=Object.entries(entry.groups).map(([name,amount])=>({name,amount}));
    const c=revenueCoverage(after,businesses,entry.sales,'매출');
    assert.equal(c.note,entry.note || undefined,code);
    const {rows}=chartRows(c.parts,c.remainder);
    assert(Math.abs(rows.reduce((s,x)=>s+x.ratio,0)-100)<.01);
    if(c.remainder) assert.deepEqual(rows.slice(c.parts.length),c.remainder.breakdown);
    assert.equal(revenueCoverage({...after,receipt:'0'},businesses,entry.sales,'매출').note,undefined);
  }
});
test('단말은 통신 서비스와 분리하고 카카오의 기존 합산 질문은 제거한다',()=>{
  const kt=issuers['030200'].after;
  const q=kt.questions.at(-1);
  assert.deepEqual(q.calibration.rates,issuers['032640'].after.questions.at(-1).calibration.rates);
  const rule=kt.cost.groups[q.group];
  assert.equal(rule.variableBaseWon-rule.variableWon,4800000000);
  const kakao=issuers['035720'].after;
  assert(!kakao.questions.some(q=>q.id==='035720-Y29-5'));
  assert.deepEqual(kakao.questions.slice(0,3).map(q=>q.calibration.rates),
    issuers['397810'].after.questions.slice(0,3).map(q=>q.calibration.rates));
  assert.equal(mix['035720'].groups['톡비즈 광고']+mix['035720'].groups['톡비즈 커머스'],2257e9);
});
test('셀로맥스는 검토 전후 자료의 범위와 공통 월말이 다르면 새 배수를 사용하지 않는다',()=>{
  const {before,after}=issuers['471820'];
  assert(!after.peerProfile);
  assert.throws(()=>aligned({...before,peerProfile:{snapshot:'a'}},{origin:'b'}));
  assert.throws(()=>aligned({...before,peerProfile:{snapshot:'a',basisMonth:'202611',peers:['357230','270870','377220']}},
    {origin:'a',members:['471820','357230','270870'],methods:{per:{dates:['20260131']}}}));
});

test('한 질문의 차이와 수량·가격을 함께 바꾼 전체 효과, 내부 거래 범위를 구별한다',()=>{
  const {reportStory}=require('../landing/lib/report-story.ts');
  const {eliminationRange}=require('../landing/lib/product-story.ts');
  const q=issuers['035720'].after.questions.slice(0,2);
  const story=reportStory({questions:q,target_period:'2027년'},{base:{valuation:{value:1000}},
    report:{answers:{[q[0].id]:{index:3,pct:10},[q[1].id]:{index:1,pct:-5}},valuation:{value:1045},opWon:10.45e8,salesWon:104.5e8,
      businesses:[{name:q[0].group,amount:100e8,delta:4.5e8,quantity:1.1,unitFactor:.95,interaction:-.5e8}]},
    effects:[{id:q[0].id,sales:9.5e8,op:.95e8,value:95},{id:q[1].id,sales:-5.5e8,op:-.55e8,value:-55}]});
  assert.match(story.combined,/반대 방향.*4.50억 원.*4.5%.*−0.50억 원/);
  assert.match(story.impact,/9.50억 원/);
  assert.equal(eliminationRange('036580',969631056000,1e8),'');
  assert.match(eliminationRange('001680',3817220e6,-381722e6),/−3,817.*−2,941/);
});

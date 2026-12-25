const test = require('node:test');
const assert = require('node:assert/strict');
const {applyQ4} = require('../landing/scripts/q4.mjs');
const {studies} = require('../landing/scripts/studies.mjs');
const {automatic} = require('../landing/scripts/automatic.mjs');
const {reviewed} = require('../landing/scripts/reviewed.mjs');
const {recalibrate} = require('../landing/scripts/recalibrate.mjs');
const {basis} = require('../landing/lib/product-story.ts');
const {revenueCoverage,chartRows} = require('../landing/lib/revenue-coverage.ts');
const prior = require('../landing/lib/q55-catalog.json');
const current = require('../landing/lib/active-catalog.json');
const mix = require('../landing/lib/reviewed-mix.json');
const records = require('../tools/q512/series.json');

function* inputs(){
  for(let i=1;i<=20;i++) for(const patch of require('../landing/q4/'+String(i).padStart(2,'0')+'.json')){
    const raw=applyQ4(require('../landing/q31/'+patch.code+'.json'),patch);
    yield automatic(raw,studies(raw));
  }
}
test('Q5.12 keeps saved inputs intact, audits each new scope and renders fixed items last',()=>{
  const used=new Set(), ids=new Set(), companies=new Set();
  let additions=0,retired=0,changes=0;
  for(const old of inputs()){
    const code=old.code;
    companies.add(code);
    const snapshot=structuredClone(old);
    const input=reviewed(old);
    assert.deepEqual(old,snapshot);
    assert.equal(old.inputDigest,prior[code].digest);
    assert.deepEqual(current[code],{digest:input.inputDigest,questions:input.questions.length},code);
    if(input!==old) {
      assert.notEqual(input.inputDigest,old.inputDigest);
      changes++;
      assert.doesNotMatch(input.reviewNotice??'',/보강 필요|분리 필요|승인 보류|검증 필요|구분 필요/);
    }
    const groups=new Map();
    for(const q of input.questions){
      assert(!ids.has(q.id),q.id);
      ids.add(q.id);
      if(!old.questions.some(prev=>prev.id===q.id) && q.oldIds?.length===0) additions++;
      groups.set(q.group,q.base_won*(input.align?input.scale:1));
    }
    retired+=input.retiredIds?.length??0;
    const d=mix[code];
    if(!d) continue;
    used.add(code);
    assert.deepEqual(Object.fromEntries(groups),d.groups,code);
    assert.equal(d.sales,Math.round(input.align?input.engineSalesWon:input.sales));
    const businesses=Array.from(groups,([name,amount])=>({name,amount}));
    const coverage=revenueCoverage(input,businesses,d.sales,'매출');
    assert.equal(coverage.note,d.note,code);
    const {rows}=chartRows(coverage.parts,coverage.remainder);
    assert(Math.abs(rows.reduce((s,r)=>s+r.ratio,0)-100)<.01,code);
    if(coverage.remainder) {
      const fixed=coverage.remainder.breakdown;
      assert(fixed?.length,code);
      assert.deepEqual(rows.slice(-fixed.length),fixed);
    }
    assert(!revenueCoverage({...input,receipt:'bad'},businesses,d.sales,'매출').note);
  }
  assert.deepEqual(used,new Set(Object.keys(mix)));
  assert.deepEqual([companies.size,changes,ids.size,additions,retired],[200,27,821,14,1]);
});
test('Q5.10 replaces only the supported direction and rejects mixed anchors',()=>{
  const rows=new Map(Array.from(inputs(),x=>[x.code,x]));
  assert.equal(records.length,9);
  for(const row of records){
    const old=rows.get(row.code);
    const q=old.questions.find(q=>q.id===row.id);
    const upd=reviewed(old).questions.find(q=>q.id===row.id);
    const c=upd.calibration;
    assert.equal(c.version,'Q5.10');
    assert(!upd.holdReason);
    for(const i of [0,1,3,4]){
      if(c.status[i]){
        assert.equal(c.rates[i],q.calibration.rates[i]);
        assert.match(basis(upd,i),/이 방향/);
      }else assert.equal(basis(upd,i),c.why);
    }
    assert.throws(()=>recalibrate(q,{...row,price:[0,...row.price.slice(1)]}));
    assert.throws(()=>recalibrate(q,{...row,group:'unmatched'}));
    assert.throws(()=>recalibrate(q,{...row,price:Array(7).fill(1),sales:row.sales?.map(()=>row.sales.at(-1))}));
  }
});
test('a sale answer can never become an expired voucher answer or be counted twice',()=>{
  const old=Array.from(inputs()).find(x=>x.code==='057680');
  const fresh=reviewed(old);
  for(const kind of ['price','volume']){
    const id='057680-coupon-'+kind;
    assert(old.questions.some(q=>q.id===id));
    assert(!fresh.questions.some(q=>q.id===id));
    assert.deepEqual(fresh.questions.find(q=>q.id==='057680-q59-expired-'+kind).oldIds,[id]);
  }
  assert.throws(()=>reviewed(fresh));
  assert.throws(()=>reviewed(old,[{[old.code]:{add:[old.questions[0]]}}]));
});

test('cubic metres use the same printable Korean unit for measuring, wrapping and embedding',()=>{
  const {createPdf}=require('../landing/lib/pdf-writer.ts');
  const chars=[...' ?세제곱미터1당'];
  const bytes=Buffer.alloc(chars.length*6);
  chars.forEach((c,i)=>{
    bytes.writeUInt16BE(c.charCodeAt(0),i*6);
    bytes.writeUInt16BE(i,i*6+2);
    bytes.writeUInt16BE(1000,i*6+4);
  });
  const pdf=createPdf({body:{metrics:bytes}});
  assert.equal(pdf.width('1㎥당',10),pdf.width('1세제곱미터당',10));
  assert.deepEqual(pdf.wrap('1㎥당',10,30),['1세제','곱미터','당']);
  pdf.text(0,10,'1㎥당',10,[0,0,0]);
  assert.equal(pdf.missing.size,0);
});

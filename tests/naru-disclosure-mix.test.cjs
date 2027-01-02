const test=require('node:test');
const assert=require('node:assert/strict');
const disclosures=require('../landing/lib/disclosure-mix.json');
const {chartRows,revenueCoverage}=require('../landing/lib/revenue-coverage.ts');
const {applyQ4}=require('../landing/scripts/q4.mjs');
const {studies}=require('../landing/scripts/studies.mjs');
const {automatic}=require('../landing/scripts/automatic.mjs');

test('현재 200개사 질문에서 135개 공시의 범위, 금액, 차감, 표시 순서 대조',()=>{
  const seen=new Set();
  let matched=0, roundingOnly=0, deductions=0;
  for(let batch=1;batch<=20;batch++) {
    for(const patch of require('../landing/q4/'+String(batch).padStart(2,'0')+'.json')){
      const code=patch.code;
      assert(!seen.has(code));
      seen.add(code);
      const d=disclosures[code];
      if(!d) continue;
      const raw=applyQ4(require('../landing/q31/'+code+'.json'),patch);
      const input=automatic(raw,studies(raw));
      const groups=new Map();
      for(const q of input.questions.filter(q=>q.active)) groups.set(q.group,q.base_won*(input.align?input.scale:1));
      const businesses=Array.from(groups,([name,amount])=>({name,amount}));
      const sales=input.align?input.engineSalesWon:input.sales;
      assert.equal(d.receipt,input.receipt);
      assert.equal(d.scope,input.engineScope);
      assert.equal(d.end,input.engineEnd);
      assert.equal(d.sales,Math.round(sales));
      assert.deepEqual(d.groups,Object.fromEntries(groups));
      assert(d.source && /^\d{14}$/.test(d.receipt));
      const balance=[...groups.values(),...d.rows.map(r=>r.amount),d.rounding].reduce((a,v)=>a+BigInt(Math.round(v)),0n);
      assert.equal(balance,BigInt(Math.round(sales)),code);
      assert(d.rows.every(r=>r.name && Number.isSafeInteger(r.amount) && r.amount!==0));
      assert(Math.abs(d.rounding)<=2e6 && Math.abs(d.rounding)<sales*0.0001);
      const actual=revenueCoverage(input,businesses,sales/1e8*1e8,'매출');
      const {rows,rest}=chartRows(actual.parts,actual.remainder);
      assert.equal(rest.length,0);
      assert(Math.abs(rows.reduce((a,r)=>a+r.ratio,0)-100)<0.01);
      matched++;
      if(!d.rows.length){
        assert(!actual.remainder && actual.note);
        roundingOnly++;
        continue;
      }
      const fixed=actual.remainder?.breakdown;
      assert(fixed?.length,code);
      assert.deepEqual(rows.slice(groups.size),fixed);
      assert.deepEqual(fixed.flatMap(r=>r.contents??[r.name]).sort(),d.rows.map(r=>r.name).sort());
      for(const r of fixed){
        const originals=d.rows.filter(o=>(r.contents??[r.name]).includes(o.name));
        if(r.contents){
          assert.equal(r.name,'기타');
          assert(r.ratio<=3 && originals.length>=2 && originals.every(o=>o.amount>0 && o.amount<sales/100));
        }
        assert(Math.abs(r.ratio-100*originals.reduce((s,o)=>s+o.amount,0)/sales)<1e-9);
      }
      if(d.rows.some(r=>r.amount<0)){
        deductions++;
        assert(rows.at(-1).ratio<0);
      }
    }
  }
  assert.deepEqual([seen.size,Object.keys(disclosures).length,matched,roundingOnly,deductions],[200,135,135,4,21]);
});

test('공시·기간·법인·사업 금액이 바뀌면 예전 세부 내역을 보여 주지 않는다',()=>{
  const d=disclosures['035900'];
  const input={code:'035900',receipt:d.receipt,engineScope:d.scope,engineEnd:d.end,questions:[]};
  const groups=Object.entries(d.groups).map(([name,amount])=>({name,amount}));
  const fixed=(updates,b=groups,sales=d.sales)=>revenueCoverage({...input,...updates},b,sales,'매출').remainder?.breakdown;
  assert.deepEqual(fixed({}).map(r=>Math.round(r.ratio*d.sales/100)),[257893193000,181888605000,112806319000,35357676000]);
  for(const change of [{receipt:'정정'},{engineEnd:'2026-12-31'},{engineScope:'OFS'}]) assert.equal(fixed(change),undefined);
  assert.equal(fixed({},groups,d.sales+1),undefined);
  assert.equal(fixed({},groups.map((g,i)=>({...g,amount:g.amount+(i?1:-1)}))),undefined);
  assert.equal(fixed({},[groups[0],groups[0]]),undefined);
});

// node tools/q517/four-check.cjs after generating the engine with the private data.
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const four = require('./four.cjs');
const catalog = require('../../landing/lib/q512-catalog.json');
const disclosures = require('../../landing/lib/disclosure-mix.json');
const { productStory } = require('../../landing/lib/product-story.ts');
const codes = '038680 088910 090430 094820 094840 102950 181710 189690 267290 267790 273640 403850'.split(' ');
const read = path => fs.readFileSync('landing/public/engine/'+path, 'utf8');
const close = (a,b) => assert(Math.abs(a-b)<1, a+' != '+b);
const expected = {
  '038680-q515-install-price': 225139211418-198959891121,
  '102950-q515-air-volume': (1640-33)*1e6,
  '181710-q515-kcp-spend': 1168057189*1000,
  '189690-q515-reports-price': (341814+11994410)*1000,
  '189690-q515-cloud-buyers': (80273+2602797)*1000,
  '267290-q515-vehicle-volume': 27715090273,
  '273640-q515-low-volume': (2254386+3740)*1000,
};
let total = 0;
for (const code of codes) {
  const original = JSON.parse(read('studies/'+code+'-'+catalog[code].digest+'.json'));
  const d = four(structuredClone(original));
  const mix = four.mix(code, structuredClone(disclosures[code]));
  if (mix) {
    assert.deepEqual(mix.groups, Object.fromEntries(d.questions.map(q=>[q.group,q.base_won])));
    assert.equal(mix.sales, mix.rounding+mix.rows.reduce((a,r)=>a+r.amount,0)+Object.values(mix.groups).reduce((a,b)=>a+b));
  }
  assert.equal(new Set(d.questions.map(q=>q.group+'|'+q.driver_key)).size,d.questions.length);
  let result;
  const ctx = vm.createContext({ URL,console,structuredClone,self:{postMessage:r=>result=r},
    importScripts:()=>vm.runInContext(read('projection-core.js'),ctx) });
  vm.runInContext(read('company/'+code+'.js'),ctx);
  function project(data) {
    ctx.self.onmessage({data});
    assert(!result.error,result.error);
    const story = productStory(d,result);
    assert.deepEqual(Array.from(story.groups).flatMap(g=>g.rows.map(row=>row.id)).sort(),d.questions.map(q=>q.id).sort());
    const {salesWon,opWon,valuation} = result.report;
    return {salesWon,opWon,value:valuation.value};
  }
  const base = project({input:d});
  assert(base.value > 0);
  function check(answers) {
    const seen = new Set();
    let sales=base.salesWon, op=base.opWon;
    for (const q of d.questions) {
      if (seen.has(q.group)) continue;
      seen.add(q.group);
      const factor = d.questions.filter(x=>x.group===q.group)
        .reduce((a,x)=>a*(1+x.calibration.rates[answers[x.id]??2]),1);
      const delta = q.base_won*d.scale*(factor-1);
      const cost = d.cost.groups?.[q.group]??d.cost;
      sales += delta;
      op += delta * (cost.variableWon!=null ? 1-cost.variableWon/cost.variableBaseWon : d.engineOpWon/d.engineSalesWon);
    }
    const actual=project({answers});
    close(actual.salesWon,sales);
    close(actual.opWon,op);
    return actual.value;
  }
  for (const q of d.questions) {
    assert.equal(q.choices.length,7);
    const values = q.choices.map((_,i)=>check({[q.id]:i}));
    for (const k of [2,5,6]) assert.equal(values[k],base.value);
    assert(values[1]<base.value && base.value<values[3], q.id);
    assert.deepEqual(project({answers:{}}),base);
    if (q.id.includes('-q515-')) {
      assert.equal(expected[q.id],q.base_won);
      delete expected[q.id];
      const plus=project({answers:{[q.id]:3}});
      console.log(q.id, q.calibration.rates[3], Math.round(plus.salesWon-base.salesWon),
        Math.round(plus.opWon-base.opWon), base.value, plus.value);
    }
    total++;
  }
  check(Object.fromEntries(d.questions.map(q=>[q.id,q.axis==='quantity'?3:1])));
}
assert.deepEqual(expected,{});
assert.equal(total,48);
console.log('Q5.15', codes.length, 'companies', total, 'questions');

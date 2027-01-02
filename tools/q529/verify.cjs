'use strict';
// Node 24. Frozen inputs, static company workers and the same generated report as the app.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {productStory} = require('../../landing/lib/product-story.ts');
const apply = require('./apply.cjs');
const decisions = require('./decisions.json');
const [engine,review,output] = process.argv.slice(2);
const read = (...p) => fs.readFileSync(path.join(...p),'utf8');
const load = (...p) => JSON.parse(read(...p));
const close = (a,b,eps=1e-10) => assert(Math.abs(a-b) < eps, a+' != '+b);
assert.deepEqual(decisions,load(output,'decisions.json'));

// Rebuild the adopted bands independently via linear interpolation on zero-based ranks.
const data = require('../q521/panels.json')['AV31213AA-24-12'].changes.filter(([,x]) => x > 0);
function band(rows) {
  const phases = [2002,2003,2004].map(start =>
    rows.filter(([y]) => (y-start)%3 === 0).map(([,x]) => x).sort((a,b)=>a-b));
  const center = (values, first) => {
    const at = k => {
      const rank = k*(values.length-1)/10;
      const i = Math.floor(rank);
      return values[i]+(rank-i)*(values[i+1]-values[i]);
    };
    return (at(first)+at(first+1)+at(first+2))/3;
  };
  const [a,b] = [2,6].map(first => phases.map(p => center(p,first)).sort((x,y)=>x-y)[1]);
  const excess = Math.max(0,b-a-Math.max(.0604693285537647,2*a));
  return [a+Math.min(a,excess/8),b-excess/2];
}
const pair = band(data);
const singles = data.map(([year]) => band(data.filter(([y]) => y !== year)));
const blocks = Array.from({length:26},(_,i)=>band(data.filter(([y]) => y<2000+i || y>2002+i)));
const max = (list,i) => Math.max(...list.map(v=>Math.abs(v[i]-pair[i])));
for (const patch of Object.values(decisions)) {
  patch.raw.forEach((v,i) => close(v,pair[i]));
  close(patch.risk,max(singles,1));
  close(patch.near529,max(singles,0));
  close(patch.block521,max(blocks,1));
  close(patch.nearBlock529,max(blocks,0));
  assert.deepEqual(patch.years529,data.map(([y])=>y));
  assert.equal(patch.n,data.length);
  assert.equal(patch.ind,data.reduce((years,[y]) =>
    !years.length || y-years.at(-1)>=3 ? [...years,y] : years,[]).length);
}

const baseline = load(review,'check.json');
const shared = new vm.Script(read(engine,'projection-core.js'));
const changes = [];
const methods = new Set();
const states = {};
let questions = 0;
for (const [code,entry] of Object.entries(baseline)) {
  const old = load(engine,'studies',code+'-'+entry.digest+'.json');
  const input = apply(structuredClone(old));
  const changed = input.questions.filter(q=>Object.hasOwn(decisions,q.id));
  questions += input.questions.length;
  const original = structuredClone(input);
  for(const q of changed) {
    const i = input.questions.indexOf(q);
    original.questions[i].calibration.rates.splice(3,2,...old.questions[i].calibration.rates.slice(3,5));
    original.questions[i].calibration.review520.up = old.questions[i].calibration.review520.up;
    assert.throws(() => apply(structuredClone(input)),assert.AssertionError);
  }
  assert.deepEqual(original,old);
  let result;
  const cx = vm.createContext({console, URL, structuredClone, self:{postMessage:x=>{result=x}},
    importScripts(f) {assert.equal(f,'../projection-core.js');shared.runInContext(cx);}});
  vm.runInContext(read(engine,'company',code+'.js'),cx);
  function run(request) {
    result = undefined;
    cx.self.onmessage({data:request});
    assert(result && !result.error,result?.error);
    return result;
  }
  const answers = Object.fromEntries(input.questions.map(q=>[q.id,2]));
  const base = run({input,answers});
  assert.equal(base.methods.length,16);
  for(const m of base.methods) {
    const frozen = entry.methods.find(v=>v.id===m.id);
    assert.equal(frozen.usable,m.usable);
    assert.equal(frozen.reason,m.reason);
    const r = run({method:m.id,answers});
    assert.equal(!!r.blocked,!m.usable);
    assert.equal(r.report.valuation.value,m.usable ? m.value : null);
    methods.add(code+'#'+m.id);
    states[m.state] = (states[m.state] || 0)+1;
  }
  if(!changed.length) continue;
  const rows = vm.runInContext('FinoteDartArchive.dart.companies[0].at(-1)',cx);
  const audit = vm.runInContext('FinoteAuditStatements.companies["'+code+'"]',cx);
  const multiplier = entry.inputs.multiple;
  function check(r, salesDelta, profitDelta) {
    const b = base.report;
    close(r.salesWon,b.salesWon+salesDelta,.001);
    close(r.opWon,b.opWon+profitDelta,.001);
    const net = (audit.pretax+profitDelta)*(1-audit.tax/audit.pretax);
    close(r.netWon,net,.001);
    const parentRatio = input.parentWon/(rows.at(-1)[3]*1e8);
    const shares = input.commonEvidence.end;
    let value;
    if (code==='011320') {
      const bps = (audit.parentEquity+(input.parentWon+net*parentRatio)*(1-audit.dividendParent/audit.parentNI))/shares;
      close(r.bps,bps,.0001);
      value = bps*multiplier;
    } else {
      assert.equal(r.method,'per-normal');
      const earnings = rows.map(([,sales,,profit])=>Number((r.salesWon/1e8*profit/sales*parentRatio).toFixed(5)));
      value = earnings.sort((a,b)=>a-b)[2]*1e8/shares*multiplier;
    }
    close(value,r.valuation.value,.0001);
  }
  const margin = q => {
    const g = input.cost.groups?.[q.group];
    return g ? 1-g.variableWon/g.variableBaseWon : input.engineOpWon/input.engineSalesWon;
  };
  const summary = r => ({sales:r.salesWon,operating:r.opWon,net:r.netWon,method:r.method,value:r.valuation.value});
  for(const q of changed) {
    for(const index of [3,4,1,0,5,6,2]) {
      const a = {...answers,[q.id]:index};
      const prior = run({input:old,answers:a,explain:true}).report;
      const current = run({input,answers:a,explain:true});
      const r = current.report;
      const delta = q.base_won*q.calibration.rates[index];
      check(r,delta,delta*margin(q));
      if(index !== 3 && index !== 4) {
        assert.deepEqual(summary(prior),summary(r));
        continue;
      }
      assert(r.valuation.value > prior.valuation.value && prior.valuation.value > base.report.valuation.value);
      const line = productStory(input,current).groups.flatMap(g=>g.rows).find(v=>v.id===q.id);
      for(const phrase of ['15건','6건','Q5.29','8.7%p','11.8%p']) assert(line.source.includes(phrase),line.source);
      assert(line.why.includes('20·30·40%') && line.why.includes('2014년'));
      changes.push({code,id:q.id,index,label:q.choices[index],amount:q.base_won,margin:margin(q),
        baseline:summary(base.report),before:summary(prior),after:summary(r),basis:line.why,source:line.source});
    }
    const price = input.questions.find(v=>v.group===q.group && v.axis==='price');
    if(price) {
      const trial = run({answers:{...answers,[q.id]:3,[price.id]:3}}).report;
      const d = q.base_won*((1+pair[0])*(1+price.calibration.rates[3])-1);
      check(trial,d,d*margin(q));
    }
  }
  if(changed.length>1) {
    const both = run({answers:{...answers,...Object.fromEntries(changed.map(q=>[q.id,3]))}}).report;
    check(both,changed.reduce((s,q)=>s+q.base_won*pair[0],0),changed.reduce((s,q)=>s+q.base_won*pair[0]*margin(q),0));
  }
}
assert.equal(questions,836);
assert.equal(methods.size,3200);
assert.equal(changes.length,6);
assert.deepEqual(states,load(review,'../auto/stats.json').states);
fs.writeFileSync(path.join(output,'effects.json'),JSON.stringify(changes,null,1)+'\n');
console.log({questions,methods:methods.size,states,changes:changes.length});

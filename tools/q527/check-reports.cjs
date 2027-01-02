'use strict';
// Local workers only. Read the frozen studies and compare with the Q5.24 synthetic runs.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {productStory} = require('../../landing/lib/product-story.ts');
const {peerSummary} = require('../../landing/lib/report-types.ts');
const [engine, baseline] = process.argv.slice(2);
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const load = (...p) => JSON.parse(read(...p));
const shared = new vm.Script(read(engine,'projection-core.js'));
const runs = load(baseline,'auto','scenarios.json');
const expected = new Map(runs.map(r => [r.id+'#'+r.index,r]));
assert.equal(expected.size,5852);
const results = {};
for (const row of load(baseline,'auto','companies.json')) {
  const code = row.code;
  const digest = load(baseline,'reasons',code+'.json').digest;
  const input = load(engine,'studies',code+'-'+digest+'.json');
  assert.equal(input.inputDigest,digest);
  let response;
  const cx = vm.createContext({console, URL, structuredClone, self:{postMessage:x=>{response=x}},
    importScripts(f){assert.equal(f,'../projection-core.js'); shared.runInContext(cx)}});
  vm.runInContext(read(engine,'company',code+'.js'),cx);
  function run(data){
    response=null;
    cx.self.onmessage({data});
    assert.ok(response && !response.error,response?.error);
    return response;
  }
  const base = run({input});
  const report = base.report;
  assert.equal(report.valuation.value,row.base.value);
  assert.equal(report.method,row.base.method);
  const out = results[code] = {digest, inputs:report.valuation.inputs, assumptions:report.assumptions,
    methods:[], comparisons:[], answers:{}, roundTrip:0};
  const same=Object.fromEntries(input.questions.map(q=>[q.id,2]));
  for(const m of row.methods){
    const actual=base.methods.find(a=>a.id===m.id);
    for(const k of ['ready','state','usable','value','unit'])assert.equal(actual[k],m[k]);
    assert.ok(actual.reason);
    const current=run({answers:same,method:m.id});
    assert.equal(current.report.method,m.id);
    assert.equal(current.report.valuation.value,m.usable?m.value:null);
    assert.equal(!!current.blocked,!m.usable);
    out.methods.push({id:m.id,usable:m.usable,reason:actual.reason,blocked:current.blocked});
  }
  for(const q of input.questions){
    const checks=out.answers[q.id]={};
    for(const index of [3,0,6,5,1,4,2]){
      const trial=run({answers:{...same,[q.id]:index},explain:true});
      const r=trial.report;
      const target=expected.get(q.id+'#'+index);
      assert.equal(target.code,code);
      for(const k of ['salesWon','opWon','netWon','eps','bps','method'])assert.equal(r[k],target[k]);
      assert.equal(r.valuation.value,target.value);
      assert.equal(r.answers[q.id].status,target.status);
      const story=productStory(input,trial);
      const group=story.groups.find(x=>x.group===q.group);
      const line=group.rows.find(x=>x.id===q.id);
      assert.ok(line.answer.startsWith(q.choices[index]) && line.why && line.source && group.bridge);
      assert.equal(line.scope,q.scope);
      if(index===3 || index===1)checks[index]={why:line.why,source:line.source};
    }
    out.roundTrip++;
  }
  if(report.comparison){
    for(const choice of [...input.peerProfile.peers,'cancel','unknown','similar','skip']){
      const r=run({choice,answers:same}).report;
      for(const k of ['salesWon','opWon','netWon','eps','bps'])assert.equal(report[k],r[k]);
      const b=r.comparison, summary=peerSummary(input,b);
      assert.ok(summary.source && summary.impact && summary.rows.length===input.peerProfile.peers.length+1);
      out.comparisons.push({choice,multiple:b.value,value:r.valuation.value});
    }
  }
}
process.stdout.write(JSON.stringify(results));

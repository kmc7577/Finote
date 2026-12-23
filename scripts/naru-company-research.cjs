'use strict';
// Run against the static build with verified peer profiles. No live data or user storage.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const {reportStory} = require('../landing/lib/report-story.ts');
const engine = path.resolve(__dirname,'../landing/public/engine');
const audit = require(path.resolve(process.argv[2], 'checks/audit.json'));
const catalog = require('../landing/q31/catalog.json');
const {issuers} = require('../landing/lib/company-index.json');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(engine, ...p),'utf8'));
let result;
function importScripts(...files) {
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(engine,file),'utf8'),ctx);
}
const ctx = vm.createContext({URL,structuredClone,console,self:{postMessage:x=>result=x},importScripts});
importScripts('projection-worker.js');
const stats = {companies:0, annual:0, sector:0, composition:0, productComposition:0, groups:0, practice:0, reports:0};
const seen = new Set();
for (const [,code,name] of issuers) {
  if (seen.has(code)) continue;
  seen.add(code);
  const data = read('insights',code+'.json');
  assert.equal(data.code,code);
  assert.equal(data.name,name);
  assert.ok(['CFS','OFS'].includes(data.scope));
  assert.ok(data.rows.length >= 2);
  data.rows.forEach((row,i)=>{
    assert.ok(row.length===4 && row.every(Number.isFinite),code);
    if (i) assert.equal(row[0],data.rows[i-1][0]+1,code);
  });
  stats.annual++;
  if (data.sector) {
    assert.ok(Number.isFinite(data.sector.opm));
    stats.sector++;
  }
  const mix = data.breakdown;
  if (mix) {
    assert.ok(mix.total>0 && mix.period && mix.scope && /^https:\/\//.test(mix.url),code);
    assert.ok(mix.rows.every(r=>r.amount>=0 && r.ratio>=0 && r.ratio<=100),code);
    assert.ok(Math.abs(mix.rows.reduce((n,r)=>n+r.ratio,0)-100)<0.01,code);
    stats.composition++;
    if (catalog[code]) stats.productComposition++;
  }
}
assert.equal(stats.annual,2446);
for (const [code,{digest}] of Object.entries(catalog)) {
  assert.ok(seen.has(code),code);
  const input = read('products',code+'-'+digest+'.json');
  const qs = input.questions.filter(q=>q.active);
  const answers = Object.fromEntries(qs.map((q,i)=>[q.id,[3,5,6,2][i]??2]));
  for (const choice of [input.peerProfile.peers[0]??'default','cancel','skip']) {
    result = undefined;
    ctx.self.onmessage({data:{input,answers,choice}});
    assert.ok(result && !result.error,code);
    const s = reportStory(input,result);
    assert.doesNotMatch(JSON.stringify(s),/undefined|NaN/);
    assert.ok(s.unresolved.includes('모름 1개') && s.unresolved.includes('건너뛰기 1개'),code);
    assert.equal(s.steps.length,result.blocked ? 0 : result.report.comparison ? 3 : 2,code);
    if (['cancel','skip'].includes(choice) && result.report.comparison)
      assert.equal(s.steps[2].amount,s.steps[1].amount);
    stats.reports++;
  }
  // Compare the practice bar with independently saved single-answer sales, in won.
  for (const group of new Set(qs.map(q=>q.group))) {
    const first = qs.find(q=>q.group===group);
    const amount = result.report.businesses.find(b=>b.name===group)?.amount;
    assert.ok(amount>0,code+' '+group);
    for (const direction of [-1,1]) {
      const delta = audit[code].answers[first.id][2+direction].metrics[0]-audit[code].base.metrics[0];
      assert.ok(Math.abs(delta-direction*0.05*amount)<1,code+' '+group+' '+delta+' '+amount);
      stats.practice++;
    }
    stats.groups++;
  }
  stats.companies++;
}
assert.equal(stats.companies,200);
console.log(stats);

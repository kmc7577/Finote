'use strict';
// Run after generating landing/public/engine. Pass the extracted naru-q291 directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../landing/q31/catalog.json');
const engine = path.resolve(__dirname, '../landing/public/engine');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const reference = process.argv[2];
if (!reference) throw Error('Usage: node scripts/naru-q327-compare.cjs <naru-q291>');
const audit = read(path.join(reference, 'checks/audit.json'));
const codes = read(path.join(reference, 'beta-ready.json')).sort();
assert.equal(codes.length, 200);
assert.deepEqual(Object.keys(catalog).sort(), codes);
const products = path.join(engine, 'products');
assert.deepEqual(fs.readdirSync(products).sort(), codes.map(code => code+'-'+catalog[code].digest+'.json'));

let response;
const self = {postMessage: message => { response = JSON.parse(JSON.stringify(message, (_, value) => {
  if (typeof value === "number") assert.ok(Number.isFinite(value));
  return value;
})); }};
const context = vm.createContext({self, console, URL, structuredClone, importScripts});
function importScripts(...files) {
  for (const file of files)
    vm.runInContext(fs.readFileSync(path.join(engine, file), 'utf8'), context, {filename:file});
}
importScripts('projection-worker.js');
function project(data) {
  response = undefined;
  self.onmessage({data});
  assert.ok(response && !response.error, response?.error);
  return response;
}

const stats={companies:codes.length, methods:0, responses:0, questions:0, joint:0, pairs:0,
  selections:0, priced:0, compared:0, nonMultiple:0, blocked:[], states:{}, short:[], workerMatches:0};
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6, a+' != '+b);
const metrics=r=>[r.salesWon,r.opWon,r.netWon,r.commonWon,r.eps,r.bps];
// Each profile is tested in the same script arrangement as the real company-specific worker.
const shared=new vm.Script(fs.readFileSync(path.join(engine,'projection-core.js'),'utf8'));
function standalone(input){
  let answer;
  const cx=vm.createContext({URL,console,structuredClone,self:{postMessage:r=>{answer=JSON.parse(JSON.stringify(r))}},
    importScripts(f){assert.equal(f,'../projection-core.js');shared.runInContext(cx)}});
  vm.runInContext(fs.readFileSync(path.join(engine,'company',input.code+'.js'),'utf8'),cx);
  return data=>{cx.self.onmessage({data});assert.ok(!answer.error,answer.error);return answer};
}
for(const code of codes){
  const input=read(path.join(products,code+'-'+catalog[code].digest+'.json'));
  const ref=audit[code],p=input.peerProfile;
  assert.ok(p, 'Build with NARU_PEERS_FILE');
  const source=read(path.join(__dirname,'../landing/q31',code+'.json'));
  assert.deepEqual({...input,peerProfile:undefined,recommendationReason:source.recommendationReason},
    {...source,peerProfile:undefined});
  const def=project({input}),single=standalone(input);
  assert.deepEqual(single({input}),def);
  stats.workerMatches++;
  assert.deepEqual(def.methods.map(m=>m.id).sort(),ref.matrix.map(m=>m.id).sort());
  for(const m of def.methods){
    stats.states[m.state]=(stats.states[m.state]||0)+1;stats.methods++;
    if(!m.usable)continue;
    const v=project({method:m.id});
    assert.equal(v.report.method,m.id);close(v.report.valuation.value,m.value);
    assert.deepEqual(metrics(v.report),metrics(def.report));
    assert.ok(!v.blocked);
    if(['per','pbr','per-normal'].includes(m.id))assert.ok(v.report.comparison||v.report.noDifference,code);
  }
  if(def.blocked) {
    stats.blocked.push([code,def.blocked]);
    assert.equal(def.report.valuation.value,null);
  }else {
    stats.priced++;
    const comp=def.report.comparison;
    if(comp){
      stats.compared++;
      if(comp.count<6)stats.short.push(code);
      const {own,values}=p.methods[input.recommended], n=values.length;
      const avg=values.reduce((s,v)=>s+v,0)/n;
      const basis=def.report.valuation.steps.find(s=>s[0]==='주당 기준')[1];
      const neutral=basis*(2*own+3*avg)/5;
      close(neutral,def.report.valuation.value);
      for(const [i,choice] of p.peers.entries()){
        const x=project({choice,explain:true});
        assert.deepEqual(single({choice,explain:true}),x);
        const b=x.report.comparison;
        // Independent transfer between the chosen peer and each remaining peer.
        const delta=basis*values.reduce((s,v)=>s+(values[i]-v),0)*3/(5*n*(n+1));
        close(b.change,delta);close(x.report.valuation.value,neutral+delta);
        close(.4+b.peers.reduce((s,t)=>s+t.weight,0),1);
        assert.deepEqual(metrics(x.report),metrics(def.report));
        close(x.path.at(-1).value,neutral);close(x.path.at(-1).value+b.change,x.report.valuation.value);
        stats.selections++;
      }
      for(const choice of ['cancel','skip','similar','unknown']){
        const v=project({choice}).report;
        close(v.valuation.value,neutral);assert.equal(v.comparison.choice,choice);
      }
    } else {
      stats.nonMultiple++;
      close(def.report.valuation.value,ref.base.value);
    }
  }
  assert.deepEqual(metrics(def.report),ref.base.metrics);
  for (const q of input.questions){
    stats.questions++;
    for(const [i,old] of ref.answers[q.id].entries()){
      const x=project({answers:{[q.id]:i}});
      assert.deepEqual(metrics(x.report),old.metrics);
      assert.equal(x.report.answers[q.id].index,i);
      if (!x.blocked && !def.blocked) {
        close(x.effects.find(e=>e.id===q.id).value,x.report.valuation.value-def.report.valuation.value);
        if(x.report.comparison)close(x.report.valuation.value,
          x.report.valuation.steps.find(s=>s[0]==='주당 기준')[1]*def.report.comparison.base);
      }
      stats.responses++;
    }
  }
  for(const [i,j] of [1,3].entries()){
    const answers=Object.fromEntries(input.questions.map(q=>[q.id,j]));
    assert.deepEqual(metrics(project({answers}).report),ref.joint[i].metrics);stats.joint++;
  }
  for(const {ids:[a,b],delta} of ref.pairs){
    const v=project({answers:{[a]:3,[b]:3}});
    assert.equal(v.report.businesses.find(g=>g.name===input.questions.find(q=>q.id===a).group).delta,delta);
    stats.pairs++;
  }
  assert.deepEqual(project({}),def);
}
assert.equal(stats.methods,3200);assert.equal(stats.responses,6790);
assert.equal(stats.questions,970);assert.equal(stats.workerMatches,200);
console.log(JSON.stringify(stats,null,2));

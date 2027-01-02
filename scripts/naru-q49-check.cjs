'use strict';
// Run after generating landing/public/engine. Node 24. Outputs contain derived comparison data, keep private.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../landing/lib/q4-catalog.json');
const variants = require('../landing/lib/study-catalog.json');
const mode = process.argv[3] ?? 'classic';
assert.ok(['classic','focus','study','auto'].includes(mode));
const engine = path.resolve(__dirname, '../landing/public/engine');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const out = process.argv[2];
if (!out) throw Error('Usage: node scripts/naru-q49-check.cjs <private-directory>');
fs.mkdirSync(out,{recursive:true});
const save=(name,value)=>fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(value));
const codes = Array.from({length:20},(_,i)=>read(path.join(__dirname,'../landing/q4/'+String(i+1).padStart(2,'0')+'.json'))).flat().map(d=>d.code);
assert.equal(new Set(codes).size,200);
const products = path.join(engine, 'products');
const unavailable=new Set(require('../landing/lib/unavailable.json'));
const classicKeys=codes.map(code=>code+'-'+catalog[code].digest);
assert.deepEqual(fs.readdirSync(products).sort(),classicKeys.filter(k=>!unavailable.has(k)).map(k=>k+'.json').sort());
for(const folder of ['products','studies']) for(const file of fs.readdirSync(path.join(engine,folder))) {
  assert.ok(!unavailable.has(file.slice(0,-5)),file);
  assert.doesNotMatch(fs.readFileSync(path.join(engine,folder,file),'utf8'),/FRED\b|stlouisfed\.org|KORCP\w+IXNBM/i,file);
}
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
  selections:0, priced:0, compared:0, nonMultiple:0, blocked:[], states:{}, short:[], peerMonthsUnder6:[], performanceUnder4:[], performanceCounts:{}, workerMatches:0};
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
const {snapshot,decodeLibrary,encodeLibrary,compatible}=require('../landing/lib/analysis-library.ts');
const {productStory}=require('../landing/lib/product-story.ts');
const {researchPdf}=require('../landing/lib/research-pdf.ts');
const body=read(path.join(engine,'report-fonts.json')).body;
const fonts={body:{font:Buffer.from(body.font,'base64'),metrics:Buffer.from(body.metrics,'base64'),length:body.length}};
const keys=['salesWon','opWon','pretaxWon','netWon','parentWon','commonWon','eps','bps','method'];
const extract=({report:r,blocked})=>({...Object.fromEntries(keys.map(k=>[k,r[k]])),blocked,value:r.valuation.value});
const scenarios=[],joint=[],all=[],bulk=[],ids=new Set();
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<Math.max(1,Math.abs(b)*1e-12),a+' ≠ '+b);
stats.companies=0;
for(const code of codes){
  const select=mode==='auto'?require('../landing/lib/active-catalog.json')[code]:mode==='classic'?catalog[code]:variants[code]?.[mode];
  if(mode==='auto') assert.ok(select && !unavailable.has(code+'-'+select.digest),code);
  else if(!select || unavailable.has(code+'-'+select.digest)) continue;
  const input=read(path.join(engine,mode==='classic'?'products':'studies',code+'-'+select.digest+'.json'));
  assert.equal(input.questions.length,select.questions);
  stats.companies++;
  assert.ok(input.peerProfile,'Build with NARU_PEERS_FILE');
  const old=read(path.join(__dirname,'../landing/q31',code+'.json'));
  const qs=input.questions;
  const nActive=qs.filter(q=>q.active).length;
  stats.performanceCounts[nActive]=(stats.performanceCounts[nActive]??0)+1;
  if(nActive<4)stats.performanceUnder4.push(code);
  assert.deepEqual(qs.flatMap(q=>q.oldIds??[q.id]).concat(input.retiredIds??[]).sort(),old.questions.map(q=>q.id).sort());
  const def=project({input}),base=extract(def);
  assert.deepEqual(standalone(input)({input}),def);
  stats.workerMatches++;
  assert.equal(def.methods.length,16);
  assert.equal(new Set(def.methods.map(m=>m.id)).size,16);
  assert.equal(def.report.scope,input.engineScope);
  assert.equal(def.report.period,input.period);
  assert.equal(input.inputDigest,select.digest);
  near(base.salesWon,input.engineSalesWon);
  const same=Object.fromEntries(qs.map(q=>[q.id,2]));
  const first={...same,[qs[0].id]:3};
  assert.deepEqual(extract(project({answers:same})),base);
  const trial=project({answers:first});
  for(const m of def.methods){
    for(const row of [m,trial.methods.find(entry=>entry.id===m.id)]){
      if(row.ready && row.id==='peg' && row.unit==='비율'){
        assert.equal(row.state,'적용 불가',code);
        assert.equal(row.usable,false);
        assert.equal(row.referenceOnly,true);
      }
      if(row.usable) assert.equal(row.unit,'원',code);
    }
    stats.states[m.state]=(stats.states[m.state]||0)+1;stats.methods++;
    const v=project({method:m.id});
    assert.equal(v.report.method,m.id);
    assert.deepEqual(metrics(v.report),metrics(def.report));
    if(m.usable)close(v.report.valuation.value,m.value);
    else { assert.ok(v.blocked);assert.equal(v.report.valuation.value,null); }
    const switched=project({answers:first,method:m.id});
    assert.deepEqual(metrics(switched.report),metrics(trial.report));
    assert.equal(switched.report.valuation.method,m.id);
  }
  assert.deepEqual(extract(project({answers:first})),extract(trial));
  const delta=[];
  for(const q of qs){
    assert.ok(!ids.has(q.id)&&q.calibration.source&&q.scope&&q.source&&q.choices.length===7,q.id);
    ids.add(q.id);stats.questions++;
    const rows=[];
    for(let index=0;index<7;index++){
      const res=project({answers:{[q.id]:index}}),r=res.report;
      const {pct,status}=r.answers[q.id];
      const rate=q.calibration.rates[index];
      close(pct,rate*100);
      assert.equal(status,['선택','선택','유지','선택','선택','모름','건너뛰기'][index]);
      const result=extract(res);
      if(!rate)assert.deepEqual(result,base);
      const g=r.businesses.find(g=>g.name===q.group);
      near(g.delta,rate*q.base_won*input.scale);
      near(r.salesWon-base.salesWon,g.delta);
      near(r.opWon-base.opWon,g.opDelta);
      if(index===3)delta.push({id:q.id,group:g.name,sales:g.delta,op:g.opDelta,value:res.effects.find(e=>e.id===q.id).value});
      rows.push({code,id:q.id,index,pct,status,amount:g.amount,delta:g.delta,...result});
      stats.responses++;
    }
    scenarios.push(...rows);
  }
  const multi=[];
  for(const index of [0,1,3,4]){
    const answers=Object.fromEntries(qs.map(q=>[q.id,index]));
    const res=project({answers}),r=res.report;
    let total=0,op=0;
    assert.equal(r.businesses.length,new Set(qs.map(q=>q.group)).size);
    for(const g of r.businesses){
      const factors=qs.filter(q=>q.group===g.name);
      const product=factors.reduce((a,q)=>a*(1+q.calibration.rates[index]),1);
      if(factors[0].segments) {
        const expected=factors[0].segments.reduce((sum,seg,j)=>sum+seg.base*(
          factors.reduce((p,q)=>p*(1+q.segments[j].rates[index]),1)-1),0);
        near(g.delta,expected);
      } else near(g.delta,g.amount*(product-1));
      near(g.delta,g.quantityDelta+g.unitDelta+g.interaction);
      near(g.opDelta,g.delta-g.costDelta);
      total+=g.delta;op+=g.opDelta;
      if(index===3&&factors.length>1)multi.push(g);
    }
    near(total,r.salesWon-base.salesWon);near(op,r.opWon-base.opWon);
    for(const e of res.effects){
      const without=project({answers:{...answers,[e.id]:2}}).report;
      near(e.sales,r.salesWon-without.salesWon);near(e.op,r.opWon-without.opWon);
      if(e.value!=null)close(e.value,r.valuation.value-without.valuation.value);
    }
    joint.push({code,index,...extract(res),businesses:r.businesses,effects:res.effects});
    stats.joint++;
  }
  assert.deepEqual(extract(project({answers:same})),base);
  const choice=trial.report.comparison?input.peerProfile.peers[0]:'default';
  const result=project({answers:first,choice,explain:true});
  assert.deepEqual(metrics(result.report),metrics(trial.report));
  const comparison=result.report.comparison;
  if(comparison){
    stats.compared++;
    stats.selections+=comparison.peers.length;
    if(comparison.count<6){
      stats.short.push(code); // Backwards-compatible alias for monthly peer coverage only.
      stats.peerMonthsUnder6.push(code);
    }
    for(const peer of comparison.peers) {
      const alternative=project({answers:first,choice:peer.id});
      assert.deepEqual(metrics(alternative.report),metrics(trial.report));
      assert.equal(alternative.report.comparison.choice,peer.id);
    }
    close(comparison.own*.4+comparison.peers.reduce((v,p)=>v+p.multiple*p.weight,0),comparison.value);
    close(comparison.previous,trial.report.valuation.value);
  }
  const sensitivity=project({answers:first,choice,sensitivity:true}).sensitivity;
  const entry={id:'a'.repeat(32),savedAt:1,code,name:input.name,note:'',analysis:snapshot(input,input.inputDigest,first,result)};
  const [stored]=decodeLibrary(encodeLibrary([entry]));
  assert.ok(compatible(stored,input,input.inputDigest));
  assert.equal(stored.analysis.value,extract(result).value);
  assert.ok(!compatible(stored,input,'0000000000000000'));
  const story=productStory(input,result);
  assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(story)));
  const pdf=researchPdf({input,output:result,answers:first,sensitivity,date:'2026.12.24',fonts});
  if(mode==='auto')assert.deepEqual(pdf.missing,[],code+' PDF에 없는 글자');
  if(process.env.NARU_PDF_CHECK) {
    const info={code, questions:qs.map(q=>q.question),base:base.value,final:extract(result).value,blocked:result.blocked};
    require('node:child_process').execFileSync('python3',[process.env.NARU_PDF_CHECK,out,JSON.stringify(info)],{input:pdf.bytes});
  }
  if(process.env.Q4_PDF_DIR)fs.writeFileSync(path.join(process.env.Q4_PDF_DIR,code+'.pdf'),pdf.bytes);
  if(process.env.Q4_INSPECT)require("node:child_process").execFileSync("python3",[process.env.Q4_INSPECT,code],{input:pdf.bytes});
  bulk.push({name:input.name,code,pages:pdf.pages,missing:pdf.missing,blocked:result.blocked,method:base.method,base:base.value,final:extract(result).value,comparison});
  if(base.blocked)stats.blocked.push(code);else {stats.priced++;if(!comparison)stats.nonMultiple++;}
  all.push({code,base,delta,multi,methods:def.methods,example:extract(result)});
  if(all.length%10===0){console.log('checked',all.length,code);save('checkpoint',{code,checked:all.length,stats});}
}
stats.pairs=all.reduce((s,c)=>s+c.multi.length,0);
save('scenarios',scenarios);save('joint',joint);save('companies',all);save('bulk',bulk);save('stats',stats);
console.log(stats);

'use strict';
// Run on a trusted local static engine bundle. No network or browser storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../landing/lib/active-catalog.json');
const {evidence,scaleNote,productStory} = require('../landing/lib/product-story.ts');
const {peerSummary} = require('../landing/lib/report-types.ts');
const {reportStory} = require('../landing/lib/report-story.ts');
const root = path.resolve(process.argv[2] || 'landing/out/engine');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const core = new vm.Script(read('projection-core.js'));
const summary = {companies:0,questions:0,responses:0,peerCompanies:0,choices:0,adjacent:0,
  moreThanAnyStep:0,oldCounterexamples:0,noDirectionQuestions:0,noDirectionCompanies:0,notices:0};
const choices = [], notices = [], failures = [];
const seen = new Set();
const near = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<1e-5;
const clean = s => !/한 칸|undefined|NaN|Infinity/.test(s);
function audit(code,{digest,questions}){
  const input=JSON.parse(read('studies/'+code+'-'+digest+'.json'));
  assert.equal(input.code,code);
  assert.equal(input.inputDigest,digest);
  const active=input.questions.filter(q=>q.active);
  assert.equal(active.length,questions);
  const answers=Object.fromEntries(active.map((q,i)=>[q.id,i%2?1:3]));
  for(const q of active) {
    assert(!seen.has(q.id),q.id); seen.add(q.id);
    for(let i=0;i<7;i++){
      const rate=q.calibration.rates[i];
      assert(Number.isFinite(rate),q.id);
      const note=scaleNote(q,i);
      if(i===2 || i>=5) {assert.equal(rate,0);assert.equal(note,'');}
      // Cross-check the first total in the long source against the inline note.
      // Do not confuse later, non-overlapping subsample counts with that total.
      const source=evidence(q,i);
      const counts=source.match(/([0-9]+)건 \(증가 ([0-9]+)건, 감소 ([0-9]+)건/);
      const missing=!!(rate && counts && +counts[1]>0 && +counts[rate>0?2:3]===0);
      assert.equal(note.includes('사례가 없었어요'),missing,q.id+' '+i);
      if(missing){
        const direction=rate>0?'증가':'감소';
        assert(note.includes(counts[1]+'개 구간에는 '+direction),q.id);
        notices.push({code,id:q.id,index:i,direction,n:+counts[1],rate,note});
      }
      summary.responses++;
    }
  }
  let reply;
  const context=vm.createContext({URL,structuredClone,console,self:{postMessage:r=>{reply=r;}},
    importScripts:file=>{assert.equal(file,'../projection-core.js');core.runInContext(context);}});
  vm.runInContext(read('company/'+code+'.js'),context);
  function run(data){
    reply=undefined;
    context.self.onmessage({data});
    assert(reply && !reply.error,reply?.error || code);
    return reply;
  }
  const base=run({input,answers,choice:'default'});
  const previous=base.report.valuation.value;
  const peers=input.peerProfile;
  if(!peers?.methods[input.recommended])return;
  summary.peerCompanies++;
  for(const choice of peers.peers) {
    const output=run({answers,choice,explain:true});
    const r=output.report, comparison=r.comparison;
    assert(comparison,'missing comparison '+choice);
    assert.equal(r.salesWon,base.report.salesWon);
    assert.equal(r.opWon,base.report.opWon);
    assert(near(comparison.previous,previous));
    const now=r.valuation.value, impact=now-previous;
    assert(near(impact,comparison.change));
    const peer=peerSummary(input,comparison);
    const story=reportStory(input,output);
    assert(clean(peer.explanation) && clean(story.explanation));
    if(Math.abs(impact)>=1) {
      const amount=Math.abs(impact).toLocaleString('ko-KR',{maximumFractionDigits:0})+'원';
      const move=impact>0?'올랐어요':'내렸어요';
      for(const text of [peer.explanation,story.explanation])assert(text.includes(amount+' '+move),choice+' '+text);
    }
    const product=productStory(input,output);
    for(const g of product.groups) for(const row of g.rows) {
      const n=notices.find(x=>x.id===row.id&&x.index===answers[row.id]);
      if(n)assert(row.why.includes(n.note),row.id);
    }
    const changes=[],old=[];
    for(const {id,values} of run({answers,choice,sensitivity:true}).sensitivity){
      const k=answers[id];
      assert(near(values[k],now));
      assert(values.slice(0,5).every(Number.isFinite),id);
      for(const index of [k-1,k+1]) {
        assert(Number.isFinite(values[index]),id);
        changes.push({id,index,amount:Math.abs(values[index]-now)});
      }
      for(const index of [1,3])old.push(Math.abs(values[index]-values[2]));
    }
    assert.equal(changes.length,2*active.length);
    const biggest=changes.reduce((best,v)=>v.amount>best.amount?v:best);
    const larger=Math.abs(impact)>biggest.amount;
    assert.equal(comparison.larger,larger,code+' '+choice);
    const priorClaim=Math.abs(impact)>Math.max(...old);
    const counterexample=priorClaim && biggest.amount>Math.abs(impact)+.001;
    if(counterexample) {
      const alt=run({answers:{...answers,[biggest.id]:biggest.index},choice});
      assert(near(Math.abs(alt.report.valuation.value-now),biggest.amount));
      assert(near(run({answers,choice}).report.valuation.value,now));
      summary.oldCounterexamples++;
    }
    summary.adjacent+=changes.length;
    if(larger)summary.moreThanAnyStep++;
    choices.push({code,choice,previous,now,impact,biggest,larger,priorClaim,counterexample});
  }
}
for(const [code,entry] of Object.entries(catalog)) {
  try{audit(code,entry);summary.companies++;}
  catch(e){failures.push({code,error:String(e.stack).split('\n').slice(0,3)});}
}
summary.questions=seen.size;
summary.notices=notices.length;
summary.noDirectionQuestions=new Set(notices.map(n=>n.id)).size;
summary.noDirectionCompanies=new Set(notices.map(n=>n.code)).size;
summary.choices=choices.length;
console.log(JSON.stringify({summary,failures,choices,notices},null,2));
if(failures.length)process.exitCode=1;

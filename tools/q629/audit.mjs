// Node 24. Only execute a trusted local Q6.26 engine. No server, browser data or user answers.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve,join} from "node:path";
import {Script,createContext,runInContext} from "node:vm";
import {applyQ629Questions} from "../../landing/scripts/q629.mjs";
import {revenueCoverage} from "../../landing/lib/revenue-coverage.ts";
import catalog from "../../landing/lib/q626-catalog.json" with {type:"json"};
import guidance from "../../landing/lib/q614-guidance.json" with {type:"json"};
import edits from "../../landing/lib/q629-questions.json" with {type:"json"};
import reasons from "./reasons.json" with {type:"json"};

const [engine,destination]=process.argv.slice(2);
assert.ok(engine && destination,"node tools/q629/audit.mjs Q626_ENGINE OUTPUT");
const read=name=>readFileSync(resolve(engine,name),"utf8");
const main=new Script(read("projection-core.js"));
const statuses=["선택","선택","유지","선택","선택","모름","건너뛰기"];
const stats={companies:0,groups:0,questions:0,countByCompany:{},changedCompanies:0,questionOnly:0,leadOnly:0,both:0,
  charsBefore:0,charsAfter:0,earlierGuidance:0,choices:0,reverted:0,combined:0,unchangedValuations:0,
  baselineMethods:0,baselineStates:{},signReversals:0,blocked:0,unchangedInputs:0,groupAxes:{},businessBasis:{},
  changedValues:0,unchangedRounded:0,unchangedRoundedInEdits:0};
const files={questions:[],companies:[],changes:[]};
const add=(obj,k)=>obj[k]=(obj[k]??0)+1;
const near=(actual,expected,key)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<0.5+Math.abs(expected)*1e-12,
  key+" "+actual+" / "+expected);

// A stale or repeated ID must fail before a new catalogue can be generated.
const sample=Object.keys(edits)[0];
const probe=Object.keys(edits[sample]).map(id=>({id,active:true,question:"기존 질문",lead:"기존 도움말"}));
assert.throws(()=>applyQ629Questions({code:sample,questions:probe.slice(1)}),/활성 문항을 찾을 수 없어요/);
assert.throws(()=>applyQ629Questions({code:sample,questions:[...probe,probe[0]]}),/중복된 활성 문항/);
assert.throws(()=>applyQ629Questions({code:sample,questions:probe.map(q=>({...q,active:false}))}),/활성 문항을 찾을 수 없어요/);
assert.throws(()=>applyQ629Questions({code:sample,questions:probe.map(q=>({...q,...edits[sample][q.id]}))}),/문구 확인 필요/);

// Do not use the working branch's default product routing to find a historical input.
function worker(input) {
  let response,first=true;
  const ctx=createContext({console,structuredClone,URL,self:{postMessage(v){response=v}},importScripts(url){
    assert.equal(url,"../projection-core.js");
    main.runInContext(ctx);
  }});
  runInContext(read("company/"+input.code+".js"),ctx);
  return answers=>{
    response=undefined;
    ctx.self.onmessage({data:{input:first?input:undefined,answers,choice:"default"}});
    first=false;
    assert.ok(response&&!response.error,input.code+" "+response?.error);
    return response;
  };
}

function outline(result) {
  const {report:r,blocked}=result;
  return {method:r.method,sales:r.salesWon,op:r.opWon,value:blocked?null:r.valuation.value,
    reason:blocked?r.valuation.reason:undefined};
}

// Recompute the operating impact from the contract / product amounts, including Orion segments.
function check(input,result,answers,groups) {
  const r=result.report;
  let sales=input.engineSalesWon,profit=input.planning?input.planning.operatingWon+input.planning.expenseWon:input.engineOpWon;
  assert.equal(r.businesses.length,groups.size);
  for(const [name,qs] of groups) {
    const parts=qs[0].segments??[{base:qs[0].base_won}];
    let amount=0,delta=0;
    for(const [j,part] of parts.entries()) {
      let multiplier=1;
      for(const q of qs) {
        assert.equal((q.segments?.[j].base??q.base_won),part.base,q.id);
        multiplier*=1+(q.segments?.[j].rates??q.calibration.rates)[answers[q.id]];
      }
      amount+=input.scale*part.base;
      delta+=input.scale*part.base*(multiplier-1);
    }
    const rule=input.cost.groups?.[name]??input.cost;
    const share=Number.isFinite(rule.variableWon)?rule.variableWon/rule.variableBaseWon:1-input.engineOpWon/input.engineSalesWon;
    const g=r.businesses.find(b=>b.name===name);
    near(g.amount,amount,name);
    near(g.delta,delta,name);
    near(g.opDelta,delta*(1-share),name);
    sales+=delta;
    profit+=delta*(1-share);
  }
  near(r.salesWon,sales,input.code);
  near(r.opWon,profit,input.code);
  assert.equal(result.methods.length,16);
  assert.equal(new Set(result.methods.map(m=>m.id)).size,16);
  const method=result.methods.find(m=>m.id===r.method);
  assert.equal(r.valuation.value,result.blocked?null:method.value);
  if(result.blocked)assert.ok(r.valuation.reason);
  else assert.ok(Number.isFinite(method.value));
}

const ids=new Set(),changedIds=new Set();
for(const [code,entry] of Object.entries(catalog).sort(([a],[b])=>a.localeCompare(b))) {
  const raw=read("studies/"+code+"-"+entry.digest+".json");
  const old=JSON.parse(raw),input=applyQ629Questions(old);
  assert.equal(old.inputDigest,entry.digest);
  assert.equal(input.code,code);
  assert.deepEqual(old,JSON.parse(raw),"원본 덮어쓰기 "+code);
  assert.equal(input!==old,Object.hasOwn(edits,code));
  if(input!==old)stats.changedCompanies++;
  stats.companies++;
  const before=old.questions.filter(q=>q.active),active=input.questions.filter(q=>q.active);
  assert.equal(active.length,entry.questions,code);
  assert.ok(active.length>0 && active[0].axis==="quantity",code);
  assert.equal(new Set(active.map(q=>q.group+"|"+q.driver_key)).size,active.length,code);
  const groups=Map.groupBy(active,q=>q.group);
  for(const qs of groups.values())add(stats.groupAxes,qs.map(q=>q.axis).join(" × "));
  stats.groups+=groups.size;
  add(stats.countByCompany,active.length);
  const run=worker(input),original=old===input?null:worker(old);
  const hold=Object.fromEntries(active.map(q=>[q.id,2]));
  const reference=run(hold),base=outline(reference);
  check(input,reference,hold,groups);
  for(const m of reference.methods) {stats.baselineMethods++;add(stats.baselineStates,m.state)}
  const coverage=revenueCoverage(input,reference.report.businesses,input.engineSalesWon,"매출");
  const coverageClass=coverage.excess?"기준액 합계 초과":coverage.remainder?.breakdown?"잔액 분류":coverage.remainder?"잔액 미분류":"기준액 일치";
  add(stats.businessBasis,coverageClass);
  const amounts=reference.report.businesses.map(b=>({group:b.name,amount:b.amount,
    products:[...new Set(groups.get(b.name).map(q=>q.product))],ids:groups.get(b.name).map(q=>q.id)}));
  files.companies.push({code,name:input.name,intro:input.intro,receipt:input.receipt,period:input.period,target:input.target_period,
    count:active.length,groups:amounts,questionBase:amounts.reduce((s,b)=>s+b.amount,0),companyBase:input.engineSalesWon,
    coverageClass,excess:coverage.excess,other:coverage.remainder,limits:coverage.note,methods:reference.methods.map(m=>[m.id,m.state,m.unit,m.reason])});
  for(const [i,q] of active.entries()) {
    const prior=before[i],patch=edits[code]?.[q.id],label=q.id+" "+code;
    assert.ok(!ids.has(q.id),label);ids.add(q.id);stats.questions++;
    assert.deepEqual(q,{...prior,...patch},label);
    const inherited=guidance[code]?.[q.id];
    if(inherited){stats.earlierGuidance++;assert.ok(!patch,label)}
    const visible=x=>({question:x.question,lead:inherited??x.lead});
    const oldCopy=visible(prior),newCopy=visible(q);
    for(const field of [q.product,q.group,q.scope,q.source,q.driver,q.driver_key,q.axis,q.calibration.source,newCopy.lead])assert.ok(field?.trim(),label);
    assert.match(newCopy.question,/^[^?]+까요\?$/u,label);
    assert.equal(q.choices.length,7,label);
    const [d2,d1,zero,u1,u2,unknown,skip]=q.calibration.rates;
    assert.ok(d2<d1 && d1<0 && u2>u1 && u1>0 && zero===0 && unknown===0 && skip===0,label);
    const length=x=>x.question.length+x.lead.length;
    stats.charsBefore+=length(oldCopy);stats.charsAfter+=length(newCopy);
    if(patch) {
      changedIds.add(q.id);
      add(stats,patch.question&&patch.lead?"both":patch.question?"questionOnly":"leadOnly");
      assert.ok(length(newCopy)<=length(oldCopy),label);
      assert.ok(reasons[q.id]?.trim(),label);
      assert.ok(!/AI|인공지능|목표주가|투자의견/.test(JSON.stringify(patch)),label);
      assert.ok(newCopy.lead.split(/[.?!](?: |$)/).filter(Boolean).length<=2,label);
      files.changes.push({code,name:input.name,id:q.id,before:oldCopy,after:newCopy,reason:reasons[q.id]});
    }else stats.unchangedInputs++;
    const cases=[];
    for(const [index,option] of q.choices.entries()) {
      const answers={...hold,[q.id]:index},result=run(answers),answer=result.report.answers[q.id];
      stats.choices++;
      check(input,result,answers,groups);
      if(original) {
        const priorResult=original(answers);
        assert.deepEqual(outline(priorResult),outline(result),label);
        assert.equal(JSON.stringify(priorResult.methods),JSON.stringify(result.methods),label);
        stats.unchangedValuations++;
      }
      assert.equal(answer.index,index,label);
      assert.equal(answer.status,statuses[index],label);
      assert.ok(Math.abs(answer.pct-100*q.calibration.rates[index])<1e-9,label);
      const outcome=outline(result);
      if(!q.calibration.rates[index])assert.deepEqual(outcome,base,label);
      if((outcome.sales-base.sales)*(outcome.op-base.op)<0)stats.signReversals++;
      if(result.blocked)stats.blocked++;
      cases.push({index,option,status:answer.status,pct:answer.pct,...outcome});
    }
    const changes=cases.filter(a=>a.pct!==0);
    const moved=changes.every(a=>a.value!=null && a.value!==base.value);
    const sameRounded=changes.every(a=>a.value!=null && Math.round(a.value)===Math.round(base.value));
    if(moved)stats.changedValues++;
    if(sameRounded) {
      stats.unchangedRounded++;
      if(patch)stats.unchangedRoundedInEdits++;
    }
    assert.deepEqual(outline(run(hold)),base,label);
    stats.reverted++;
    const policy=input.cost.groups?.[q.group]??input.cost;
    files.questions.push({code,name:input.name,digest:entry.digest,id:q.id,number:i+1,changed:!!patch,
      before:oldCopy,after:newCopy,reason:reasons[q.id],guide:!!inherited,group:q.group,product:q.product,driver:q.driver,
      driverKey:q.driver_key,axis:q.axis,scope:q.scope,calc:q.calc,source:q.source,receipt:input.receipt,
      rateSource:q.calibration.source,reviewedSources:{up:q.calibration.review520?.up?.source,down:q.calibration.review520?.down?.source},
      cost:policy.why,baseWon:q.base_won,scale:input.scale,segments:q.segments,moved,sameRounded,base,cases});
  }
  const mixed=Object.fromEntries(active.map((q,i)=>[q.id,i%2===0?3:1]));
  check(input,run(mixed),mixed,groups);
  stats.combined++;
  assert.deepEqual(outline(run(hold)),base,code);
}
assert.equal(stats.companies,200);
assert.equal(stats.questions,838);
assert.equal(stats.earlierGuidance,72);
assert.equal(stats.choices,838*7);
assert.equal(stats.changedValues,838);
assert.equal(stats.baselineMethods,200*16);
assert.deepEqual(changedIds,new Set(Object.keys(reasons)));
assert.deepEqual(changedIds,new Set(Object.values(edits).flatMap(c=>Object.keys(c))));
assert.equal(stats.changedCompanies,Object.keys(edits).length);
mkdirSync(destination,{recursive:true});
for(const [name,rows] of Object.entries(files))
  writeFileSync(join(destination,name+".jsonl"),rows.map(r=>JSON.stringify(r)).join("\n")+"\n",{flag:"wx"});
writeFileSync(join(destination,"summary.json"),JSON.stringify(stats,null,2)+"\n",{flag:"wx"});
console.log(stats);

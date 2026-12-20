// Run the same classic scripts as the browser, without personal state or network access.
// node scripts/finote-business-qa.cjs [local-ledger.json]
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function context(){
 const root=path.join(__dirname,'../dist'),cx=vm.createContext({URL,console,structuredClone});
 const files=['shared/engine','finance','data/latest-data','latest','estimate','forecast-horizon','questions','simple/samsung',
  'data/public-data','data/dart-archive','data/segment-bulk','market-multiples','public','company-evidence','revenue-composition',
  'peer-index','common-size','book-value','valuation-math','valuation-journey','valuation-lab','data/audit-statements','corporate-facts',
  'projection-bridge','projection-app','research-app','research-visual','valuation-review','guided-value','scenario-book','backup',
  'business-templates','data/business-evidence','business-model','business-view'];
 for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),cx,{filename:file});
 const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
 vm.runInContext("const state={questions:{},business:{}};\n"+app.match(/^const esc=.*$/m)[0]+'\n'+
  app.slice(app.indexOf('const nf='),app.indexOf('const krw=')).concat(app.match(/^const krw=.*$/m)[0]),cx);
 return cx;
}
function audit(){
 const B=FinoteBusiness,V=FinoteBusinessView,seen=new Set(),pairs=new Set(),ledger=[];
 const result={companies:0,methods:{},paths:{},groups:{},questions:0,checks:0,holds:0,noSales:0,errors:[],zero:0,below:0,target:0,above:0};
 const add=(o,k)=>o[k]=(o[k]||0)+1;
 const same=(a,b)=>a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<Math.max(1e-8,Math.abs(a)*1e-10);
 for(const row of pubCompanies()){
  const c=companies.find(x=>x.code===row.code&&!x.demo)||row,code=c.code;
  const assert=(ok,msg)=>{if(!ok)result.errors.push(code+' '+msg);};
  assert(!seen.has(code),'duplicate company');seen.add(code);
  const ctx=B.prepare(c),{plan,kind}=ctx,qs=plan.questions;
  const answers=Object.fromEntries(qs.map(q=>[q.id,0]));
  const before=B.compute(ctx,answers);
  const item={code,method:kind,models:plan.group.map(g=>g.kind),exposed:[],effects:{},effective:0,reflected:0,hold:plan.hold};
  assert(Object.keys(answers).length===qs.length,'duplicate question');
  assert(same(before.sales,ctx.h.row[1])&&same(before.op,ctx.h.row[2]),'initial amounts');
  const projection={...ctx.p,model:before.x,r:before.scenario};
  const matrix=FinoteReview.assess(c,projection);
  for(const m of matrix){
   pairs.add(code+'/'+m.id);add(result.methods,m.state);
   const v=valuationPreview(c,m.id,projection);
   assert(m.ready===Number.isFinite(m.value)&&m.value===v.result.value&&!!m.reason,'valuation '+m.id);
   if(kind?.toLowerCase()===m.id)assert(same(before.value,m.value),'default valuation mismatch');
  }
  if(!kind)result.holds++;
  if(!plan.group.length)result.noSales++;
  add(result.groups,item.models.join('+')||'hold');
  for(const [i,q] of qs.entries()){
   state.business[c.id]={at:i,answers};
   const screen=V.view(c);
   assert(screen.includes('id="biz-ask"')&&screen.includes(esc(q.hint))&&(screen.match(/data-op="choose"/g)||[]).length===7,'screen '+q.id);
   item.exposed.push(q.id);
   result.questions++;
   const effects=[];
   for(const choice of B.directions){
    const alt={...answers,[q.id]:choice},x=B.compute(ctx,alt);
    const valueQuestion=q.variable==='valuation',level=Number.isFinite(choice)?choice:0;
    const amount=valueQuestion?0:before.steps[Number(q.id[0])].amount;
    assert(same(x.sales,before.sales+amount*.05*level),'sales '+q.id);
    assert(same(x.multiple,before.multiple===null?null:before.multiple*(valueQuestion?1+level/10:1)),'multiple '+q.id);
    if(!level)assert(same(x.value,before.value),'unknown or skip '+q.id);
    if(kind&&x.metrics[kind]>0)assert(same(x.value,x.metrics[kind]*x.multiple),'value '+q.id);
    effects.push(x.value);result.checks++;
   }
   const changed={...answers,[q.id]:1},x=B.compute(ctx,changed),report=V.report(ctx,changed);
   const normalized=FinoteResearchVisual.normalize(report,{retainRowBreaks:true});
   const text=JSON.stringify(normalized);
   assert(!/NaN|undefined|Infinity/.test(text)&&text.includes(q.label),'report '+q.id);
   if(x.value!==null)assert(normalized.headline.includes(nf(x.value,0)+'원'),'headline '+q.id);
   if(Number.isFinite(before.value)&&effects.some(n=>Number.isFinite(n)&&!same(n,before.value)))item.effective++;
   assert(same(B.compute(ctx,answers).value,before.value),'restore '+q.id);
   item.effects[q.id]=effects;
  }
  item.reflected=item.effective;
  const n=item.effective;
  if(!n)result.zero++;
  result[n<5?'below':n<=10?'target':'above']++;
  add(result.paths,n);
  ledger.push(item);
 }
 result.companies=seen.size;result.pairs=pairs.size;
 if(seen.size!==2446||pairs.size!==2446*16)result.errors.push('incomplete catalogue');
 return {result,ledger};
}
module.exports=context;
if(require.main===module){
 const data=vm.runInContext('('+String(audit)+')()',context());
 if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(data));
 console.log(JSON.stringify(data.result,null,2));
 if(data.result.errors.length)process.exitCode=1;
}

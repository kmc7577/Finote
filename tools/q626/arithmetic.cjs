// Run with Node.js 24. Reads only the engine and app's label helpers.
// The reference calculations below do not import an app calculation function.
const {load,app,baseline,catalog}=require('./workers.cjs')
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const site=path.resolve(process.argv[2])
const dest=path.resolve(process.argv[4])
fs.mkdirSync(dest,{recursive:true})
const {reportStory,outcomeParts}=require(app+'/landing/lib/report-story.ts')
const {bridgeLabels,operatingBridge}=require(app+'/landing/lib/operating-bridge.ts')
const init=load(site),ref=load(baseline,true)
const prefix='final'
const checks={source:prefix,companies:0,questions:0,scenarios:0,defaultMethods:0,defaultStates:{},methods:0,states:{},finite:0,usable:0,formulas:{},blocked:0,formulaLabels:0,answerStatuses:{},operating:0,signReversals:0,bridges:0,neutral:0,peers:0,withChoice:0,peerReversal:0,choiceReset:0,verifiedReverts:0,matched:0,matchedMethods:0,errors:0}
const allMethods=['pbr','per','per-normal','peg','ev-ebitda','ev-ebit','ev-sales','psr','dcf','fcfe','reverse-dcf','rim','ddm','sotp','nav','pffo']
const evidence=[],methodEvidence=[],peerEvidence=[],fixed=[],errors={},samples={},add=(o,k)=>o[k]=(o[k]??0)+1
let loc=''
function ok(cond,kind,detail) {
  if(cond)return true
  checks.errors++;add(errors,kind)
  if(errors[kind]<=5)console.error(loc,kind,JSON.stringify(detail))
  return false
}
const close=(a,b,tol=1e-6)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol+Math.max(Math.abs(a),Math.abs(b))*1e-12
const near=(a,b,kind,tol)=>ok(close(a,b,tol),kind,[a,b])
const sum=a=>a.reduce((x,y)=>x+y,0)
function operating(input,answers,report,record=true){
 const groups=new Map()
 for(const q of input.questions.filter(q=>q.active)){
   const i=answers[q.id],rate=q.calibration.rates[i],a=report.answers[q.id]
   ok(a.index===i&&a.status===['선택','선택','유지','선택','선택','모름','건너뛰기'][i],'state',[q.id,a,i])
   near(a.pct,100*rate,'pct')
   if(!groups.has(q.group))groups.set(q.group,[...(q.segments??[{base:q.base_won}])].map(s=>({base:s.base,expected:s.base})))
   const parts=groups.get(q.group)
   for(const [j,p] of parts.entries())p.expected*=1+(q.segments?q.segments[j].rates[i]:rate)
 }
 const op0=input.planning?input.planning.operatingWon+input.planning.expenseWon:input.engineOpWon
 let sales=input.engineSalesWon,cost=sales-op0
 for(const [name,parts] of groups){
   const policy=input.cost.groups?.[name]??input.cost
   const expenseFraction=Number.isFinite(policy.variableWon)?policy.variableWon/policy.variableBaseWon:(1-input.engineOpWon/input.engineSalesWon)
   const delta=sum(parts.map(p=>p.expected-p.base))*input.scale
   sales+=delta;cost+=delta*expenseFraction
   const g=report.businesses.find(g=>g.name===name)
   near(g.amount,sum(parts.map(p=>p.base))*input.scale,'group-amount',0.5)
   near(g.delta,delta,'group-sales',0.5);near(g.costDelta,delta*expenseFraction,'group-expense',0.5)
   near(g.opDelta,delta*(1-expenseFraction),'group-op',0.5)
 }
 near(report.salesWon,sales,'sales',0.5);near(report.opWon,sales-cost,'profit',0.5)
 if(record)checks.operating++
 return {sales,op:sales-cost}
}
function multiple(input,id,choice){
 const p=input.peerProfile, row=p?.methods?.[id]
 const n=p.peers.length, i=p.peers.indexOf(choice),total=sum(row.values)+(i<0?0:row.values[i])
 ok(row.weight===0.4&&row.values.length===n&&row.dates.length===row.common,'profile',[n,row.weight,row.common])
 return (2*row.own+3*total/(n+(i>=0?1:0)))/5
}
function valuation(input,o,choice='default'){
 const r=o.report,m=r.method,x=r.valuation.inputs,b=r.bridge,v=r.valuation.value
 if(o.blocked){ok(v==null&&!!r.valuation.reason,'hold',r.valuation);return null}
 let want
 if(['per','per-normal','pbr'].includes(m)){
   const mult=multiple(input,m,choice)
   near(mult,x.multiple,'multiple')
   let metric
   if(m==='pbr'){
     const end=b.startWon+b.issueWon+b.interimWon+b.targetWon-(b.knownWon+b.estimatedWon)
     near(end,b.endWon,'end-book',0.5);near(b.targetWon,r.parentWon,'target-profit',0.5)
     metric=end/b.endShares;near(metric,r.bps,'bps')
   }else if(m==='per'){
     metric=b.epsShares&&r.commonWon!=null?r.commonWon/b.epsShares:b.baseEps*r.parentWon/b.baseParentWon
     near(metric,r.eps,'eps')
   }else{
     const list=[...x.earnings].sort((a,b)=>a-b),i=(list.length-1)/2
     metric=5e7*(list[Math.floor(i)]+list[Math.ceil(i)])/x.shares
   }
   want=metric*mult
 }else if(m==='nav'){
    want=(sum(x.parts.map(p=>p.value*p.share/100))-x.parentDebt-x.parentClaims)*1e8/x.shares
 }else if(['rim','dcf','fcfe','ddm'].includes(m)){
   const rate=x.r/100,g=x.g/100,periods=x.periods,disc=periods.map(t=>(1+rate)**(t/12))
   let flows,terminal,initial=0,adjustment=0,unit=1
   if(m==='rim'){
     let book=initial=x.bps
     flows=x.epsList.map((eps,j)=>{
       const nextBook=book+eps-x.dpsList[j]
       const excess=nextBook+x.dpsList[j]-book*disc[j]
       book=nextBook
       return excess
     })
     terminal=flows.at(-1)
   }else if(m==='ddm'){
     flows=x.dividends;terminal=x.termBase??flows.at(-1)
   }else{
     flows=x.flows;terminal=Number.isFinite(x.steady)?x.steady*(1-g/rate):flows.at(-1)
     if(m==='dcf')adjustment=x.cash-x.debt-x.preferred-x.nci
     unit=1e8/x.shares
   }
   let pv=terminal*(1+g)/(rate-g)
   for(let i=flows.length-1;i>=0;i--) pv=(pv+flows[i])/disc[i]
   want=(pv+initial+adjustment)*unit
 }else throw Error('Unsupported method '+m)
 near(v,want,'value-'+m)
 add(checks.formulas,m)
 return want
}
function sign(x,txt){
 return x===0?txt==='변화 없음':x>0?txt.startsWith('+')||txt.includes('증가'):txt.startsWith('−')||txt.includes('감소')
}
function story(input,o,baseValue,noPick){
 const r=o.report, v=o.blocked?null:r.valuation.value, exp=outcomeParts(o),s=reportStory(input,o)
 if(v==null){ok(!s.steps.length&&!s.formula,'blocked-text',s.steps);return}
 const performance=noPick-baseValue,comparison=v-noPick
 near(exp.performance,performance,'performance');near(exp.comparison,comparison,'comparison')
 near(exp.start,baseValue,'start');near(exp.middle,noPick,'middle');near(exp.value,v,'end')
 ok(sign(performance,s.steps[1].difference),'performance-label',s.steps)
 if(r.comparison)ok(sign(comparison,s.steps[2].difference),'comparison-label',s.steps)
 ok(s.formula&&s.formula.includes(Math.round(v).toLocaleString('ko-KR')+'원'),'formula-text',[v,s.formula]);checks.formulaLabels++
 if(comparison){
   const movement=n=>n===0?'그대로예요':(Math.abs(n)<1?'1원 미만':Math.round(Math.abs(n)).toLocaleString('ko-KR')+'원')+(n<0?' 내렸어요':' 올랐어요')
   ok(s.explanation.includes(movement(comparison)),'peer-text',[comparison,s.explanation])
   ok(s.explanation.includes(movement(performance)),'sales-text',[performance,s.explanation])
 }
 if(s.flow?.length){
   const fx=o.effects.find(e=>e.id===s.focusId)
   ok(sign(fx.sales,s.flow[0].amount)&&sign(fx.sales-fx.op,s.flow[1].amount),'flow-sign',s.flow)
   const op=s.flow[2]
   ok(sign(op.label==='영업손실'?-fx.op:fx.op,op.amount),'op-sign',op)
 }
}
function methods(o,base=false){
 const seen=new Set()
 for(const m of o.methods){
   ok(allMethods.includes(m.id)&&!seen.has(m.id),'id',m.id);seen.add(m.id)
   const finite=Number.isFinite(m.value)
   ok(!!m.reason&&((m.ready&&finite)||(!m.ready&&m.value===null)),'ready',m)
   ok(m.usable===(m.ready&&m.unit==='원'&&['추천','사용 가능'].includes(m.state)),'usable',m)
   ok(!finite||m.unit==='원'||m.id==='peg'&&m.unit==='비율'&&!m.usable,'unit',m)
   if(base){
     checks.defaultMethods++;add(checks.defaultStates,m.state)
     methodEvidence.push([o.report.code,m.id,m.state,m.ready,m.usable,m.unit,m.value,m.reason])
   }else{
     checks.methods++;add(checks.states,m.state)
     if(finite)checks.finite++
     if(m.usable)checks.usable++
   }
 }
 ok(seen.size===16,'count',seen.size)
 const selected=o.methods.find(m=>m.id===o.report.method)
 ok((o.blocked?null:selected.value)===o.report.valuation.value,'headline',[selected,o.report.valuation])
}
const changes=require("../q628/patch.json"),priors=require("../../landing/lib/q626-catalog.json")
const copyEdits=require("../../landing/lib/q629-questions.json")
function parity(first,after,standard=false) {
 if(!first)return
 const delta=Object.entries(first.report.answers).filter(([id,x])=>x.pct!==after.report.answers[id]?.pct)
 if(delta.length){
   for(const [id,x] of delta)ok(x.pct<0 && changes[id] && [0,1].includes(x.index) && after.report.answers[id].index===x.index,'unexpected calibration')
   if(standard)add(checks,'recalibrated')
   return
 }
 const same=(a,b,k)=>{
   if(a?.inputDigest && a.inputDigest!==b?.inputDigest){
     ok(a.code===b.code && priors[a.code]?.digest===a.inputDigest && catalog[b.code]?.digest===b.inputDigest,'changed identity')
     a={...a,inputDigest:b.inputDigest}
   }
   ok(JSON.stringify(a)===JSON.stringify(b),k)
 }
 if(first.report.comparison?.larger!==after.report.comparison?.larger)add(checks,'largerMetadataChanges')
 same(first.methods,after.methods,'method-change')
 same(first.base,after.base,'base-change')
 same(first.effects,after.effects,'effect-change')
 same(first.path,after.path,'path-change')
 same(first.blocked,after.blocked,'block-change')
 const omit=r=>({...r,comparison:r.comparison&&{...r.comparison,larger:undefined}})
 same(omit(first.report),omit(after.report),'report-change')
 if(standard){checks.matched++;checks.matchedMethods+=after.methods.length}
}
function checkBridge(r,base) {
 const ds=r.salesWon-base.salesWon,op=r.opWon-base.opWon
 const expense=(r.salesWon-r.opWon)-(base.salesWon-base.opWon)
 const bridge=operatingBridge(ds,op), labels=bridgeLabels(ds,op)
 if(ds*op<0)checks.signReversals++
 if(!ds&&!op)checks.neutral++
 for(const [key,n] of [['sales',ds],['expenses',-expense],['profit',op]]){
   near(bridge[key].delta,n,'bridge-'+key,0.5)
   ok(sign(n,labels.format(bridge[key].delta)),'bridge-sign',[n,labels.format(bridge[key].delta)])
 }
 checks.bridges++
}
function verify(code){
 const {input,ids,run}=init(code),before=ref?.(code)
 if(before) {
   const updated=structuredClone(before.input)
   const edits=copyEdits[code]
   if(edits || Object.values(changes).some(r=>r.code===code)){
     for (const [id,edit] of Object.entries(edits??{})) {
       const row=updated.questions.find(q=>q.id===id)
       ok(row?.active && Object.keys(edit).every(k=>['question','lead'].includes(k) && row[k]!==edit[k]),"copy-edit",id)
       Object.assign(row,edit)
     }
     ok(before.input.inputDigest===priors[code].digest && before.input.inputDigest!==input.inputDigest,'version')
     for(const q of updated.questions.filter(q=>q.active && changes[q.id])){
       const patch=changes[q.id]
       ok(JSON.stringify(q.calibration.rates)===JSON.stringify(patch.before),'before')
       ok(JSON.stringify(q.calibration.rates.slice(2))===JSON.stringify(patch.calibration.rates.slice(2)),'unchanged positive')
       q.calibration=patch.calibration
     }
     updated.parent626=updated.inputDigest; updated.inputDigest=input.inputDigest
   }
   ok(JSON.stringify(updated)===JSON.stringify(input),'input-change')
 }
 const held=Object.fromEntries(ids.map(q=>[q,2])),base=run(held),baseV=base.report.valuation.value
 loc=code+'/neutral'
 methods(base,true);parity(before?.run(held),base)
 operating(input,held,base.report);valuation(input,base)
 const mixed=Object.fromEntries(ids.map((q,i)=>[q,i%2?1:3]))
 const alt=run(mixed)
 parity(before?.run(mixed),alt)
 operating(input,mixed,alt.report);valuation(input,alt)
 const altV=alt.report.valuation.value
 const cases=[['유지',held,base],['혼합',mixed,alt]]
 let valid=0
 for(const q of ids){
   const one=[]
   for(const i of [0,1,3,4,5,6,2]){
     loc=code+'/'+q+'/'+i
     const answers={...held,[q]:i},o=run(answers),r=o.report
     methods(o);parity(before?.run(answers),o,true)
     const expected=operating(input,answers,r),v=valuation(input,o)
     story(input,o,baseV,r.valuation.value);checkBridge(r,base.report)
     if(o.blocked)checks.blocked++
     const fx=o.effects.find(e=>e.id===q)
     const ds=r.salesWon-base.report.salesWon,op=r.opWon-base.report.opWon
     near(fx.sales,ds,'sales-delta',0.5);near(fx.op,op,'op-delta',0.5)
     const dv=v===null?null:r.valuation.value-baseV
     if(dv===null)ok(fx.value===null,'blocked-fx',fx)
     else near(fx.value,dv,'value-delta')
     add(checks.answerStatuses,r.answers[q].status)
     if([2,5,6].includes(i)){
       ok(ds===0&&op===0&&dv===0,'neutral-nonzero',[ds,op,dv])
       if(i===2){checks.verifiedReverts++;ok(JSON.stringify(o.methods)===JSON.stringify(base.methods),'restore-methods')}
     }else{
       if(!ds||!op||!dv||Math.sign(dv)!==Math.sign(op)||Math.sign(ds)!==Math.sign(op))fixed.push([loc,ds,op,dv,o.blocked])
     }
     one[i]=[r.answers[q].pct,ds,op,dv,v]
     checks.scenarios++
   }
   if(one.some(([pct,ds,op,dv])=>pct&&ds&&op&&dv))valid++
   evidence.push([code,q,input.recommended,baseV,one])
   checks.questions++
 }
 const profile=input.peerProfile
 if(base.report.comparison){
   checks.withChoice++
   for(const [mode,answers,unpicked] of cases){
     if(unpicked.blocked)continue
     const previous=unpicked.report.valuation.value
     for(const peer of profile.peers){
       loc=code+'/'+mode+'/'+peer
       const o=run(answers,peer,undefined,true),r=o.report,v=r.valuation.value,c=r.comparison
       parity(before?.run(answers,peer,undefined,true),o)
       for(const k of ['salesWon','opWon','netWon','commonWon','pretaxWon','eps','bps','parentWon'])
         ok(r[k]===unpicked.report[k],'peer-changed-'+k,[r[k],unpicked.report[k]])
       valuation(input,o,peer);story(input,o,baseV,previous)
       near(c.previous,previous,'peer-previous');near(c.change,v-previous,'peer-change')
       near(c.weight,0.4,'own-weight');near(sum(c.peers.map(p=>p.weight)),0.6,'peers-weight')
       for(const p of c.peers)near(p.weight,0.6*(peer===p.id?2:1)/(profile.peers.length+1),'peer-weight')
       if((previous-baseV)*(v-baseV)<0)checks.peerReversal++
       if(mode==='혼합'){
         for(const q of ids){
           const fx=o.effects.find(e=>e.id===q),revert=run({...answers,[q]:2},peer)
           const other=revert.report
           near(fx.sales,r.salesWon-other.salesWon,'peer-fx-sales',0.5)
           near(fx.op,r.opWon-other.opWon,'peer-fx-op',0.5)
           if(other.valuation.value!=null)near(fx.value,v-other.valuation.value,'peer-fx-value')
           else ok(fx.value===null,'peer-blocked',fx)
         }
       }
       checks.peers++
       peerEvidence.push([code,mode,peer,baseV,previous,v,c.base,c.value,c.change,c.larger])
     }
     for(const neutral of ['skip','similar','unknown','cancel']){
       const reset=run(answers,neutral)
       ok(reset.choice===neutral&&reset.report.valuation.value===previous,'choice-reset',neutral)
       checks.choiceReset++
     }
   }
 }
 if(['005930','271560','050120','217590','189690','376290','323410'].includes(code)){
   const o=alt.report.comparison?run(mixed,profile.peers[0]):alt
   samples[code]={base:baseV,forecast:altV,firstPeer:o.report.comparison?.choice,final:o.report.valuation.value,sales:alt.report.salesWon-base.report.salesWon,op:alt.report.opWon-base.report.opWon,formula:reportStory(input,o).formula}
 }
 add((checks.questionsByCompany??={}),ids.length)
 add((checks.changedValueQuestions??={}),valid)
 checks.companies++; if(checks.companies%25===0) console.error(new Date().toISOString(),checks.companies,checks.scenarios,checks.errors)
}
for(const code of Object.keys(catalog)){
 try{verify(code)}catch(e){ok(false,'exception',e.stack)}
}
Object.assign(checks,{unusual:fixed.length,errorsByType:errors})
const out=(suffix,data)=>fs.writeFileSync(path.join(dest,prefix+'-'+suffix),data,{flag:'wx'})
out('results.json',JSON.stringify({checks,samples,unusual:fixed.slice(0,50)},null,2))
out('evidence.json.gz',zlib.gzipSync(JSON.stringify({methodEvidence,evidence,peerEvidence,fixed})))
console.log(JSON.stringify(checks))
if(checks.errors||checks.methods!==93856||checks.companies!==200||checks.questions!==838||checks.scenarios!==5866||checks.matched!==5862||checks.recalibrated!==4)process.exitCode=1

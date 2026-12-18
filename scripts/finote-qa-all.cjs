'use strict';
// node scripts/finote-qa-all.cjs  (no live API, no user browser data)
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..','dist');
const cx=vm.createContext({URL,console,structuredClone});
const init=[
 'shared/engine.js','finance.js','data/latest-data.js','latest.js','estimate.js','forecast-horizon.js','questions.js',
 'simple/samsung.js','data/public-data.js','data/dart-archive.js','data/segment-bulk.js','market-multiples.js','public.js','company-evidence.js',
 'revenue-composition.js','peer-index.js','common-size.js','book-value.js','valuation-math.js','valuation-journey.js','valuation-lab.js',
 'data/audit-statements.js','corporate-facts.js','projection-bridge.js','projection-app.js',
 'research-app.js','research-visual.js','valuation-review.js','guided-value.js','scenario-book.js','backup.js'
];
for(const name of init)vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),cx,{filename:name});
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
vm.runInContext("const state={questions:{}};\n"+app.match(/^const esc=.*$/m)[0]+'\n'+
 app.slice(app.indexOf('const nf='),app.indexOf('const krw=')).concat(app.match(/^const krw=.*$/m)[0]),cx);
const work=()=>{
 const scenarios=pubCompanies(),assets=PUB.dart.companies, Q=FinoteQuestions, H=FinoteForecastHorizon, M=FinoteValuationMath;
 const report={firstQuestions:{},archivedRaw:assets.length,parsedCatalog:scenarios.length,newHistoricAlias:3,forecasts:0,sourceBasedValuation:0,
  sameDateOfficialBps:0,alternateBps:0,bpsHeld:0,perSeedReady:0,perHold:{},financial:0,latestTtm:0,onlyAnnual:0,
  verifiedFiscalDate:0,hypotheticalFiscalDate:0,peerCandidates:0,peerHeld:0,revenuePies:0,revenueFallback:0,sourceProfiles:0,
  proof:{},comparables:{per:0,pbr:0,ecos:0},templateClasses:{},methodReady:{},methodHeld:{},failures:[],sample:{}};
 const cnt=(map,k)=>map[k]=(map[k]||0)+1;
 const check=(pass,msg,c)=>{if(!pass)report.failures.push((c?.code||'site')+' '+msg);};
 const canon=new Map(companies.filter(c=>!c.demo).map(c=>[c.code,c]));
 const codes=new Set(); report.benchmarks={pbr:0,per:0,missingPbrSample:[],sample:{}};
 const uk=(a,b)=>Math.abs(a-b)<=Math.max(1e-6,Math.abs(a)*1e-11);
 const matrix=report.matrix={unique:0,baseline:{},growth:{},held:0,impactPairs:0,perPairs:0,fixedDdm:0,segmentInputs:0};
 const pairs=new Set();
 function checkValuation(c,d){
  function evaluate(rate,counts){
   if(c.id==='ss'){
    const s=SamsungSimple,b=s.baseline(c,FinoteLatestData.companies.ss);
    state.samsung={draft:{...s.initial(),at:'result',methods:[],answers:{sales:{value:rate,kind:rate?'manual':'same'}},
     horizon:{version:s.horizonVersion,receipt:b.receipt,costRate:null,commonRatio:null,shares:null}}};
   }else{
    const next=Q.choose({...d,at:'sales'},'sales',d.focus==='hold'?'defer':rate?'1':'0');
    next.at='result';if(rate&&d.focus!=='hold')next.edits.sales={type:'manual',value:rate};
    state.questions[c.id]=next;
   }
   const p=currentProjection(c),rows=FinoteReview.assess(c,p);
   const table=automaticTable(c,rows),methods=guidedMethods(c,'general',{assessment:rows});
   check(rows.length===16&&new Set(rows.map(x=>x.id)).size===16,'method inventory',c);
   check((table.match(/<button /g)||[]).length===16,'comparison rows',c);
   if(!rate&&!p)matrix.held++;
   for(const card of methods){
    const item=rows.find(x=>x.id===FinoteReview.keyFor[card.id]);
    check(card.state===item.state&&card.reason===item.reason,'card/table mismatch '+card.id,c);
   }
   for(const x of rows){
    const v=valuationPreview(c,x.id,p);
    const result=M.calculate(x.id,v.data);
    if(!rate)pairs.add(c.code+'/'+x.id);
    cnt(counts,x.state);
    check(x.ready===Number.isFinite(result.value)&&x.value===result.value,'preview mismatch '+x.id,c);
    // An unconfirmed debt total is never filled with a point inside the range unless both ends agree within 5%.
    if(v.init.debtMax!=null&&v.data.debt!=null)check(!!v.init.debtAssumed&&v.init.debtAssumed.spread<=.05&&v.data.debt===v.init.debtMax,'debt range filled '+x.id,c);
    if(x.id==='pffo')check(!!p?.base.reit||x.state==='적용 불가'||!p&&/리츠|REIT/i.test(c.name),'non-REIT P/FFO state',c);
    check(['추천','사용 가능','비추천','자료 부족','적용 불가'].includes(x.state)&&!!x.reason,'state/reason missing '+x.id,c);
    check(x.ready===['추천','사용 가능','비추천'].includes(x.state),'status mismatch '+x.id,c);
    check(x.reason&&!/입력 확인|출발점이 없어요|undefined|NaN/.test(x.reason)&&table.includes(esc(x.reason)),'missing reason '+x.id,c);
    if(x.id==='sotp'){
     check(!x.ready,'no fabricated segment prices',c);
     if(!rate&&v.init.componentBasis){
      matrix.segmentInputs++;
      const basis=v.init.componentBasis,ms=basis.map((_,i)=>1+i/10);
      const parts=FinoteReview.partsAt(basis,ms);
      const calc=M.calculate('sotp',{...v.data,parts,shares:100000000});
      const total=basis.reduce((n,b,i)=>n+b.sales*ms[i],0);
      check(Math.abs(calc.value-total)<.001,'individual segment multiples',c);
     }
    }
    if(x.ready&&x.id==='per')check(uk(x.value,p.model.eps*v.data.multiple),'forecast EPS disconnected',c);
    if(x.ready&&x.id==='pbr')check(uk(x.value,FinoteBookValue.result(p.model.book.bps,v.data.multiple)),'book estimate disconnected',c);
   }
   return {p,methods,byId:Object.fromEntries(rows.map(x=>[x.id,x]))};
  }
  const a=evaluate(0,matrix.baseline),b=evaluate(10,matrix.growth);
  matrix.unique=pairs.size;
  for(const [id,x] of Object.entries(b.byId)){
   const y=a.byId[id];
   if(!x.ready||!y.ready)continue;
   const v=valuationPreview(c,id,b.p);
   const line=FinoteReview.impact(c,id,v.data,v.result)[0]??'';
   const fmt=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:x.unit==='원'?0:4})+(x.unit==='비율'?'':x.unit);
   check(line.includes(fmt(y.value)+' → '+fmt(x.value)),'answer impact mismatch '+id+' '+line,c);
   matrix.impactPairs++;
  }
  if(a.byId.per.ready&&b.byId.per.ready){
   matrix.perPairs++;
   check(a.byId.per.value!==b.byId.per.value,'PER unchanged after answer change',c);
  }
  if(a.byId.ddm.ready&&a.byId.ddm.value===b.byId.ddm.value){
   matrix.fixedDdm++;
   check(b.byId.ddm.reason.includes('고정'),'missing fixed dividend explanation',c);
  }
  if(c.id==='ss'){
   for(const id of ['per','pbr','ddm','rim']){
    const v=valuationPreview(c,id,b.p);
    const text=FinoteReview.impact(c,id,v.data,v.result).join(' ');
    check(text.includes(nf(a.byId[id].value,0))&&text.includes(nf(b.byId[id].value,0)),'wrong comparison '+id,c);
    if(id==='per')check(text.includes('53,300원')&&text.includes('351,632원'),'PER change',c);
    if(id==='ddm')check(text.includes('고정'),'fixed dividend comparison',c);
   }
   const v=valuationPreview(c,'per',b.p),changed={...v.data,multiple:10};
   const lines=FinoteReview.impact(c,'per',changed,M.calculate('per',changed),new Set(['multiple']));
   check(lines[0].includes(nf(a.p.model.eps*10,0))&&lines[1].includes(nf(v.result.value,0)),'isolate multiplier and growth',c);
   const per=valuationReportContext(c,'per');
   check(!/PEG|기말 지배주주 순자산|주당 순자산/.test(JSON.stringify(per)),'irrelevant PER context',c);
   check(uk(b.p.r.sales,5944634.94*1.1**1.25),'wrong 15 month input',c);
  }
  return a.methods;
 }
 for(const record of scenarios){
  const c=canon.get(record.code)||record; codes.add(c.code);
  const d=Q.empty(c),m0=Q.model(c,d),h=m0.horizon;
  cnt(report.firstQuestions,FinoteCompanyEvidence.questionProfile(c,d.focus).id);
  check(Q.valid(d),'new intro did not validate',c);
  check(m0.at==='intro','first state was not pre-question',c);
  check(m0.seq.length===1&&m0.seq[0]==='sales','mandatory cost/duplicate question in current path',c);
  check(h&&H.valid(h)&&h.target==='2027-12-31','missing/corrupt 2027 horizon',c);
  check(Number.isInteger(h?.row?.[0])&&h.row[1]>0,'invalid sales basis',c);
  if(!h)continue;
  cnt(report,h.kind==='ttm'?'latestTtm':'onlyAnnual');
  cnt(report,h.dateKnown?'verifiedFiscalDate':'hypotheticalFiscalDate');
  if(m0.financial)report.financial++;
  const profile=FinoteCompanyEvidence.lookup(c),rev=FinoteRevenueComposition.match(c),pbr=FinoteBookValue.resolve(c),own=industryOf(c);
  if(profile)report.sourceProfiles++;
  if(rev){report.revenuePies++;if(rev.kind!=='gross')check(uk(rev.rows.reduce((a,v)=>a+v.ratio,0),100),'percentage not normalized',c);}
  else{report.revenueFallback++;check(FinoteRevenueComposition.trend(c).length>0,'no fallback available',c);}
  if(pbr){cnt(report,pbr.type==='verified'?'sameDateOfficialBps':'alternateBps');check(pbr.bps>0&&Number.isFinite(FinoteBookValue.result(pbr.bps,1.2)),'invalid sourced PBR scenario',c);}
  else report.bpsHeld++;
  const per=industryMultipleFor(c,'PER'),pbrRef=industryMultipleFor(c,'PBR');
  const pb=FinoteBookValue.sectorBenchmark(pbrRef,'PBR'),pe=FinoteBookValue.sectorBenchmark(per,'PER');
  if(pb){
   report.benchmarks.pbr++;
   for(const v of FinoteBookValue.band(pb.value))check(uk(v.multiple,pbrRef.multiple*v.factor)&&v.multiple>0,'PBR industry base was rounded, invalid or replaced',c);
  }else if(report.benchmarks.missingPbrSample.length<4)report.benchmarks.missingPbrSample.push([c.code,c.name]);
  if(pe){report.benchmarks.per++;check(uk(pe.value,per.multiple),'PER industry base was rounded',c);}
  if(['005930','005380','035420'].includes(c.code))report.benchmarks.sample[c.code]={pbr:pb?.value,per:pe?.value,date:pb?.month,band:pb&&FinoteBookValue.band(pb.value)};
  if(per)report.comparables.per++;
  if(pbrRef)report.comparables.pbr++;
  if(own.code&&PUB.ecos?.industries?.[own.code])report.comparables.ecos++;
  const why=FinoteGuidedValue.eligibility(c,per,record.dart.year);
  if(why)cnt(report.perHold,why);else report.perSeedReady++;
  const peers=FinotePeerIndex.recommend(c,PUB.dart,3);
  cnt(report,peers.length?'peerCandidates':'peerHeld');
  check(new Set(peers.map(x=>x.code)).size===peers.length&&peers.every(x=>x.code!==c.code&&/^\d{14}$/.test(x.receipt)),'peer duplicate/self/source rejection',c);
  const title=FinoteCompanyEvidence.title(c,2027,true);
  check(title.startsWith('2027년 말 기준, ')&&!/EPS|EBIT|원가율/.test(title.slice(title.indexOf(',')+1)),'jargon/year in first question',c);
  const methods=checkValuation(c,d);

  check(methods.length===11&&new Set(methods.map(x=>x.id)).size===11&&methods.filter(x=>x.primary).length<=1&&methods.every(x=>x.reason&&x.label),'method cards incomplete',c);
  cnt(report.templateClasses,(m0.financial?'finance':'nonfinance')+'/'+(profile?'products':rev?'audited revenue lines':'source status')+'/'+(rev?'pie':'actual trend'));
  for(const choice of Q.choices){
   const dt={...Q.choose({...d,at:'sales'},'sales',choice),at:'result'};
   const m=Q.model(c,dt),x=Q.forecast(c,m);
   report.forecasts++;
   check(Q.valid(dt)&&m.at==='result'&&!m.pending,'choice failed to reach result '+choice,c);
   const expectedSources=m0.focus==='hold'?['unverified']:['defer','skip'].includes(choice)?[choice]:
    choice==='0'?['same']:choice==='unsure'?['trend','single','missing']:['history','base','single','missing'];
   check(m.sales.choice===choice&&expectedSources.includes(m.sales.source),'choice/proof mismatch '+choice,c);
   // Own record first: the market reference class is used only when fewer than 4 same-direction years exist.
   if(['history','base'].includes(m.sales.source)){
    const own=m.sales.points.filter(p=>p.rate*Number(choice)>0).length;
    check(m.sales.source==='history'?own>=4:own<4&&m.sales.count>=4&&Math.sign(m.sales.rate)===Math.sign(Number(choice)),'reference class rule '+choice,c);
   }
   cnt(report.proof,m.sales.source);
   if(m.sales.rate===null){check(x?.sales===null,'missing data fabricated a forecast',c);continue;}
   if(m.focus==='net'){
    check(x.sales===h.row[1]&&x.op===null&&uk(x.forecastNet,h.row[3]*(1+m.sales.rate/100)**(h.months/12)),'financial net income not tied to answer '+choice,c);
    continue;
   }
   const expected=h.row[1]*(1+m.sales.rate/100)**(h.months/12);
   check(x.sales>=0&&uk(x.sales,expected),'annual/remaining-month projection not tied to applied rate '+choice,c);
   if(m.financial)check(x.op===null,'financial company operating leverage invented',c);
   else if(Q.hasCost(h.row))check(uk(x.op,h.row[2]*expected/h.row[1]),'historical cost ratio not preserved',c);
   if(choice==='0'&&pbr)report.sourceBasedValuation++;
   if(choice==='0'&&!why&&h.kind==='annual'&&h.row[0]===record.dart.year){
    const calc=M.calculate('per',{eps:c.eps*x.sales/m.base[1],multiple:per.multiple});
    check(!calc.error&&calc.value>0,'source-supported PER scenario rejected',c);
    report.sourceBasedValuation++;cnt(report.methodReady,'PER');
   }
  }
  if(pbr)cnt(report.methodReady,'PBR');else cnt(report.methodHeld,'PBR');
  if(why||h.kind!=='annual'||h.row[0]!==record.dart.year)cnt(report.methodHeld,'PER');
  if(['005930','005380','035420','105560','000050','009150','000660'].includes(c.code))report.sample[c.code]={
    company:c.name,end:h.end,monthCount:h.months,basis:h.kind,financial:m0.financial,title:FinoteCompanyEvidence.title(c,2027,true),
    revenue:rev?.rows?.map(x=>[x.name,+x.ratio.toFixed(2)])??null,peers:peers.map(x=>[x.name,x.rank]),perWhy:why,methods:methods.slice(0,2).map(x=>x.id)};
 }
 check(report.matrix.unique===codes.size*16&&codes.size===scenarios.length,'missing or duplicate company/method');
 check(codes.size===2446,'distinct archive incomplete');
 const ss=canon.get('005930'), t=SamsungSimple.baseline(ss,FinoteLatestData.companies.ss);
 check(t.months===15&&t.end==='2026-09-30'&&uk(t.sales,5944634.94),'Samsung same consistent base actual');
 for(const [v,n] of [['zero',0],['up',5],['down',-5],['stop',-100]]){
  const d={answers:{sales:{value:n}},horizon:{receipt:t.receipt,costRate:null,commonRatio:null,shares:null}};
  const x=SamsungSimple.calculateHorizon(t,d);
  check(!x.hold&&uk(x.sales,t.sales*(1+n/100)**1.25),'Samsung custom '+v+' compensation calculation');
 }
 // Change just one assumption at a time, leaving the sales forecast flat.
 const compareSamsung=(costRate,choice)=>{
  const d={...SamsungSimple.initial(),at:'result',methods:[],answers:{sales:{kind:'same',value:0}},
   horizon:{version:SamsungSimple.horizonVersion,receipt:t.receipt,costRate,commonRatio:null,shares:null},
   forecastAnswers:{payout:{choice}}};
  const p=currentProjection(ss,{d});
  const value=id=>valuationPreview(ss,id,p).result.value;
  return {sales:p.r.sales,op:p.r.op,cash:p.model.config.payoutCash,per:value('per'),pbr:value('pbr'),ddm:value('ddm')};
 };
 const recent=compareSamsung(null,'same'),annual=compareSamsung(t.annualCostRate,'same');
 const less=compareSamsung(t.annualCostRate,'less'),more=compareSamsung(t.annualCostRate,'more');
 check(uk(recent.sales,annual.sales)&&recent.op>annual.op&&recent.per>annual.per,'Samsung cost comparison',ss);
 check(less.cash===78400&&annual.cash===98000&&more.cash===117600,'Samsung regular cash dividend',ss);
 check(less.pbr>annual.pbr&&annual.pbr>more.pbr&&less.ddm<annual.ddm&&annual.ddm<more.ddm,'Samsung dividend direction',ss);
 report.samsungComparison={recent,annual,less,more};
 check(H.months('2025-12-31')===24&&uk(H.multiplier(5,24),1.1025)&&H.months('2026-09-30')===15&&uk(H.multiplier(5,15),1.0628858461504855),'forecast horizon compound rates');
 for(const id of FinoteValuationLab.order){
  const m=FinoteValuationLab.categories[id],f={...m.example};
  for(const [field,_,type] of m.fields)if(type==='list')f[field]=M.readList(f[field]);else if(type==='parts')f[field]=M.readParts(f[field]);
  check(Number.isFinite(M.calculate(id,f).value),'scenario works '+id);
  check(!!M.calculate(id,{}).error,'incomplete source rejected '+id);
  check(typeof FinoteValuationJourney.formulas[id]==='string','explanation/model linked '+id);
 }
 check(M.calculate('dcf',{flows:[80,90,100],r:10,g:2,cash:50,debt:200,preferred:20,nci:30,shares:1e7}).value>9800,'DCF enterprise to equity bridge');
 check(M.calculate('per',{eps:-1,multiple:5}).error&&M.calculate('pbr',{bps:0,multiple:2}).error,'nonpositive inputs held');
 check(!FinoteBookValue.result(-100,1.2)&&!FinoteBookValue.result(10,-3),'negative book or multiple held');
 const max=FinoteResearchVisual.plan({company:'검수 회사',headline:'주당 참고값 약 10,000원',sections:[{title:'검수: 전체 자료',rows:new Array(50).fill({text:'충분히 긴 보고서 줄: 광범위한 사업과 가정 및 같은 기준을 표시합니다.',url:'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318001394'})}]});
 check(FinoteBookValue.sectorBenchmark({kind:'PER',multiple:1},'PBR')===null,'incompatible industry data entered PBR');
 check(FinoteBookValue.band()[1].multiple===1,'no-match fallback should be one explicit example');
 report.reportTestPages=max.length;check(max.length>5&&max.flatMap(p=>p.items).filter(i=>i.href).length>=100,'report truncation on repeated sources');
 return report;
};
const res=vm.runInContext('('+String(work)+')()',cx,{filename:'finote-qa-all'});
console.log(JSON.stringify(res,null,2));
if(res.failures.length)process.exitCode=1;

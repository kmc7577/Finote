'use strict';
// node scripts/finote-qa-all.cjs  (no live API, no user browser data)
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..','dist');
const cx=vm.createContext({URL,console});
const init=[
 'shared/engine.js','finance.js','data/latest-data.js','latest.js','estimate.js','forecast-horizon.js','questions.js',
 'simple/samsung.js','data/public-data.js','data/dart-archive.js','data/segment-bulk.js','market-multiples.js','public.js','company-evidence.js',
 'revenue-composition.js','peer-index.js','common-size.js','book-value.js','valuation-math.js','valuation-journey.js','valuation-lab.js',
 'research-visual.js','guided-value.js','scenario-book.js','backup.js'
];
for(const name of init)vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),cx,{filename:name});
const work=()=>{
 const scenarios=pubCompanies(),assets=PUB.dart.companies, Q=FinoteQuestions, H=FinoteForecastHorizon, M=FinoteValuationMath;
 const report={archivedRaw:assets.length,parsedCatalog:scenarios.length,newHistoricAlias:3,forecasts:0,sourceBasedValuation:0,
  sameDateOfficialBps:0,alternateBps:0,bpsHeld:0,perSeedReady:0,perHold:{},financial:0,latestTtm:0,onlyAnnual:0,
  verifiedFiscalDate:0,hypotheticalFiscalDate:0,peerCandidates:0,peerHeld:0,revenuePies:0,revenueFallback:0,sourceProfiles:0,
  proof:{},comparables:{per:0,pbr:0,ecos:0},templateClasses:{},methodReady:{},methodHeld:{},failures:[],sample:{}};
 const cnt=(map,k)=>map[k]=(map[k]||0)+1;
 const check=(pass,msg,c)=>{if(!pass)report.failures.push((c?.code||'site')+' '+msg);};
 const canon=new Map(companies.filter(c=>!c.demo).map(c=>[c.code,c]));
 const codes=new Set(); report.benchmarks={pbr:0,per:0,missingPbrSample:[],sample:{}};
 const uk=(a,b)=>Math.abs(a-b)<=Math.max(1e-6,Math.abs(a)*1e-11);
 for(const record of scenarios){
  const c=canon.get(record.code)||record; codes.add(c.code);
  const d=Q.empty(c),m0=Q.model(c,d),h=m0.horizon;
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
  check(title.startsWith('2027년 말쯤')&&!/EPS|EBIT|원가율/.test(title.slice(title.indexOf(',')+1)),'jargon/year in first question',c);
  const methods=guidedMethods(c,c.id==='ss'?'samsung':'general',{canInput:!why});
  check(methods.length===11&&new Set(methods.map(x=>x.id)).size===11&&methods.filter(x=>x.primary).length===1&&methods.every(x=>x.reason&&x.label),'method cards incomplete',c);
  cnt(report.templateClasses,(m0.financial?'finance':'nonfinance')+'/'+(profile?'products':rev?'audited revenue lines':'source status')+'/'+(rev?'pie':'actual trend'));
  for(const choice of Q.choices){
   const dt={...Q.choose({...d,at:'sales'},'sales',choice),at:'result'};
   const m=Q.model(c,dt),x=Q.forecast(c,m);
   report.forecasts++;
   check(Q.valid(dt)&&m.at==='result'&&!m.pending,'choice failed to reach result '+choice,c);
   check(m.sales.choice===choice&&['empty','same','history','trend','missing','single'].includes(m.sales.source),'choice/proof mismatch '+choice,c);
   cnt(report.proof,m.sales.source);
   if(m.sales.rate===null){check(x?.sales===null,'missing data fabricated a forecast',c);continue;}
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
 check(codes.size===2446,'distinct archive incomplete');
 const ss=canon.get('005930'), t=SamsungSimple.baseline(ss,FinoteLatestData.companies.ss);
 check(t.months===15&&t.end==='2026-09-30'&&uk(t.sales,5944634.94),'Samsung same consistent base actual');
 for(const [v,n] of [['zero',0],['up',5],['down',-5],['stop',-100]]){
  const d={answers:{sales:{value:n}},horizon:{receipt:t.receipt,costRate:null,commonRatio:null,shares:null}};
  const x=SamsungSimple.calculateHorizon(t,d);
  check(!x.hold&&uk(x.sales,t.sales*(1+n/100)**1.25),'Samsung custom '+v+' compensation calculation');
 }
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

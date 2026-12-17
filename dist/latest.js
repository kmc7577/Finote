'use strict';
// Newest filings collected by scripts/collect-latest.cjs into data/latest-data.js.
// The annual rows in finance.js stay the history behind every proposal. A newer 사업보고서
// is appended to them. Until the year's 사업보고서 is filed, the base year of a forecast is an
// estimate built from the quarters filed so far, and every screen that uses it says so.
const FinoteLatest=(()=>{
 const data=typeof FinoteLatestData!=='undefined'?FinoteLatestData:null;
 const keys=['sales','op','net'];
 const ok=n=>Number.isFinite(n);
 // Built-in companies under companies, DART-listed KOSPI companies (ids 'd'+종목코드) under market.
 const info=c=>c&&!c.custom&&!c.demo?data?.companies?.[c.id]||data?.market?.companies?.[c.id]||null:null;
 const period=x=>x.quarter===4?x.year+'년 연간':x.year+'년 '+(x.quarter===1?'1분기':'1~'+x.quarter+'분기');
 const link=rcept=>'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+encodeURIComponent(rcept);
 // A filed 사업보고서 newer than the rows becomes a row. Older or equal years are never rewritten.
 function extend(list){
  for(const c of list||[]){
   const a=info(c)?.annual,last=c.rows?.at(-1)?.[0];
   if(!a||!ok(last)||a.year!==last+1||!keys.every(k=>ok(a.cum[k])))continue;
   c.rows=[...c.rows,[a.year,...keys.map(k=>a.cum[k])]];
   (c.sources||=[]).push([a.year+' 사업보고서 (DART)',link(a.rcept)]);
   c.added=a.year;
  }
 }
 // Base year estimate: the cumulative months plus the last quarter repeated for each quarter
 // not yet reported. It is null once the year's 사업보고서 is in the rows.
 function estimate(c){
  const x=info(c)?.latest,last=c?.rows?.at(-1)?.[0];
  if(!x||x.quarter===4||!x.last||!ok(last)||x.year!==last+1)return null;
  const rest=4-x.quarter;
  const v=k=>ok(x.cum[k])&&ok(x.last[k])?x.cum[k]+x.last[k]*rest:null;
  const row=[x.year,v('sales'),v('op'),v('net')];
  if(!keys.every((k,i)=>ok(row[i+1])))return null;
  const q=x.quarter===1?'1분기':x.quarter+'분기';
  return {year:x.year,row,quarter:x.quarter,rest,report:x.report,filed:x.filed,rcept:x.rcept,
   label:x.year+'년 추정',
   rule:`${period(x)} 실적에 남은 ${rest}개 분기를 ${q}와 같다고 더한 값`};
 }
 const base=c=>c?.estimate?.row||c?.rows?.at(-1);
 // Attach the estimate once at load so every screen reads the same object.
 function attach(list){
  extend(list);
  for(const c of list||[]){const e=estimate(c);if(e)c.estimate=e;else delete c.estimate}
 }
 const rate=(a,b)=>ok(a)&&ok(b)&&b>0?100*(a/b-1):null;
 // Figures for the newest filing next to the same months a year earlier.
 function summary(c){
  const i=info(c);
  if(!i?.latest)return null;
  const x=i.latest,now=x.cum,prev=x.prevCum||{};
  return {period:period(x),report:x.report,filed:x.filed,rcept:x.rcept,link:link(x.rcept),fs:x.fs,
   stale:!!i.stale,built:data.built,
   rows:keys.map(k=>({key:k,now:now[k],prev:prev[k],change:rate(now[k],prev[k])})),
   prelim:(i.prelim||[]).map(p=>({...p,link:link(p.rcept)}))};
 }
 return {data,info,extend,estimate,attach,base,summary,period,link};
})();
if(typeof companies!=='undefined')FinoteLatest.attach(companies);
if(typeof module!=='undefined')module.exports=FinoteLatest;

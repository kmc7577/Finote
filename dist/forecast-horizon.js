'use strict';
const FinoteForecastHorizon=(()=>{
 const TARGET='2027-12-31',year=2027;
 const fiscalMonthEnd=(s)=>{
  const f=String(s??'').match(/^(20\d{2})-(\d\d)-(\d\d)$/);if(!f)return null;
  const [y,m,d]=f.slice(1).map(Number);if(m<1||m>12||d<1||d>new Date(Date.UTC(y,m,0)).getUTCDate())return null;
  return {y,m,d,time:Date.UTC(y,m-1,d),last:d===new Date(Date.UTC(y,m,0)).getUTCDate()};
 };
 function months(start,end=TARGET){
  const s=fiscalMonthEnd(start),t=fiscalMonthEnd(end);if(!s||!t||t.time<=s.time)return null;
  if(s.last&&t.last)return 12*(t.y-s.y)+t.m-s.m;
  return (t.time-s.time)/86400000/365.25*12;
 }
 const splitMap={
 '005380':{end:'2025-12-31',scope:'CFS',total:1862544.72,cost:1520376.36,sga:227489.85,
 url:'https://www.hyundai.com/content/dam/hyundai/ww/en/images/company/investor-relations/financial-Information/report-en/2025/2025-q4-consolidated-audit-report-en.pdf#page=10'}
 };
 function split(c,h){
  const d=splitMap[c?.code??c?.stockCode];
  if(d&&h?.end===d.end&&h.scope===d.scope&&Math.abs(h.row[1]-d.total)<=.02)return {...d};
  const f=typeof FinoteCorporateFacts==='undefined'?null:FinoteCorporateFacts.onHorizon(c,h);
  if(!f||![f.cost,f.sga,f.sales,f.op].every(Number.isFinite)||Math.abs(f.sales/1e8-h.row[1])>.02||Math.abs(f.op/1e8-h.row[2])>.02)return null;
  return {scope:f.scope,end:f.periodEnd,total:f.sales/1e8,cost:f.cost/1e8,sga:f.sga/1e8,url:f.url};
 }
 // KSIC 64–66 also holds operating holding companies (649x: LG, HD현대, CJ…) and fee-service firms such as
 // insurance agencies (66202) and payment processors (661x, except 66121 brokers). Their consolidated revenue is
 // sales of goods and services with an operating cost structure, so they follow the general revenue path.
 // Banks, brokers, trusts, venture/asset managers and pure holding companies whose operating income is mostly
 // dividends or equity-method gains (operating margin of 25% or more) stay on the financial path.
 function operatingBusiness(c,k){
  const r=c?.rows?.at?.(-1);
  if(!Array.isArray(r)||!finite(r[1])||r[1]<=0||!finite(r[2])||r[2]>=r[1]*.25)return false;
  if(/투자|벤처|인베스트먼트|캐피탈|파트너스|자산운용|IB$/.test(c?.name??''))return false;
  return /^649/.test(k)&&!/^6491/.test(k)||/^66202/.test(k)||/^661/.test(k)&&!/^66121/.test(k);
 }
 function financial(c){
  if(typeof traits==='function'&&traits(c).fin)return true;
  const k=String(c?.ksic??'');
  return /^6[4-6]/.test(k)&&!operatingBusiness(c,k);
 }
 const setting={ '005380':'2025-12-31','000020':'2025-12-31' };
 const finite=Number.isFinite;
 const receipt=x=>/^\d{14}$/.test(x??'')?x:null;
 const fsLabel=k=>k==='CFS'?'연결':k==='OFS'?'별도':'범위 확인 필요';
 const checkRow=r=>Array.isArray(r)&&r.length===4&&Number.isInteger(r[0])&&r[0]>=2000&&r[0]<=year&&finite(r[1])&&r[1]>0&&[r[2],r[3]].every(n=>n===null||finite(n));
 const tuple=(y,z)=>[y,z?.sales??null,z?.op??null,z?.net??null];
 function configure(c,info){
  if(!c||!Array.isArray(c.rows))return null;
  const a=info?.annual,l=info?.latest;const x=[a?.cum,l?.prevCum,l?.cum];
  const fields=['sales','op','net'];
  if(a?.quarter===4&&l?.quarter>=1&&l.quarter<=3&&a.year===l.year-1&&a.fs===l.fs&&['CFS','OFS'].includes(l.fs)&&
     a.end===a.year+'-12-31'&&l.end===l.year+'-'+(['','03-31','06-30','09-30'][l.quarter])&&
     x.every(o=>finite(o?.sales)&&o.sales>=0)){
   const row=[l.year,...fields.map(k=>x.every(z=>finite(z?.[k]))?x[0][k]-x[1][k]+x[2][k]:null)];
   const b={kind:'ttm',end:l.end,dateKnown:true,scope:l.fs,target:TARGET,months:months(l.end),row,receipts:[receipt(l.rcept),receipt(a.rcept)].filter(Boolean)};
   if(valid(b))return b;
  }
  const base=c.rows.at(-1);if(!Array.isArray(base)||!checkRow([base[0],base[1],base[2]??null,base[3]??null]))return null;
  const end=(a?.year===base[0]&&a?.end?a.end:null)||(typeof FinoteSegmentBulk!=='undefined'?FinoteSegmentBulk?.closes?.[c.code]:null)||setting[c.code]||null;
  const actual=typeof end==='string'&&end.startsWith(base[0]+'-')&&fiscalMonthEnd(end)?end:null;
  const assumed=base[0]+'-12-31';
  const b={kind:'annual',end:actual||assumed,dateKnown:!!actual,scope:c.dart?.fs??(a?.year===base[0]?a.fs:null),
   target:TARGET,months:months(actual||assumed),row:[base[0],base[1],base[2]??null,base[3]??null],receipts:[receipt(c.dart?.rcept??a?.rcept)].filter(Boolean)};
  return valid(b)?b:null;
 }
 function valid(h){
  return h&&['annual','ttm'].includes(h.kind)&&fiscalMonthEnd(h.end)&&h.target===TARGET&&typeof h.dateKnown==='boolean'&&
   Number.isFinite(h.months)&&h.months>0&&Math.abs(h.months-months(h.end,h.target))<1e-7&&checkRow(h.row)&&h.row[0]===Number(h.end.slice(0,4))&&
   Array.isArray(h.receipts)&&h.receipts.length<=2&&h.receipts.every(receipt)&&(h.scope===null||['CFS','OFS'].includes(h.scope));
 }
 function multiplier(rate,m){return finite(rate)&&rate>=-100&&finite(m)&&m>0?(1+rate/100)**(m/12):null;}
 function reason(h){
  if(!h)return '';
  const fs=fsLabel(h.scope);
  if(h.kind==='ttm')return '최근 4분기 '+fs+' 공시 ('+h.end+'까지). 전년 연간 − 전년 같은 기간 누적 + 올해 누적으로 계산했어요.';
  if(!h.dateKnown)return h.row[0]+'년 '+fs+' 연간 공시. 정확한 결산일이 저장되지 않아 전망 계산에서는 '+h.end+'을 기준으로 놓았어요.';
  return h.row[0]+'년 '+fs+' 연간 공시 ('+h.end+' 기준). 분기의 빈 기간을 추정해 채우지 않았어요.';
 }
 function period(h){return h?(Number.isInteger(h.months)?h.months:h.months.toFixed(1))+'개월':'';}
 return {TARGET,year,months,valid,configure,multiplier,reason,period,fsLabel,financial,split};
})();
if(typeof module!=='undefined')module.exports=FinoteForecastHorizon;

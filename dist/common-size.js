'use strict';
const FinoteCommonSize=(()=>{
 const method='https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/financial-analysis-techniques';
 const cfMethod='https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/analyzing-statements-of-cash-flows-ii';
 const ss='https://images.samsung.com/kdp/ir/financial-info/2026/2026_con_quarter03_all.pdf';
 const nv='https://www.navercorp.com/api/article/download/fb35768c-b7e8-42de-b316-47997bf32590';
 const filings={
  '005930':{date:'2026-09-30',period:'2026년 1~3분기',scale:1e6,scope:'연결',balanceUrl:ss+'#page=6',cashUrl:ss+'#page=11',
   assets:791841881,current:414446231,long:377395650,debt:177730304,equity:614111577,
   revenue:500626123,cash:[243942116,-159519712,-47336733]},
  '035420':{date:'2025-12-31',period:'2025년 연간',scale:1,scope:'연결',balanceUrl:nv+'#page=11',cashUrl:nv+'#page=15',
   assets:41084496327318,current:10928462735839,long:30156033591479,debt:12131482961723,equity:28953013365595,
   revenue:12035007218975,cash:[3095806604677,-743677268012,-524459708761]}
 };
 const finite=n=>Number.isFinite(n);
 const percent=(n,base)=>finite(n)&&finite(base)&&base>0?100*n/base:null;
 const close=(x,y)=>finite(x)&&finite(y)&&Math.abs(x-y)<=Math.max(1,Math.abs(y)*1e-9);
 const consistent=b=>!!b&&b.assets>0&&close(b.current+b.long,b.assets)&&close(b.debt+b.equity,b.assets);
 const company=c=>!c?.custom&&!c?.demo&&!c?.quick&&Object.hasOwn(filings,c?.code??c?.stockCode??'')?filings[c.code??c.stockCode]:null;
 const moneyToEok=(v,scale)=>v*scale/1e8;
 const currencyEqual=(x,v)=>x&&v&&typeof x.currency==='string'&&x.currency===v.currency&&finite(x.value)&&finite(v.value);
 return {method,cfMethod,percent,consistent,company,moneyToEok,currencyEqual};
})();
if(typeof module!=='undefined')module.exports=FinoteCommonSize;

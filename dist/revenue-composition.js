'use strict';
// Monetary source units are declared on each same-period record, never inferred from label.
// Curated records override only the same security code; a fallback chart is actual historical
// company revenue, not an inferred split of sales by industry.
const FinoteRevenueComposition=(()=>{
 const sam='https://images.samsung.com/kdp/ir/financial-info/2026/2026_con_quarter03_all.pdf#page=75';
 const nav='https://www.navercorp.com/api/article/download/fb35768c-b7e8-42de-b316-47997bf32590#page=128';
 const hmc='https://www.hyundai.com/content/dam/hyundai/ww/en/images/company/investor-relations/financial-Information/report-en/2025/2025-q4-consolidated-audit-report-en.pdf#page=94';
 const curated=Object.freeze({
  '005930':{kind:'consolidated-products',period:'2026년 1~3분기',end:'2026-09-30',scope:'연결',receipt:'20261116001482',
   unit:1e6,total:500626123,rows:[['TV·모니터 등',22675828],['스마트폰 등',107084352],['메모리',336314110],['디스플레이 패널',22175854]],
   residual:'공시 표에 별도로 나오지 않은 매출', gross:{rows:[['DX',152731608],['DS',356335814],['SDC',22175854],['하만',12722413]],adjustment:-43339566},
   url:sam,label:'삼성전자 연결 공시 · 주석 27'},
  '005380':{kind:'external',period:'2025년 연간',end:'2025-12-31',scope:'연결',unit:1e6,total:186254472,
   rows:[['자동차',145631818],['금융',30232775],['기타',10389879]],url:hmc,label:'현대자동차 연결감사보고서 · 주석 37'},
  '035420':{kind:'consolidated-services',period:'2025년 연간',end:'2025-12-31',scope:'연결',unit:1e3,total:12035007219,
   rows:[['서치플랫폼',4168935595],['커머스',3688406896],['핀테크',1690684078],['콘텐츠',1899173159],['엔터프라이즈',587807491]],url:nav,label:'NAVER 연결감사보고서 · 서비스별 영업현황'}
 });
 const title='이 회사는 어떻게 돈을 벌까요?';
 const source='https://opendart.fss.or.kr/disclosureinfo/fnltt/xbrlnote/main.do';
 const num=x=>Number.isFinite(x);
 const cleanId=c=>!c?.demo&&!c?.custom&&!c?.quick?String(c?.stockCode??c?.code??''):'';
 const rowValid=([k,v])=>typeof k==='string'&&k.length>0&&k.length<=160&&num(v)&&v>=0;
 const near=(a,b,unit)=>Math.abs(a-b)<=Math.max(unit||0,1,Math.abs(b)*1e-7);
 const kindOK=new Set(['external','consolidated-products','consolidated-services','reported-lines','reported-products','reported-geography','gross','single']);
 function validate(x){
  if(!x||!kindOK.has(x.kind)||!Array.isArray(x.rows)||!x.rows.length||x.rows.length>80||!x.rows.every(z=>Array.isArray(z)&&rowValid(z))||
    !num(x.total)||x.total<=0||![1,1e3,1e6,1e8,1e9].includes(x.unit)||!['연결','별도'].includes(x.scope)||!x.period||
    !/^20\d{2}-\d{2}-\d{2}$/.test(x.end??'')||!/^https:\/\//.test(x.url??'')||new Set(x.rows.map(y=>y[0])).size!==x.rows.length)return null;
  const sum=x.rows.reduce((z,y)=>z+y[1],0), gap=x.total-sum;
  if(x.kind==='gross'){
   if(sum<=0||!num(x.adjustment)||!near(sum+x.adjustment,x.total,1))return null;
  }else if(!(near(sum,x.total,1)||x.residual&&gap>0))return null;
  const extra=x.residual&&!near(sum,x.total,1)?[[x.residual,gap]]:[];
  return {...x,rows:[...x.rows,...extra].map(([k,v])=>({name:k,amount:v*x.unit/1e8,ratio:x.kind==='gross'?null:100*v/x.total})),totalEok:x.total*x.unit/1e8};
 }
 function match(c){
  const code=cleanId(c);if(!/^\d{6}$/.test(code))return null;
  return validate(curated[code]||(typeof FinoteAuditStatements!=='undefined'?FinoteAuditStatements.segments?.[code]:null)||(typeof FinoteSegmentBulk!=='undefined'?FinoteSegmentBulk?.companies?.[code]:null));
 }
 function trend(c){
  if(!c||c.demo||c.custom||c.quick||!Array.isArray(c.rows))return [];
  const a=c.rows.filter(r=>Number.isInteger(r?.[0])&&num(r[1])&&r[1]>=0).slice(-3).map(r=>({name:r[0]+'년',amount:r[1]}));
  return a;
 }
 return {title,source,validate,match,trend,curatedCount:Object.keys(curated).length};
})();
if(typeof module!=='undefined')module.exports=FinoteRevenueComposition;

'use strict';
const FinoteCorporateFacts=(()=>{
 const keys=['parentEquity','equity','cash','nci','cfo','parentNI','assets','liabilities','pretax','tax','dividendParent','da','capexPpe','capexIntangible','receivables','inventory','payables','weightedCommon','cost','gross','sga','op','sales','shares','shareCommon','sharePreferred','debtFloor','debtTotal','leaseTotal'];
 const finite=n=>typeof n==='number'&&Number.isFinite(n);
 const receipt=r=>/^\d{14}$/.test(r??'')?'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+r:null;
 const on=c=>{
  if(!c||c.custom||c.demo||c.quick)return '';
  const x=String(c.stockCode??c.code??'');return /^\d{6}$/.test(x)?x:'';
 };
 function source(c){
  const id=on(c);
  if(!id||typeof FinoteAuditStatements==='undefined')return null;
  const a=FinoteAuditStatements.companies[id];
  if(!a||!a.periodEnd||!['CFS','OFS'].includes(a.scope)||!receipt(a.receipt))return null;
  const z={...a,url:receipt(a.receipt), asOf:a.periodEnd,scopeLabel:a.scope==='CFS'?'연결':'별도'};
  for(const k of keys)if(!finite(z[k]))delete z[k];
  return z;
 }
 function onHorizon(c,h){
  const a=source(c);
  return a&&h?.kind==='annual'&&h.end===a.periodEnd&&h.scope===a.scope&&h.receipts.includes(a.receipt)?a:null;
 }
 function coverage(c){const id=on(c);return id&&typeof FinoteAuditStatements!=='undefined'?FinoteAuditStatements.status[id]??null:null;}
 const toEok=n=>finite(n)?n/1e8:null;
 return {source,onHorizon,coverage,toEok};
})();
if(typeof module!=='undefined')module.exports=FinoteCorporateFacts;

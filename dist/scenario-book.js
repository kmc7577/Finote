'use strict';
const FinoteScenarioBook=(()=>{
 const number=Number.isFinite,nullable=n=>n===null||number(n);
 const same=(a,b)=>!!a&&!!b&&a.base===b.base&&a.focus===b.focus&&JSON.stringify(a.segment??null)===JSON.stringify(b.segment??null)&&JSON.stringify(a.parts??null)===JSON.stringify(b.parts??null)&&JSON.stringify(a.answers)===JSON.stringify(b.answers)&&JSON.stringify(a.edits)===JSON.stringify(b.edits)&&JSON.stringify(a.forecastAnswers??{})===JSON.stringify(b.forecastAnswers??{})&&JSON.stringify(a.valuationInputs??{})===JSON.stringify(b.valuationInputs??{});
 function valid(Q,s){
  const r=s?.result;const h=s?.draft?.horizon;
  return !!r&&/^q-[a-z0-9-]{6,80}$/.test(s.id??'')&&Number.isSafeInteger(s.time)&&s.time>0&&typeof s.previous==='boolean'&&
   Q.valid(s.draft)&&s.draft.at==='result'&&Number.isInteger(r.base)&&r.base>=1990&&r.base<=2200&&
   r.year===(h?2027:r.base+1)&&typeof r.estimated==='boolean'&&(number(r.sales)||r.sales===null&&r.hold===true&&(Q.salesOpen(s.draft)||s.draft.focus==='hold'))&&[r.op,r.growth,r.cost].every(nullable)&&
   (r.receipt===null||/^\d{14}$/.test(r.receipt??''))&&
   (r.forward===undefined||r.forward===null||(['ni','parentNI','eps','book','bps'].every(k=>nullable(r.forward[k]))&&typeof r.forward.assumption==='string'&&r.forward.assumption.length<=1600));
 }
 function oldBasis(Q,c,d){
  if(Q.empty(c).base===d.base)return {c,current:true};
  try{
   const a=JSON.parse(d.base),r=a.filter(x=>x?.[0]!=='e'),e=a.filter(x=>x?.[0]==='e');
   const unit=k=>Array.isArray(k)&&k.length===3&&Number.isInteger(k[0])&&k.slice(1).every(nullable);
   if(!r.length||r.length>25||e.length>1||!r.every(unit)||!e.every(x=>unit(x.slice(1))))return null;
   return {c:{...c,rows:r,estimate:e.length?{row:e[0].slice(1)}:null},current:false};
  }catch{return null;}
 }
 function snapshot(Q,c,d,id,time,previous=false){
  if(!Q.valid(d)||d.at!=='result')return null;
  const p=oldBasis(Q,c,d);if(!p)return null;
  const m=Q.model(p.c,d),actual=Q.forecast(p.c,m),year=Q.baseRow(p.c,d)?.[0];
  const hold=!!actual&&actual.sales===null&&(Q.salesOpen(d)||d.focus==='hold');
  if(m.pending||!number(actual?.sales)&&!hold)return null;
  const receipt=d.horizon?.receipts?.[0]??(p.current?(c.estimate?.rcept??c.dart?.rcept):null);
  const x={id,time,previous,draft:structuredClone(d),result:{base:year,year:m.year,estimated:!d.horizon&&!!p.c.estimate,
   sales:actual.sales,op:actual.op,growth:m.sales.rate,cost:m.cost.rate,...(hold?{hold:true}:{}),receipt:/^\d{14}$/.test(receipt??'')?receipt:null}};
  return valid(Q,x)?x:null;
 }
 return {valid,snapshot,same,oldBasis};
})();
if(typeof module!=='undefined')module.exports=FinoteScenarioBook;

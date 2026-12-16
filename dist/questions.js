'use strict';
// Sales and operating cost are the only independently observable quantities in
// the annual totals. A price opinion or a volume opinion is never itself a rate.
const FinoteQuestions=(()=>{
 const choices=['-2','-1','0','1','2','unsure'];
 // One sales question and one cost question. price, volume and total belong to drafts
 // answered before this change and keep their old screens and results.
 const keys=['sales','cost'];
 const legacyKeys=['price','volume','total'];
 const isLegacy=d=>legacyKeys.some(k=>d.answers[k]!==undefined)&&d.answers.sales===undefined;
 const known=v=>choices.includes(v);
 const median=a=>{
  if(!a.length)return null;
  const s=[...a].sort((x,y)=>x-y),n=s.length;
  return (s[Math.floor((n-1)/2)]+s[Math.floor(n/2)])/2;
 };
 const ratio=r=>100*(1-r[2]/r[1]);
 const hasSales=r=>Number.isFinite(r?.[1])&&r[1]>0;
 const hasCost=r=>hasSales(r)&&Number.isFinite(r[2])&&r[2]<=r[1];
 const round=x=>Math.round(x*100)/100 || 0;
 // The forecast starts from the base row: the year's estimate from filed quarters when there is
 // one (latest.js), otherwise the last annual row. Proposals always come from annual rows.
 const baseRow=c=>c.estimate?.row||c.rows.at(-1);
 function history(rows,metric){
  const points=[];
  for(let i=1;i<rows.length;i++){
   const prev=rows[i-1],r=rows[i],valid=metric==='cost'?hasCost:hasSales;
   if(!valid(r)||!valid(prev)||r[0]!==prev[0]+1)continue;
   const rate=metric==='cost'?ratio(r)-ratio(prev):100*(r[1]/prev[1]-1);
   if(Number.isFinite(rate))points.push({year:r[0],rate:Math.abs(rate)<1e-9?0:rate});
  }
  return points.slice(-5);
 }
 function propose(points,choice){
  if(!known(choice))return {source:'empty',rate:null};
  if(choice==='0')return {source:'same',rate:0};
  const trend=choice==='unsure';
  const sample=points.map(p=>p.rate).filter(n=>trend||n*Number(choice)>0)
    .sort((x,y)=>Math.abs(x)-Math.abs(y));
  if(!sample.length)return {source:'missing',rate:null,count:0};
  if(sample.length===1)return {source:'single',rate:null,count:1,example:round(sample[0])};
  // For an odd sample, leave the middle observation out of both halves.
  const half=Math.floor(sample.length/2);
  const used=trend?sample:Math.abs(Number(choice))===1?sample.slice(0,half):sample.slice(-half);
  return {source:trend?'trend':'history',rate:round(median(used)),count:sample.length};
 }
 function combine(a){
  if(!known(a.price)||!known(a.volume))return null;
  if(a.price==='unsure'&&a.volume==='unsure')return 'unsure';
  if(a.price==='unsure'||a.volume==='unsure'||Number(a.price)*Number(a.volume)<0)return 'ask';
  return Math.abs(+a.price)>Math.abs(+a.volume)?a.price:a.volume;
 }
 const sequence=(c,a,legacy)=>legacy?['price','volume',...(combine(a)==='ask'?['total']:[]),...(hasCost(baseRow(c))?['cost']:[])]:
  ['sales',...(hasCost(baseRow(c))?['cost']:[])];
 // A new base year asks a different question, so a draft made on another base starts over.
 const stamp=c=>JSON.stringify([...c.rows.map(r=>r.slice(0,3)),...(c.estimate?[['e',...c.estimate.row.slice(0,3)]]:[])]);
 const empty=c=>({base:stamp(c),at:'sales',answers:{},edits:{}});
 const draft=(c,saved)=>saved?.base===stamp(c)?saved:empty(c);
 function choose(d,key,value){
  // Old drafts keep answering their old questions; every other draft only takes the two new keys.
  const allowed=isLegacy(d)?['cost',...legacyKeys]:keys;
  if(!allowed.includes(key)||!known(value)||d.answers[key]===value)return d;
  const answers={...d.answers,[key]:value},edits={...d.edits};
  if(key==='price'||key==='volume')delete answers.total;
  delete edits[key==='cost'?'cost':'sales'];
  return {...d,answers,edits};
 }
 function possible(c,metric,x){
  if(!Number.isFinite(x)||Math.abs(x)>1e6||round(x)!==x)return false;
  if(metric==='sales')return x>=-100;
  return metric==='cost'&&hasCost(baseRow(c))&&ratio(baseRow(c))+x>=-1e-9;
 }
 function parseValue(raw){
  let t=String(raw).trim().replace(/^−/,'-');
  return /^[+-]?\d+(?:\.\d{1,2})?$/.test(t)?Number(t):NaN;
 }
 function model(c,d){
  const legacy=isLegacy(d),a=d.answers,seq=sequence(c,a,legacy);
  const combined=legacy?combine(a):a.sales;
  const salesKey=!legacy?'sales':combined==='ask'?'total':'volume';
  function resolve(metric,choice){
   const points=history(c.rows,metric),p=propose(points,choice);
   const override=d.edits[metric];
   const origin={...p,choice,points};
   if(!known(choice))return origin;
   if(override?.type==='manual'&&possible(c,metric,override.value)){
    return {...origin,rate:override.value,source:'manual',original:p};
   }
   if(p.source==='single'&&possible(c,metric,p.example)&&override?.type==='accept'){
    return {...origin,rate:p.example,source:'accepted'};
   }
   if(p.rate!==null&&!possible(c,metric,p.rate))return {...origin,source:'missing',rate:null};
   return origin;
  }
  const sales=resolve('sales',legacy&&combined==='ask'?a.total:combined);
  const cost=resolve('cost',a.cost);
  const pending=seq.find(k=>!known(a[k]));
  const at=seq.includes(d.at)?d.at:d.at==='result'&&!pending?'result':pending||seq[0];
  return {seq,at,salesKey,sales,cost,pending,legacy};
 }
 function forecast(c,m,reset){
  if(m.pending)return null;
  const row=baseRow(c),g=reset==='sales'?0:m.sales.rate,b=reset==='cost'?0:m.cost.rate;
  const out={sales:null,op:null};
  if(g===null||!hasSales(row))return out;
  out.sales=row[1]*(1+g/100);
  if(!hasCost(row)||b===null)return out;
  out.salesEffect=row[2]*g/100;
  out.costEffect=-out.sales*b/100;
  out.op=row[2]+out.salesEffect+out.costEffect;
  if(g===-100)out.op=0;
  return out;
 }
 function valid(d){
  const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
  return obj(d)&&typeof d.base==='string'&&d.base.length<2000&&
   [...keys,...legacyKeys,'result'].includes(d.at)&&obj(d.answers)&&obj(d.edits)&&
   Object.entries(d.answers).every(([k,v])=>[...keys,...legacyKeys].includes(k)&&known(v))&&
   Object.entries(d.edits).every(([k,v])=>['sales','cost'].includes(k)&&obj(v)&&
    (v.type==='accept'||(v.type==='manual'&&Number.isFinite(v.value)&&Math.abs(v.value)<=1e6&&round(v.value)===v.value)));
 }
 return {choices,history,propose,combine,isLegacy,draft,empty,choose,model,possible,parseValue,forecast,valid,hasSales,hasCost,ratio,baseRow};
})();
if(typeof module!=='undefined')module.exports=FinoteQuestions;

'use strict';
// Sales and operating cost are the only independently observable quantities in
// the annual totals. A price opinion or a volume opinion is never itself a rate.
const FinoteQuestions=(()=>{
 const choices=['-2','-1','0','1','2','unsure','defer','skip'];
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
 const H=typeof FinoteForecastHorizon==='undefined'?null:FinoteForecastHorizon;
 const currentHorizon=c=>H?.configure(c,typeof FinoteLatest!=='undefined'?FinoteLatest.info(c):null)??null;
 const baseRow=(c,d=null)=>d?.horizon?.row||c.estimate?.row||c.rows.at(-1);
 const horizonYear=(c,d)=>d?.horizon?H.year:(baseRow(c,d)?.[0]??0)+1;
 function history(rows,metric){
  const points=[];
  for(let i=1;i<rows.length;i++){
   const prev=rows[i-1],r=rows[i],valid=metric==='cost'?hasCost:metric==='net'?z=>Number.isFinite(z?.[3])&&z[3]>0:hasSales;
   if(!valid(r)||!valid(prev)||r[0]!==prev[0]+1)continue;
   const rate=metric==='cost'?ratio(r)-ratio(prev):metric==='net'?100*(r[3]/prev[3]-1):100*(r[1]/prev[1]-1);
   if(Number.isFinite(rate))points.push({year:r[0],rate:Math.abs(rate)<1e-9?0:rate});
  }
  return points.slice(-5);
 }
 // Reference class (outside view): every listed company's annual changes of the same metric in the catalogue.
 // Used when a company's own record has too few same-direction years to tell 'a little' from 'a lot'.
 const OWN_MIN=4, refCache={};
 const catalogue=()=>{
  const all=typeof pubCompanies==='function'?pubCompanies():typeof companies!=='undefined'&&Array.isArray(companies)?companies:[];
  return all.filter(c=>c&&!c.demo&&!c.custom);
 };
 function reference(metric){
  if(refCache[metric])return refCache[metric];
  // Net-income answers are asked only on the financial path, so that class is financial companies.
  const list=catalogue().filter(c=>Array.isArray(c.rows)&&(metric!=='net'||H.financial(c)));
  const rates=[];
  for(const c of list)for(const p of history(c.rows,metric))rates.push(p.rate);
  return refCache[metric]=rates;
 }
 function halves(sample,choice){
  // For an odd sample, leave the middle observation out of both halves.
  const half=Math.floor(sample.length/2);
  return Math.abs(Number(choice))===1?sample.slice(0,half):sample.slice(-half);
 }
 function propose(points,choice,metric){
  if(!known(choice))return {source:'empty',rate:null};
  if(choice==='0')return {source:'same',rate:0};
  if(choice==='defer'||choice==='skip')return {source:choice,rate:null};
  const trend=choice==='unsure';
  const sample=points.filter(p=>trend||p.rate*Number(choice)>0)
    .sort((x,y)=>Math.abs(x.rate)-Math.abs(y.rate));
  if(!trend&&sample.length<OWN_MIN&&metric){
   const ref=reference(metric).filter(r=>r*Number(choice)>0).sort((x,y)=>Math.abs(x)-Math.abs(y));
   if(ref.length>=OWN_MIN){
    const used=halves(ref,choice);
    return {source:'base',rate:round(median(used)),count:ref.length,own:sample.length,companies:metric==='net'?catalogue().filter(c=>H.financial(c)).length:catalogue().length,group:metric==='net'?'financial':'all'};
   }
  }
  if(!sample.length)return {source:'missing',rate:null,count:0};
  if(sample.length===1)return {source:'single',rate:null,count:1,example:round(sample[0].rate),used:sample};
  const used=trend?sample:halves(sample,choice);
  return {source:trend?'trend':'history',rate:round(median(used.map(p=>p.rate))),count:sample.length,used};
 }
 function combine(a){
  if(!known(a.price)||!known(a.volume))return null;
  if(a.price==='unsure'&&a.volume==='unsure')return 'unsure';
  if(a.price==='unsure'||a.volume==='unsure'||Number(a.price)*Number(a.volume)<0)return 'ask';
  return Math.abs(+a.price)>Math.abs(+a.volume)?a.price:a.volume;
 }
 const sequence=(c,a,legacy,h,d)=>d?.parts?d.parts.items.map(([k])=>'seg:'+k):h?['sales']:legacy?['price','volume',...(combine(a)==='ask'?['total']:[]),...(hasCost(baseRow(c))?['cost']:[])]:
  ['sales',...(hasCost(baseRow(c))?['cost']:[])];
 // A new base year asks a different question, so a draft made on another base starts over.
 const stamp=c=>JSON.stringify([...c.rows.map(r=>r.slice(0,3)),...(c.estimate?[['e',...c.estimate.row.slice(0,3)]]:[])]);
 const empty=c=>{
  const horizon=currentHorizon(c);
  const bank=!!horizon&&H.financial(c)&&!(/리츠|\bREIT\b/i.test(c?.name??'')&&/^6[48]/.test(String(c?.ksic??'')));
  const focus=bank?(horizon?.row?.[3]>0?'net':'hold'):undefined; // Korean financials report on a December year (insurers since 2013): an unrecorded date uses the same disclosed 12-31 basis as other firms.
  const parts=horizon&&!focus?partChoices(c,horizon):[];
  return {base:stamp(c),at:'intro',answers:{},edits:{},...(horizon?{horizon}:{}),...(focus?{focus}:{}),
   ...(parts.length?{parts:{end:horizon.end,items:parts.map(x=>[x.key,x.name])}}:{})};
 };
 const draft=(c,saved)=>{
  if(saved?.base!==stamp(c))return empty(c);
  // A draft not yet answered picks up the business questions added since it was opened.
  if(saved?.horizon&&!saved.parts&&!saved.segment&&!saved.focus&&!Object.keys(saved.answers??{}).length&&!Object.keys(saved.edits??{}).length){
   const fresh=empty(c);
   if(fresh.parts&&fresh.horizon.end===saved.horizon.end)return {...saved,parts:fresh.parts,at:saved.at==='sales'?'seg:'+fresh.parts.items[0][0]:saved.at};
  }
  if(saved?.horizon)return saved;
  const d=empty(c);
  if(!d.horizon)return saved;
  // Previous reports stay frozen in the scenario book. Only a draft used by the
  // live simple screen migrates, reusing the user's sales answer and no old cost.
  const {focus,parts,...sameDriver}=d; // Never reinterpret a legacy saved sales answer as profit.
  // A legacy company-wide sales answer stays on the single sales question, never split by business.
  return {...sameDriver,...(parts&&!saved.answers?.sales?{parts}:{}),answers:saved.answers?.sales?{sales:saved.answers.sales}:{},
   edits:saved.edits?.sales?{sales:saved.edits.sales}:{},
   at:saved.at==='result'&&saved.answers?.sales?'result':saved.answers?.sales?'sales':'intro'};
 };
 function choose(d,key,value){
  // Old drafts keep answering their old questions; every other draft only takes the two new keys.
  const allowed=d.parts?partKeys(d):isLegacy(d)?['cost',...legacyKeys]:keys;
  if(!allowed.includes(key)||!known(value)||d.answers[key]===value)return d;
  const answers={...d.answers,[key]:value},edits={...d.edits};
  if(key==='price'||key==='volume')delete answers.total;
  delete edits[isPart(key)?key:key==='cost'?'cost':'sales'];
  return {...d,answers,edits};
 }
 function possible(c,metric,x,d=null){
  if(!Number.isFinite(x)||Math.abs(x)>1e6||round(x)!==x)return false;
  if(metric==='sales')return x>=-100;
  return metric==='cost'&&hasCost(baseRow(c,d))&&ratio(baseRow(c,d))+x>=-1e-9;
 }
 function parseValue(raw){
  let t=String(raw).trim().replace(/^−/,'-');
  return /^[+-]?\d+(?:\.\d{1,2})?$/.test(t)?Number(t):NaN;
 }
 function segmentChoices(c,h){
  if(!h?.dateKnown||!hasSales(h.row)||H.financial(c)||['ss'].includes(c?.id)||typeof FinoteRevenueComposition==='undefined')return [];
  const mix=FinoteRevenueComposition.match(c),scope=h.scope==='CFS'?'연결':h.scope==='OFS'?'별도':null;
  if(!mix||mix.end!==h.end||mix.scope!==scope||!['external','consolidated-products','consolidated-services','reported-lines','reported-products','reported-geography'].includes(mix.kind)||
    Math.abs(mix.totalEok-h.row[1])>Math.max(.03,h.row[1]*1e-6))return [];
  const base=h.row[1];
  return mix.rows.flatMap((rw,i)=>rw.amount>0&&rw.amount<base&&!/공시 표에|전체|조정|금융|기타|보험|은행/.test(rw.name)
   ?[{key:String(i),name:rw.name,base:rw.amount,end:mix.end,scope:mix.scope,url:mix.url,label:mix.label,kind:mix.kind,
     ratio:100*rw.amount/base,period:mix.period}]:[]);
 }
 // One question per disclosed business. Accounting-only rows ("재화의 판매") and rows under 5% of
 // sales are not judgements a beginner can make; they keep their disclosed amount. A company left
 // with fewer than two such businesses keeps the single company-wide sales question.
 const PART_MIN=5;
 const accounting=/^(상품|제품|상제품|재화|용역|서비스)(의)?\s*(매출액?|판매|제공|수익|매출)?$/;
 const isPart=k=>/^seg:\d{1,2}$/.test(k);
 const partKeys=d=>(d?.parts?.items??[]).map(([k])=>'seg:'+k);
 function partChoices(c,h){
  const ask=segmentChoices(c,h).filter(x=>!accounting.test(x.name.trim())&&x.ratio>=PART_MIN);
  return ask.length>=2?ask:[];
 }
 // Stored business list must still match today's disclosure (same row, name and period).
 function partsFor(c,d){
  if(!d?.parts||!d.horizon||d.parts.end!==d.horizon.end)return null;
  const now=partChoices(c,d.horizon);
  const list=d.parts.items.map(([k,name])=>now.find(x=>x.key===k&&x.name===name));
  return list.every(Boolean)?list:null;
 }
 // Switch between the business questions and one company-wide sales question. Both describe the
 // same revenue, so switching clears the other route's sales answers instead of combining them.
 function selectMode(c,d,mode){
  if(!d?.horizon||d.focus)return d;
  const parts=mode==='parts'?partChoices(c,d.horizon):[];
  if(mode==='parts'&&!parts.length||mode==='parts'&&d.parts||mode==='total'&&!d.parts)return d;
  const answers={...d.answers},edits={...d.edits};
  for(const k of [...Object.keys(answers),...Object.keys(edits)])if(k==='sales'||isPart(k)){delete answers[k];delete edits[k];}
  const next={...d,answers,edits};delete next.parts;delete next.segment;
  if(parts.length)next.parts={end:d.horizon.end,items:parts.map(x=>[x.key,x.name])};
  next.at=parts.length?'seg:'+parts[0].key:'sales';
  return next;
 }
 function selectSegment(c,d,key){
  if(!d?.horizon||d.at!=='sales')return d;
  const pick=key===''?null:segmentChoices(c,d.horizon).find(x=>x.key===key);
  if(key!==''&&!pick||d.segment?.key===pick?.key)return d;
  const cloned={...d,answers:{...d.answers},edits:{...d.edits}};
  delete cloned.answers.sales;delete cloned.edits.sales;delete cloned.segment;
  if(pick)cloned.segment={key:pick.key,end:pick.end,name:pick.name};
  return cloned;
 }
 function model(c,d){
  const legacy=isLegacy(d),a=d.answers,horizon=d.horizon??null,seq=sequence(c,a,legacy,horizon,d);
  const combined=legacy?combine(a):a.sales;
  const salesKey=!legacy?'sales':combined==='ask'?'total':'volume';
  const segment=d.segment?segmentChoices(c,horizon).find(p=>p.key===d.segment.key&&p.end===d.segment.end&&p.name===d.segment.name)??null:null;
  const segmentLost=!!d.segment&&!segment;
  function resolve(metric,choice,editKey=metric,own=true){
   const points=metric==='sales'&&(segment||!own)?[]:history(c.rows,metric==='sales'&&d.focus==='net'?'net':metric),p=propose(points,choice,metric==='sales'&&d.focus==='net'?'net':metric);
   const override=d.edits[editKey];
   const origin={...p,choice,points};
   if(!known(choice))return origin;
   if(override?.type==='manual'&&possible(c,metric,override.value,d)){
    return {...origin,rate:override.value,source:'manual',original:p};
   }
   if(p.source==='single'&&possible(c,metric,p.example,d)&&override?.type==='accept'){
    return {...origin,rate:p.example,source:'accepted'};
   }
   if(p.rate!==null&&!possible(c,metric,p.rate,d))return {...origin,source:'missing',rate:null};
   return origin;
  }
  const partList=d.parts?partsFor(c,d):null, partsLost=!!d.parts&&!partList;
  let parts=null,sales;
  if(d.parts){
   // Each business has its own rate. Rows not asked keep their disclosed amount; the
   // company total is the sum, so no business is counted twice.
   const items=(partList??[]).map(x=>({...x,answerKey:'seg:'+x.key,res:resolve('sales',a['seg:'+x.key],'seg:'+x.key,false)}));
   const open=items.some(x=>x.res.rate===null);
   const months=horizon?.months, total=horizon?.row?.[1];
   let forecastTotal=null,rate=null;
   if(!partsLost&&!open&&Number.isFinite(total)&&total>0){
    forecastTotal=total+items.reduce((z,x)=>z+x.base*(H.multiplier(x.res.rate,months)-1),0);
    const f=forecastTotal/total;
    rate=f>0?100*(f**(12/months)-1):-100;
   }
   const asked=items.reduce((z,x)=>z+x.base,0);
   parts={items,open,total:forecastTotal,asked,kept:Number.isFinite(total)?total-asked:null};
   sales={rate,source:partsLost?'unverified':open?'parts-open':'parts',choice:'parts',points:[]};
  }else sales=resolve('sales',legacy&&combined==='ask'?a.total:combined);
  if(d.focus==='hold'||segmentLost){sales.rate=null;sales.source='unverified';}
  const financial=!!horizon&&H.financial(c);
  const base=baseRow(c,d);
  const cost=horizon?{rate:(!financial&&hasCost(base))?0:null,source:!financial&&hasCost(base)?'hold':'missing',points:[],choice:'0'}:resolve('cost',a.cost);
  const pending=seq.find(k=>!known(a[k]));
  const at=d.at==='intro'?'intro':seq.includes(d.at)?d.at:d.at==='result'&&!pending?'result':pending||seq[0];
  return {seq,at,salesKey,sales,cost,pending,legacy,horizon,base,financial,segment,segmentLost,parts,partsLost,focus:d.focus??null,year:horizonYear(c,d)};
 }
 function forecast(c,m,reset){
  if(m.pending)return null;
  const row=m.base??baseRow(c),g=reset==='sales'?0:m.sales.rate,b=reset==='cost'?0:m.cost.rate;
  const out={sales:null,op:null};
  if(m.focus==='hold')return out;
  if(g===null||!hasSales(row))return out;
  const factor=m.horizon?H.multiplier(g,m.horizon.months):1+g/100;
  if(!Number.isFinite(factor))return out;
  if(m.focus==='net')return {sales:row[1],op:null,netGrowth:g,forecastNet:row[3]*factor};
  out.sales=m.parts&&reset!=='sales'?m.parts.total:m.segment?row[1]-m.segment.base+m.segment.base*factor:row[1]*factor;
  if(m.segment)out.segmentBase=m.segment.base;
  if(m.parts&&reset!=='sales')out.parts=m.parts.items.map(x=>({key:x.key,name:x.name,base:x.base,rate:x.res.rate}));
  if(m.financial||!hasCost(row)||b===null)return out;
  out.salesEffect=row[2]*(out.sales/row[1]-1);
  out.costEffect=-out.sales*b/100;
  out.op=row[2]+out.salesEffect+out.costEffect;
  if(g===-100)out.op=0;
  return out;
 }
 function validParts(d){
  const p=d.parts,items=p?.items;
  return !!d.horizon&&!d.focus&&d.segment===undefined&&p&&typeof p==='object'&&Object.keys(p).length===2&&p.end===d.horizon.end&&
   Array.isArray(items)&&items.length>=2&&items.length<=12&&new Set(items.map(x=>x?.[0])).size===items.length&&
   items.every(x=>Array.isArray(x)&&x.length===2&&/^\d{1,2}$/.test(x[0])&&typeof x[1]==='string'&&x[1].length>0&&x[1].length<=160);
 }
 // A sales answer the user left open: the single question, or any business question.
 const salesOpen=d=>d?.parts?partKeys(d).some(k=>['defer','skip'].includes(d.answers?.[k])):['defer','skip'].includes(d?.answers?.sales);
 // The same draft with every sales answer set to 'no change', for before/after comparisons.
 function steady(d){
  const answers={...d.answers},edits={...d.edits};
  for(const k of d.parts?partKeys(d):['sales']){answers[k]='0';delete edits[k];}
  return {...d,answers,edits};
 }
 function valid(d){
  const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
  return obj(d)&&(d.focus===undefined||!!d.horizon&&['net','hold'].includes(d.focus))&&(d.horizon===undefined||(H?.valid(d.horizon)??false))&&(d.segment===undefined||!!d.horizon&&typeof d.segment.key==='string'&&/^\d{1,2}$/.test(d.segment.key)&&d.segment.end===d.horizon.end&&typeof d.segment.name==='string'&&d.segment.name.length<=160)&&
   (d.parts===undefined||validParts(d))&&typeof d.base==='string'&&d.base.length<2000&&(!d.section||['outlook','methods'].includes(d.section))&&(typeof FinoteProjection==='undefined'||(FinoteProjection.valid(d.forecastAnswers)&&FinoteProjection.validControls(d.valuationInputs)))&&
   ([...keys,...legacyKeys,'intro','result'].includes(d.at)||!!d.parts&&partKeys(d).includes(d.at))&&obj(d.answers)&&obj(d.edits)&&
   Object.entries(d.answers).every(([k,v])=>(d.parts?partKeys(d).includes(k):[...keys,...legacyKeys].includes(k))&&known(v))&&
   Object.entries(d.edits).every(([k,v])=>(d.parts?partKeys(d).includes(k):['sales','cost'].includes(k))&&obj(v)&&
    (v.type==='accept'||(v.type==='manual'&&Number.isFinite(v.value)&&Math.abs(v.value)<=1e6&&round(v.value)===v.value)));
 }
 return {choices,history,propose,combine,isLegacy,draft,empty,choose,model,possible,parseValue,forecast,valid,hasSales,hasCost,ratio,baseRow,horizonYear,currentHorizon,segmentChoices,selectSegment,partChoices,selectMode,isPart,partKeys,salesOpen,steady};
})();
if(typeof module!=='undefined')module.exports=FinoteQuestions;

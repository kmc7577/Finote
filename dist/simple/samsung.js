'use strict';
// Money is in 억원, share counts in shares, rates in percentage points.
// References: finance.js Samsung filings, notes 10, 11, 18, 21, 22 and 26. See docs/samsung.md.
const SamsungSimple=(()=>{
 const version='SS-2025/16-v1.1.0';
 function median(a){
  const sorted=[...a].sort((x,y)=>x-y);
  return (sorted[Math.floor((a.length-1)/2)]+sorted[Math.floor(a.length/2)])/2;
 }
 const factor=x=>1+x/100;
 const fixed=Number.isFinite;
 const rate=(a,b)=>100*(a/b-1);
 const sources={
  reporting:'삼성전자 연결 · 2025-12-31 · 주석 10, 11, 18, 21, 22, 26',
  inflation:'한국은행 경제전망 2026-11-26 · 2026년 2.7% (18 `2-3)',
  wage:'18 `2-6 · 물가 2.7% + 2023~25 실질임금 상승 중앙값 0.6%p',
  history:'2023~2025년 연결 실적 중앙값'
 };
 const inflation=2.7,wage=inflation+0.6;
 const neutral={sales:0,driver:50,price:0,volume:0,total:0,material:0,rd:0,other:inflation,g:2,r:null,per:null,pbr:null};
 const methods=['PER','PBR','RIM','directPER','directPBR'];
 // v1.1.0 asks one sales question and, only when sales change, which side drove it.
 // price, volume and total belong to v1.0.1 drafts and stay readable.
 const operations=['sales','driver','material','rd','other'];
 const legacyOps=['price','volume','total'];
 const fields=[...operations,...legacyOps,'r','g','roe','per','pbr'];
 const status=['manual','proposal','same','unsure','skip'];
 const initial=()=>({at:'start',answers:{},methods:['PER'],allocation:null,basis:'normal',memo:''});
 // kind matters only for driver: a preset is a volume share in percent, a typed value is the volume change itself.
 function inputOK(k,x,kind){
  if(!fixed(x)||!Number.isSafeInteger(Math.trunc(x)))return false;
  if(k==='driver')return kind==='manual'?x>-100:x>=0&&x<=100;
  if(['per','pbr','r'].includes(k))return x>0;
  return ['roe','g'].includes(k)||x>=-100;
 }
 function valid(d){
  return !!d&&(!d.edit||['result','forecast'].includes(d.edit))&&typeof d==='object'&&['start',...fields,'forecast','methods','result','report'].includes(d.at)
   &&[null,true,false].includes(d.allocation)&&['normal','next'].includes(d.basis)
   &&typeof d.memo==='string'&&d.memo.length<=3000&&Array.isArray(d.methods)&&d.methods.every(k=>methods.includes(k))
   &&d.answers&&typeof d.answers==='object'&&!Array.isArray(d.answers)
   &&Object.entries(d.answers).every(([k,a])=>fields.includes(k)&&a&&status.includes(a.kind)
    &&(['skip','unsure'].includes(a.kind)?a.value===null:inputOK(k,a.value,a.kind))
    &&typeof a.source==='string'&&a.source.length<=300)
   // A v1.0.1 draft whose opposite-direction answers cannot be split would fail every redraw.
   &&!(isLegacy(d)&&needsTotal(d)&&d.answers.total?.value!=null&&d.answers.price.value<=-100);
 }
 function validStore(s){
  return s&&valid(s.draft)&&Array.isArray(s.saved)&&s.saved.every(x=>x&&valid(x.draft)&&typeof x.version==='string'
   &&typeof x.text==='string'&&Number.isFinite(x.time)&&x.result&&typeof x.result==='object')
   &&(s.open===null||(Number.isInteger(s.open)&&!!s.saved[s.open]));
 }
 function sample(c){
  if(c.id!=='ss'||c.rows.at(-1)[0]!==2025||c.rows.at(-1)[1]!==3336059.38)throw Error('삼성전자 2025년 자료가 필요해요.');
  const [,,op]=c.rows.at(-1);
  // Raw filing amounts in KRW millions, converted once at the boundary.
  const pre=[11006265,37529734,49481471],owner=[14473401,33621363,44260956];
  const equity=[345186142,353233775,391687603,424313255];
  const history=c.rows.slice(-3);
  const nonOp=median(history.map((r,i)=>pre[i]/100-r[2]));
  const tax=median(history.map((r,i)=>1-r[3]*100/pre[i]));
  const parent=median(history.map((r,i)=>owner[i]/100/r[3]));
  const roe=median(owner.map((n,i)=>200*n/(equity[i]+equity[i+1])));
  const cogs=2022355.13,sg=877693.74,materials=1029926.21;
  const pay=(37094712+1798189-9243455-383010)/100;
  const depreciation=(38101542+2243754)/100;
  const staff=(9243455+383010)/100,rd=377403.92,ads=60033.5;
  const amort=(1739289+813976)/100;
  const other=sg-staff-rd-ads-amort;
  const costRatios=history.map((x,i)=>[180388580,186562268,202235513][i]/100/x[1]);
  const remaining=[71979938-8324562-299369-28339724-5213896-1649335-688786,
   81582674-8647408-453164-34998142-5428555-1689079-716646,other*100];
  const changes=a=>a.slice(1).map((x,i)=>rate(x,a[i]));
  const sales=c.rows.at(-1)[1];
  return {sales,op,cogs,sg,materials,pay,depreciation,factory:cogs-materials-pay-depreciation,
   staff,ads,rd,amort,other,nonOp,tax,parent,roe,normal:median(c.rows.map(r=>r[2]/r[1])),
   ordinary:389014.77,preferred:53594.79,parentProfit:442609.56,
   ordinaryShares:5827808935,preferredShares:802371203,ordinaryEquity:null,
   histories:{sales:changes(c.rows.map(x=>x[1])),material:changes(costRatios),
    rd:changes([28339724,34998142,37740392]),other:changes(remaining).map((x,i)=>x-[2.3,2.1][i])}};
 }
 function suggest(f,k,dir){
  const hist=f.histories[k]||f.histories.sales;
  const mag=hist.filter(x=>x*dir>0).map(Math.abs).sort((x,y)=>x-y);
  const mirror=!mag.length;
  if(mirror)mag.push(...hist.filter(x=>x*dir<0).map(Math.abs).sort((x,y)=>x-y));
  if(!mag.length)return null;
  const half=Math.floor(mag.length/2);
  const part=mag.length===1?mag:Math.abs(dir)===1?mag.slice(0,half):mag.slice(-half);
  const v=median(part);
  const value=Math.round(((neutral[k]||0)+Math.sign(dir)*v)*10000)/10000;
  const label=({material:'매출원가율 상대 변화',rd:'연구개발비',other:'물가 차감 후 잔여 판관비'})[k]||'회사 전체 매출 변화';
  const source=label+' '+mag.length+'건'+(mag.length===1?' · 단일 사례':Math.abs(dir)===1?' · 작은 절반':' · 큰 절반')+(mirror?' · 반대 방향에서 추정':'');
  return inputOK(k,value)?{value,kind:'proposal',source}:null;
 }
 function applied(f,d,k){
  const a=d.answers[k],fallback=k==='roe'?f.roe:neutral[k];
  return a?.value??fallback;
 }
 const isLegacy=d=>legacyOps.some(k=>d.answers[k])&&!d.answers.sales&&!d.answers.driver;
 function needsTotal(d){
  const {price:p,volume:q}=d.answers;
  return isLegacy(d)&&p?.kind==='proposal'&&q?.kind==='proposal'&&p.value*q.value<0;
 }
 // With no change in sales the split cannot matter, so the driver question is not asked.
 function needsDriver(d){
  const v=d.answers.sales?.value;
  return !isLegacy(d)&&v!=null&&v!==0&&d.answers.driver?.kind!=='manual';
 }
 function sequence(d){
  if(isLegacy(d))return ['price','volume',...(needsTotal(d)?['total']:[]),'material','rd','other'];
  return ['sales',...(needsDriver(d)?['driver']:[]),'material','rd','other'];
 }
 function valuationSteps(d){
  const has=k=>d.methods.includes(k);
  return [...(has('PER')||has('PBR')||has('RIM')?['g','r','roe']:[]),
   ...(has('directPER')?['per']:[]),...(has('directPBR')?['pbr']:[])];
 }
 function split(p,q,total=null){
  // An explicit pair of independent assumptions never goes through this split.
  if(total===null)return {p,q,rule:'가격과 판매량을 따로 적용'};
  if(p*q>0){
   const each=100*(Math.sqrt(factor(total))-1);
   return {p:each,q:each,rule:'전체 변화율을 곱 기준으로 반씩 배분'};
  }
  if(p<=-100)throw Error('가격이 0이면 판매량을 역산할 수 없어요.');
  return {p,q:rate(factor(total),factor(p)),rule:'가격 유지 · 전체 매출에서 판매량 계산'};
 }
 // Split one sales change G into price p and volume q so that (1+p)(1+q)=1+G.
 // share is the part of the change that comes from volume, in percent.
 function drive(G,share){
  const w=share/100,t=factor(G);
  const rule=share===50?'매출 변화를 가격과 판매량에 반씩 나눠 반영':share===0?'매출 변화를 가격 변화로만 반영':
   share===100?'매출 변화를 판매량 변화로만 반영':'매출 변화의 '+share+'%는 판매량, 나머지는 가격으로 반영';
  return {p:100*(t**(1-w)-1),q:100*(t**w-1),rule};
 }
 // Price and volume typed separately: volume is the typed change and price is what is left of the sales change.
 function fromVolume(G,q){
  return {p:100*(factor(G)/factor(q)-1),q,rule:'가격과 판매량을 따로 정한 값'};
 }
 function operating(f,{p,q,material,rd,other}){
  const sales=f.sales*factor(p)*factor(q);
  const cost=f.materials*factor(material)*factor(q)+f.pay*factor(wage)+f.depreciation+f.factory*factor(inflation);
  const selling=f.rd*factor(rd)+f.ads+f.staff*factor(wage)+f.amort+f.other*factor(other);
  return {sales,cost,selling,op:sales-cost-selling};
 }
 function earnings(f,op,allocate){
  const pretax=op+f.nonOp;
  const net=pretax>0?pretax*(1-f.tax):pretax===0?0:null;
  const parent=net===null?null:net*f.parent;
  const eligible=allocate===true&&parent!==null&&f.parentProfit>0&&f.ordinary>0&&f.preferred>=0&&
   Math.abs(f.ordinary+f.preferred-f.parentProfit)<1e-6&&f.ordinaryShares>0&&f.preferredShares>0;
  const common=eligible?parent*f.ordinary/f.parentProfit:null;
  return {pretax,net,parent,common,eps:eligible?common*1e8/f.ordinaryShares:null};
 }
 function value(method,{eps,bps,r,g,roe,per,pbr}){
  const hold=reason=>({won:null,reason});
  const direct=method.startsWith('direct');
  if(!direct){
   if(!fixed(r))return hold('바라는 수익률을 선택해 주세요.');
   if(!fixed(g)||!fixed(roe))return hold('장기 성장률과 자본 수익률이 필요해요.');
   if(r-g<2-1e-10)return hold('바라는 수익률이 성장률보다 2%p 이상 높아야 해요.');
   if(roe<=g||roe<=0)return hold('자본 수익률이 양수이고 성장률보다 높아야 해요.');
  }
  if(!method.endsWith('PER')&&!(bps>0))return hold('보통주에 귀속되는 순자산 배분 근거가 없거나 순자산이 양수가 아니에요.');
  if(!method.endsWith('PBR')&&!fixed(eps))return hold('보통주 귀속 이익과 주식 수 기준을 확인해 주세요.');
  if(method.endsWith('PER')&&eps<=0)return hold('한 주당 이익이 양수일 때만 계산해요.');
  const R=r/100,G=g/100,E=roe/100;
  let multiple=null,raw;
  if(method==='RIM'){
   const next=bps+eps*G/E;
   raw=bps+((eps-R*bps)+(E-R)*next/(R-G))/(1+R);
  }else{
   const income=method.endsWith('PER');
   multiple=direct?(income?per:pbr):income?(1-G/E)/(R-G):(E-G)/(R-G);
   if(!(multiple>0))return hold('직접 정한 양수 배수가 필요해요.');
   raw=(income?eps:bps)*multiple;
  }
  return fixed(raw)?{won:Math.round(raw),multiple}:hold('계산 범위를 확인해 주세요.');
 }
 function evaluate(method,a){
  const v=value(method,a);
  if(v.won===null)return v;
  if(method.startsWith('direct')){
   // Explain a chosen multiple only when shared assumptions have been answered.
   if(!fixed(a.r)||!(a.roe>0))return v;
   const E=a.roe/100,R=a.r/100;
   const m=v.multiple,den=method==='directPER'?1/E-m:1-m;
   if(Math.abs(den)<1e-10)return v;
   const implied=100*((method==='directPER'?1:E)-m*R)/den;
   const check=value(method.slice(6),{...a,g:implied});
   if(fixed(implied)&&implied>=-100&&check.won!==null&&Math.abs(check.multiple-m)<1e-7)v.implied=implied;
   return v;
  }
  const grid=[];
  for(const r of [a.r-1,a.r,a.r+1])for(const g of [a.g-1,a.g,a.g+1]){
   const x=value(method,{...a,r,g});
   if(x.won!==null)grid.push(x.won);
  }
  return {...v,low:Math.min(...grid),high:Math.max(...grid),excluded:9-grid.length};
 }
 function legacyParts(d,used){
  const {price,volume}=d.answers;
  const shared=price?.kind==='proposal'&&volume?.kind==='proposal';
  const opposed=needsTotal(d);
  const total=opposed&&d.answers.total?.value!=null?used.total:
   shared&&used.price*used.volume>0?(Math.abs(used.price)>Math.abs(used.volume)?used.price:used.volume):null;
  return split(used.price,used.volume,total);
 }
 // parts overrides the split of price and volume, for what-if checks that keep one side fixed.
 function calculate(f,d,parts=null){
  const used=Object.fromEntries(fields.map(k=>[k,applied(f,d,k)]));
  const typed=d.answers.driver?.kind==='manual'&&!isLegacy(d);
  parts??=isLegacy(d)?legacyParts(d,used):typed?fromVolume(used.sales,used.driver):drive(used.sales,used.driver);
  const o=operating(f,{...used,...parts});
  const next=earnings(f,o.op,d.allocation);
  const normal=earnings(f,o.sales*f.normal,d.allocation);
  const bps=f.ordinaryEquity>0&&f.ordinaryShares>0?f.ordinaryEquity*1e8/f.ordinaryShares:null;
  const values={};
  for(const m of d.methods){
   const eps=m.endsWith('PER')&&d.basis==='normal'?normal.eps:next.eps;
   values[m]=evaluate(m,{...used,r:valuationSteps(d).includes('r')?used.r:null,eps,bps});
   if(m.endsWith('PER')&&eps===null&&d.allocation&&(d.basis==='normal'?normal:next).net===null)
    values[m].reason='세전 적자에 적용할 세금 근거가 없어요. 보통 해 이익을 확인해 주세요.';
  }
  const effects=[
   ['판매 가격',f.sales*parts.p/100*factor(parts.q)],
   ['판매량',(f.sales-f.materials)*parts.q/100],
   ['개당 재료값',-f.materials*used.material/100*factor(parts.q)],
   ['연구개발비',-f.rd*used.rd/100],
   ['그 밖의 비용',-f.other*used.other/100],
   ['앱 기본값 · 인건비와 공장 경비',-(f.pay+f.staff)*wage/100-f.factory*inflation/100]
  ].sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
  return {...o,...next,normal,bps,parts,used,values,effects};
 }
 return {version,sources,methods,fields,initial,valid,validStore,sample,suggest,inputOK,sequence,valuationSteps,
  split,drive,fromVolume,operating,earnings,value,evaluate,calculate,applied,needsTotal,needsDriver,isLegacy};
})();
if(typeof module!=='undefined')module.exports=SamsungSimple;

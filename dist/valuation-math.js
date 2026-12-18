'use strict';
// Finote independent scenario calculations. All company-level monetary amounts are
// KRW 100 million; years are annual; per-share values are KRW, and rates are percentages.
// No fabricated market data or provider calls are used.
const FinoteValuationMath=(()=>{
 const E=1e8;
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 const positive=x=>finite(x)&&x>0;
 const stock=x=>Number.isSafeInteger(x)&&x>0;
 const rates=(r,g)=>positive(r)&&r<=100&&finite(g)&&g>-100&&r-g>=2;
 const adequate=a=>Array.isArray(a)&&a.length>=1&&a.length<=15&&a.every(finite);
 const no=x=>({error:x});
 const ok=(value,unit,steps,warnings=[])=>finite(value)?{value,unit,steps,warnings}:no('계산 결과가 허용 범위를 벗어나요.');
 const won=(equity,shares)=>stock(shares)?E*equity/shares:null;
 const bridgeReason='보통주 수와 현금·채무·다른 주주의 몫을 확인해 주세요. 각 항목이 없다는 것을 확인한 경우에만 0을 써요.';
 const rateReason='할인율이 0보다 크고 장기 성장률보다 2%p 이상 높아야 해요. 추정 숫자가 지나치게 민감해지는 경우를 피하는 Finote의 규칙이에요.';
 const equityReason='보통주에 돌아가는 값이 0 이하여서 양의 주당가치는 표시하지 않아요.';
 const cap=x=>finite(x)&&Math.abs(x)<=1e12;
 function bridge(enterprise,z){
  if(!stock(z.shares)||![z.cash,z.debt,z.preferred,z.nci].every(x=>cap(x)&&x>=0))return null;
  const adj=z.cash-z.debt-z.preferred-z.nci;
  return {equity:enterprise+adj,adjustment:adj,won:won(enterprise+adj,z.shares)};
 }
 function timeline(count,months){
  if(!months)return Array.from({length:count},(_,i)=>i+1);
  if(!Array.isArray(months)||months.length!==count||months.at(-1)!==12||
    months.some((v,i)=>!Number.isInteger(v)||v<1||v>12||(i&&v!==12)))return null;
  return months.map((_,i)=>months[0]/12+i);
 }
 const mismatch='전망 기간과 입력한 값의 개수가 맞지 않아요. 기간별로 한 개씩 입력해 주세요.';
 function discYear(values,r,t){return values.reduce((s,x,i)=>s+x/(1+r)**t[i],0);}
 function perpetuity(last,r,g){return last*(1+g)/(r-g);}
 function discounted(c,z,mode){
  if(!adequate(z.flows))return no('기간 순서대로 1~15년 예상 값을 넣어 주세요. 0인 해도 직접 적어 주세요.');
  if(!rates(z.r,z.g))return no(rateReason);
  const r=z.r/100,g=z.g/100,n=z.flows.length;
  // After the forecast years, growth g needs reinvestment of g/return; with return on new capital equal
  // to the discount rate the steady cash flow is earnings × (1 − g/r). At g = 0 nothing is reinvested,
  // so the growth-year investment in the last forecast year is not carried forever.
  const steady=Number.isFinite(z.steady)?z.steady*(1-(r>0?g/r:0)):null;
  const last=steady??z.flows.at(-1);
  if(last<=0)return no('마지막 해에 지속 가능한 양의 현금흐름이 없어서 영구가치를 계산하지 않아요.');
  const t=timeline(n,z.periods);if(!t)return no(mismatch);
  const pv=discYear(z.flows,r,t), terminal=perpetuity(last,r,g)/(1+r)**t.at(-1), value=pv+terminal;
  return {pv,terminal,value,n,terminalBase:last};
 }
 function ffoComponents(q={}){
  if(q.sameBasis!==true||!stock(q.shares)||![q.net,q.dep,q.gain,q.adjust].every(cap)||q.dep<0)
   return no('같은 12개월·보통주 귀속 기준의 이익, 부동산 조정과 가중평균 주식 수가 모두 필요해요.');
  const total=q.net+q.dep-q.gain+q.adjust;
  if(!positive(total))return no('이 가정의 운영이익은 0 이하라 양의 주가 배수를 적용하지 않아요.');
  return {value:won(total,q.shares),total,unit:'원'};
 }
 function priceMultiple(metric,multiple,what){
  if(!positive(metric)||!positive(multiple)||multiple>1000)return no(what+'와 적용 배수는 확인된 양수로 입력해 주세요.');
  return ok(metric*multiple,'원',[['주당 기준',metric,'원'],['입력한 배수',multiple,'배']]);
 }
 function calculate(kind,z={}){
  if(kind==='per')return priceMultiple(z.eps,z.multiple,'예상 보통주 EPS');
  if(kind==='per-normal'){
   if(!adequate(z.earnings)||z.earnings.length<3||!stock(z.shares))return no('비교 가능한 연간 보통주 이익 3개 이상과 유통 보통주 수를 확인해 주세요.');
   const a=[...z.earnings].sort((x,y)=>x-y),j=Math.floor(a.length/2),m=a.length%2?a[j]:(a[j-1]+a[j])/2;
   const e=won(m,z.shares),calc=priceMultiple(e,z.multiple,'정상화한 보통주 EPS');
   return calc.error?calc:{...calc,steps:[['보통주 귀속 이익 중앙값',m,'억 원'],...calc.steps],warnings:['정상화 구간이 업황 한 사이클을 대표하는지 확인하세요. 현재 주식 수가 같은 수준이라는 가정이에요.']};
  }
  if(kind==='peg'){
   if(!positive(z.multiple)||!positive(z.growth))return no('양수인 PER과 EPS 성장률(%)이 필요해요.');
   return ok(z.multiple/z.growth,'비율',[['PER',z.multiple,'배'],['EPS 성장률',z.growth,'%']],['PEG는 주당 가격이 아니라 이익 성장 대비 배수의 정도예요.']);
  }
  if(kind==='pffo')return priceMultiple(z.ffo,z.multiple,'보통주 1주에 귀속되는 동일 정의의 FFO');
  if(kind==='pbr')return priceMultiple(z.bps,z.multiple,'보통주 주당 순자산');
  if(['ev-ebitda','ev-ebit','ev-sales','psr'].includes(kind)){
   if(!positive(z.base)||!positive(z.multiple)||z.multiple>1000)return no('회사의 적용 지표와 같은 정의의 비교 배수를 양수로 넣어 주세요.');
   const v=z.base*z.multiple;
   if(kind==='psr'){
    if(!stock(z.shares))return no('기말 유통 보통주 수가 필요해요.');
    return ok(won(v,z.shares),'원',[['기업 매출',z.base,'억 원'],['보통주 지분가치',v,'억 원']],
      ['PSR은 보통주 지분가치 배수예요. 순부채를 다시 빼지 않아요. 비교회사 자본구조 차이를 확인하세요.']);
   }
   const b=bridge(v,z);if(!b)return no(bridgeReason);
   if(!(b.equity>0))return no(equityReason);
   return ok(b.won,'원',[['영업기업 가치',v,'억 원'],['보통주로 바꾸는 순조정',b.adjustment,'억 원'],['보통주 지분가치',b.equity,'억 원']]);
  }
  if(kind==='dcf'||kind==='fcfe'){
   const f=discounted(null,z,kind);
   if(f.error)return f;
   const components=[['예상 기간의 현재가치',f.pv,'억 원'],['이후 기간의 현재가치',f.terminal,'억 원']];
   if(f.value>0)components.push(['이후 기간의 현재가치 비중',100*f.terminal/f.value,'%']);
   if(kind==='dcf'){
    const b=bridge(f.value,z);
    if(!b)return no(bridgeReason);if(!(b.equity>0))return no(equityReason);
    return ok(b.won,'원',[...components,['영업기업 가치',f.value,'억 원'],['보통주 몫',b.equity,'억 원']],['FCFF를 기업 할인율(WACC)로 할인했어요.']);
   }
   if(!stock(z.shares))return no('유통 보통주 수를 확인해 주세요.');
   if(!(f.value>0))return no(equityReason);
   return ok(won(f.value,z.shares),'원',[...components,['보통주 지분가치',f.value,'억 원']],['보통주 현금흐름을 요구수익률로 할인했어요. 순부채를 다시 빼지 않아요.']);
  }
  if(kind==='reverse-dcf'){
   if(!adequate(z.flows)||z.flows.at(-1)<=0||!positive(z.r)||z.r>100||!positive(z.sharePrice))return no('양의 마지막 현금흐름, 검토할 주당 가치, 기업 할인율을 확인해 주세요.');
   const b=bridge(0,z);if(!b)return no(bridgeReason);
   const t=timeline(z.flows.length,z.periods);if(!t)return no(mismatch);
   const r=z.r/100,equity=z.sharePrice*z.shares/E,v=equity-b.adjustment,pv=discYear(z.flows,r,t);
   const horizon=t.at(-1),remaining=v-pv,tail=remaining*(1+r)**horizon,f=z.flows.at(-1);
   if(!(tail>0))return no('입력한 가치에서 예상 기간 현금을 빼면 양의 영구가치를 역산할 수 없어요.');
   const g=(tail*r-f)/(tail+f)*100;
   if(!rates(z.r,g))return no(rateReason);
   return {...ok(g,'%',[['계산에 쓰인 기업가치',v,'억 원'],['예상 기간 현재가치',pv,'억 원']],['가격을 제시하는 계산이 아니라 주어진 가치를 설명하는 장기 성장률이에요.']),
    trail:{equity,enterprise:v,pv,remaining,tail,horizon,lastFlow:f,
     flows:z.flows.map((flow,i)=>({time:t[i],flow,pv:flow/(1+r)**t[i]}))}};
  }
  if(kind==='rim'){
   if(!positive(z.bps)||!adequate(z.epsList)||!adequate(z.dpsList)||z.epsList.length!==z.dpsList.length||
      z.dpsList.some(d=>d<0)||!z.clean)return no('양의 기초 BPS와 같은 기간의 보통주 이익·배당, 주식 수·그 밖의 자본 변동이 없다는 가정을 확인해 주세요.');
   if(!rates(z.r,z.g))return no(rateReason);
   const t=timeline(z.epsList.length,z.periods);if(!t)return no(mismatch);
   const r=z.r/100,g=z.g/100;let b=z.bps;const flows=[],rows=[];
   for(let i=0;i<z.epsList.length;i++){
    if(!(b>0))return no('예측 중 기초 순자산이 0 이하라 이 시나리오에는 초과이익 모형을 적용하지 않아요.');
    const time=t[i],months=z.periods?.[i]??12,rate=(1+r)**(time-(t[i-1]??0))-1;
    const opening=b,eps=z.epsList[i],dps=z.dpsList[i],residual=eps-rate*opening;
    flows.push(residual);b+=eps-dps;
    rows.push({time,months,rate,opening,eps,dps,residual,pv:residual/(1+r)**time,closing:b});
   }
   if(!(b>0))return no('마지막 보통주 순자산이 양수여야 해요.');
   const present=discYear(flows,r,t),horizon=t.at(-1),last=flows.at(-1),tailAt=perpetuity(last,r,g),tail=tailAt/(1+r)**horizon,v=z.bps+present+tail;
   if(!(v>0))return no(equityReason);
   return {...ok(v,'원',[['기초 보통주 BPS',z.bps,'원'],['예상 기간 초과이익 현재가치',present,'원'],['이후 초과이익 현재가치',tail,'원'],['마지막 예상 BPS',b,'원']]),
    trail:{rows,present,last,horizon,tailAt,tail}};
  }
  if(kind==='ddm'){
   if(!adequate(z.dividends)||z.dividends.some(n=>n<0))return no('같은 종류 보통주에 대해 예상한 주당배당을 순서대로 적어 주세요.');
   const sustainable=z.termBase??z.dividends.at(-1);
   if(!positive(sustainable)||!cap(sustainable))return no('일회성 배당을 뺀 뒤 오랫동안 유지할 경상 주당배당을 양수로 넣어 주세요.');
   if(!rates(z.r,z.g))return no(rateReason);
   const t=timeline(z.dividends.length,z.periods);if(!t)return no(mismatch);
   const r=z.r/100,g=z.g/100,pv=discYear(z.dividends,r,t),tail=perpetuity(sustainable,r,g)/(1+r)**t.at(-1);
   return ok(pv+tail,'원',[['예상 기간 배당 현재가치',pv,'원'],['이후 기간의 경상 배당 기준',sustainable,'원'],['이후 배당 현재가치',tail,'원']]);
  }
  if(kind==='sotp'||kind==='nav'){
   const rows=z.parts;
   if(kind==='sotp'&&(!rows||rows.length<2))return no('둘 이상의 사업에 각각 적용할 배수 또는 지분가치가 필요해요.');
   if(!Array.isArray(rows)||!rows.length||rows.length>20||!stock(z.shares)||!cap(z.parentDebt)||z.parentDebt<0||
      !cap(z.parentClaims)||z.parentClaims<0||rows.some(x=>!x?.name||!cap(x.value)||x.value<0||!finite(x.share)||x.share<=0||x.share>100)||
      new Set(rows.map(x=>x.name.toLowerCase())).size!==rows.length)return no('중복 없는 항목·가치·보유 비율, 차감할 빚·청구권과 유통 보통주 수를 확인해 주세요.');
   const total=rows.reduce((n,row)=>n+row.value*row.share/100,0),v=total-z.parentDebt-z.parentClaims;
   if(!(v>0))return no(equityReason);
   return ok(won(v,z.shares),'원',[...rows.map(x=>[x.name+' 귀속분',x.value*x.share/100,'억 원']),['귀속 합계',total,'억 원'],['보통주 몫',v,'억 원']],
    [kind==='sotp'?'사업별 지분가치는 자회사 빚을 이미 반영해요. 여기서는 본사 수준의 빚만 빼요.':'각 자산의 평가 범위와 날짜를 통일하고 자산·부채를 중복 반영하지 않아요.']);
  }
  return no('이 계산 방법을 찾을 수 없어요.');
 }
 const readNum=(x)=>typeof x==='string'&&x.trim()!==''&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x.trim())?Number(x):null;
 function readList(s){
  const a=String(s??'').trim().split(/[\s,;]+/);
  const n=a.map(readNum);
  return n.length>0&&n.every(cap)?n:null;
 }
 function readParts(s){
  const a=String(s??'').trim().split(/\r?\n/).filter(x=>x.trim()).map(row=>{
   const cols=row.split('|').map(s=>s.trim());if(cols.length!==3)return null;
   if(cols[0].length>60)return null;
   return {name:cols[0],value:readNum(cols[1]),share:readNum(cols[2])};
  });
  return a.every(Boolean)?a:null;
 }
 return {calculate,timeline,readNum,readList,readParts,bridge,rates,ffoComponents};
})();
if(typeof module!=='undefined')module.exports=FinoteValuationMath;

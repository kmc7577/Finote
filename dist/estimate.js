
'use strict';
// Private, dated examples only. Replace benchmark data with licensed feeds before public release.
// Aswath Damodaran, NYU Stern, January 2026. US sector tables: Forward PE and Net Margin.
// "count" is the full sector sample, not the number of positive forward estimates.
const referenceData=[
 ['semi','반도체','Semiconductor',66,37.29,30.45],
 ['equip','반도체 장비','Semiconductor Equip',31,41.58,21.32],
 ['elec','일반 전자','Electronics (General)',114,29.61,6.47],
 ['web','인터넷 소프트웨어','Software (Internet)',29,64.81,-.93],
 ['soft','시스템·응용 소프트웨어','Software (System & Application)',309,34.13,25.49],
 ['game','게임 소프트웨어','Software (Entertainment)',77,18.52,29.93],
 ['pharma','제약','Drugs (Pharmaceutical)',228,24.19,18.54],
 ['bio','바이오의약품','Drugs (Biotechnology)',496,63.76,-5],
 ['med','헬스케어 제품','Healthcare Products',204,42.33,9.61],
 ['auto','자동차·트럭','Auto & Truck',33,49.04,1.29],
 ['food','가공식품','Food Processing',78,17.23,2.82],
 ['retail','종합 소매','Retail (General)',23,23.97,5.61]
].map(([key,name,industry,count,pe,net])=>({key,name:'미국 '+name,industry,count,pe,net,date:'2026.01'}));
const sectorFor=c=>({ss:'semi',sk:'semi',nv:'web'}[c.id]||referenceData.find(x=>c.industry&&x.name.slice(3)===c.industry)?.key||'');
const getRef=s=>s.sector==='own'?s.own:referenceData.find(r=>r.key===s.sector);
const roundTo=(n,d=2)=>Number(n.toFixed(d));
function newEstimate(c){
 const r=c.rows.at(-1);
 return {sector:sectorFor(c),own:null,mode:'growth',eps:c.eps??'',g:0,sales:0,margin:c.quick?0:roundTo(netMargin(r),4),direct:c.eps>0?c.eps:'',pe:15,quote:'',example:true};
}
const allowed=(v,from,to)=>typeof v==='number'&&Number.isFinite(v)&&v>=from&&v<=to;
function projection(c,s){
 const r=c.rows.at(-1),ref=getRef(s),base=netMargin(r);
 let projected,rev,net;
 if(s.mode==='direct'){
  if(!allowed(s.direct,.01,1e9))return {error:'예상 EPS를 0원보다 큰 숫자로 입력해 주세요. 적자 기업에는 PER을 적용할 수 없어요.'};
  projected=s.direct;
 }else{
  if(!allowed(s.eps,.01,1e9))return {error:'기준 EPS가 양수여야 해요. 흑자 전환을 가정하면 ‘예상 EPS’에서 직접 입력하세요.'};
  if(s.mode==='growth'){
   if(!allowed(s.g,-99,5000))return {error:'EPS 성장률은 −99%에서 5,000% 사이로 입력해 주세요.'};
   projected=s.eps*(1+s.g/100)
  }else{
   if(c.quick)return {error:'간편 계산에서는 매출을 추정할 수 없어요. 기업 추가에서 재무제표로 등록하세요.'};
   if(base<=0)return {error:'기준 연도에 순손실이 있으면 이 방식으로 EPS를 추정하기 어려워요. 예상 EPS를 직접 입력하세요.'};
   if(!allowed(s.sales,-99,5000))return {error:'매출 성장률을 −99%에서 5,000% 사이로 입력해 주세요.'};
   if(!allowed(s.margin,.0001,100))return {error:'순이익률이 0% 이하이면 PER을 적용할 수 없어요. 양수인 순이익률을 100% 이내로 입력하세요.'};
   rev=r[1]*(1+s.sales/100);net=rev*s.margin/100;
   projected=s.eps*(net/r[3]);
  }
 }
 if(!allowed(s.pe,.01,500))return {error:'적용 PER을 0.01~500배 범위에서 입력해 주세요.'};
 if(s.quote!==''&&!allowed(s.quote,.01,1e10))return {error:'비교 주가를 양수로 입력하거나 비워 두세요.'};
 if(projected>1e11)return {error:'산출된 EPS가 너무 커요. 순이익률과 입력 단위를 확인해 주세요.'};
 const p=price(projected,0,s.pe);
 if(p<1)return {error:'계산 결과가 1원 미만이에요. EPS와 PER 단위를 확인해 주세요.'};
 const refPrice=ref?price(projected,0,ref.pe):null;
 return {p,refPrice,projected,rev,net,delta:s.quote!==''?growth(p,s.quote):null,req:s.quote!==''?s.quote/s.pe:null};
}
function makeReference(name,values,date){
 const xs=values.split(/[\s,;，]+/).filter(Boolean);
 if(!xs.length||xs.length>50||xs.some(x=>!/^\d+(?:\.\d{1,4})?$/.test(x)||!allowed(Number(x),.01,500)))throw new Error('양수인 PER을 0.01~500배 범위에서 최대 50개까지 넣어 주세요. 소수점은 4자리까지 지원해요.');
 if(!name.trim())throw new Error('업종이나 비교군 이름을 입력해 주세요.');
 const nums=xs.map(Number);
 return {key:'own',name:name.trim(),count:nums.length,values:nums,pe:roundTo(nums.reduce((a,b)=>a+b,0)/nums.length),date:date||'기준일 미입력',net:null}
}
// This deliberately narrow parser ignores no stray numbers. It never sends text to a model.
function readAssumptions(text,source){
 const s={...source},original=text.trim();
 if(!original)throw new Error('가정을 입력하거나 아래 예시를 선택해 주세요.');
 let line=original.toLowerCase().replaceAll('−','-').replaceAll('％','%').replaceAll('퍼센트','%').replace(/(\d),(?=\d{3}(?:[,\s원]|$))/g,'$1').replace(/[\s,·?？!]/g,'');
 const touched=new Set(),seq=[];
 function put(k,v){
  if(touched.has(k))throw new Error('한 번에 같은 항목의 값을 두 개 넣을 수 없어요.');
  touched.add(k);s[k]=v;seq.push(k);
 }
 function take(re,fn){line=line.replace(re,(_,num,dir)=>{fn(Number(num),dir);return ' '})}
 const down=['하락','감소','하향','줄면','줄어','내리면','줄고','떨어','줄었','축소','둔화','후퇴'];
 const signedBy=(n,dir)=>down.includes(dir)?-Math.abs(n):n;
 const ref=getRef(s);
 if(/(?:업종|산업|비교군|피어)(?:별)?(?:평균|기준)/.test(line)){
  if(!ref)throw new Error('먼저 비교할 업종이나 비교군을 정해 주세요.');
  let m=line.match(/(?:업종|산업|비교군|피어)(?:별)?(?:평균|기준)(?:per|퍼)?(?:보다|대비|에서|에|의)?(?:([+-]?\d+(?:\.\d+)?)%(할인|할증|프리미엄|상향|하향|낮게|높게)?)?/);
  const rate=['할인','하향','낮게'].includes(m[2])?-Math.abs(Number(m[1])):Number(m[1]||0);
  put('pe',roundTo(ref.pe*(1+rate/100),4));line=line.replace(m[0],' ');
 }
 take(/(?:순이익률|순익률|순이익율|순마진)(?:을|은|이|가|=|:)?([+-]?\d+(?:\.\d+)?)%/,(v)=>put('margin',v));
 take(/(?:매출액|매출)(?:성장률|증가율|성장|이|을|은|=|:)?([+-]?\d+(?:\.\d+)?)%(성장|증가|하락|감소|상승|줄면|늘면|늘고|늘어|확대|줄어|내리면|줄고|떨어|하향|줄었|축소|둔화|후퇴)?/,(v,dir)=>put('sales',signedBy(v,dir)));
 take(/(?<![가-힣])(?:eps|주당순이익|이익|순이익)(?:성장률|증가율|성장|가|이|을|은|는|=|:)?([+-]?\d+(?:\.\d+)?)%(성장|증가|하락|감소|상승|줄면|늘면|늘고|늘어|확대|줄어|내리면|줄고|떨어|하향|줄었|축소|둔화|후퇴)?/,(v,dir)=>put('g',signedBy(v,dir)));
 take(/(?:예상|목표|내년)?(?:eps|주당순이익)(?:를|가|은|는|=|:)?([+-]?\d+(?:\.\d+)?)원?/,(v)=>put('direct',v));
 take(/(?:현재가|현재주가|비교주가|기준주가|현주가)(?:를|가|은|는|=|:)?([+-]?\d+(?:\.\d+)?)원?/,(v)=>put('quote',v));
 take(/(?:per|주가수익비율|피이알|멀티플|피어배수)(?:를|이|은|는|=|:)?([+-]?\d+(?:\.\d+)?)배?/,(v)=>put('pe',v));
 take(/([+-]?\d+(?:\.\d+)?)배(?:per)?/,(v)=>put('pe',v));
 if(!seq.length||/[\d%]|할인|할증|영업이익|영업률|pbr|ebitda|배당|배수|순이익률|현금흐름|roe|천원|만원|억원|가중|마이너스|[+-]/.test(line)||/[가-힣a-z]/.test(line.replace(/그리고|이라면|라면|이면|한다면|하면|나면|들면|나고|들고|일때|적용|가정|하고|및|와|과|으로|면|로/g,'')))throw new Error('입력을 모두 해석하지 못했어요. 예시처럼 성장률에는 %, PER에는 배, 금액에는 원을 붙여 주세요.');
 if(Number(touched.has('g'))+Number(touched.has('direct'))+Number(touched.has('margin')||touched.has('sales'))>1)throw new Error('EPS 성장률, 예상 EPS, 매출 방식 중 한 가지를 선택해 주세요.');
 if(touched.has('direct'))s.mode='direct';
 if(touched.has('g'))s.mode='growth';
 if(touched.has('sales')||touched.has('margin'))s.mode='sales';
 if(touched.has('pe'))s.example=false;
 return s
}


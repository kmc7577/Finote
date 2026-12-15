'use strict';
// 문서 08·09의 가상 상점과 문서 10의 구독·중개 예시. 전부 원 단위다.
const practice = (()=>{
 const store={title:'가상 상점',questions:[
  ['판매 가격','같은 제품 한 개를 팔 때 회사가 받는 돈이 늘까요?','할인과 쿠폰을 뺀 금액이에요. 올해는 한 개에 1만 원씩 1만 개를 팔았어요.',10000,10400,9600,'원'],
  ['판매량','판매 개수는 어떻게 달라질까요?','올해는 1만 개를 팔았어요. 가격이 바뀌면 구매하는 사람도 달라질 수 있어요.',10000,10500,9500,'개']
 ]};
 const service={title:'구독과 중개',questions:[
  ['유료 이용자','매달 이용료를 내는 사람이 늘까요?','무료 회원은 제외해요. 올해는 월평균 1,000명이 매달 1만 원씩 냈어요.',1000,1100,900,'명'],
  ['결제 총액','이 서비스에서 사람들이 결제하는 총금액도 늘까요?','올해 거래액은 100억 원이에요. 회사는 그중 수수료만 받아요.',100,120,80,'억 원'],
  ['수수료','1만 원을 결제할 때 회사가 받는 돈은 어떻게 달라질까요?','올해는 1만 원당 1,000원을 받았어요. 구독료와 별개의 거래예요.',1000,1200,800,'원']
 ]};
 function shop([price,quantity]){
  const sales=price*quantity,cost=6000*quantity;
  return {sales,cost,profit:sales-cost-30000000,volumeEffect:(quantity-10000)*4000,priceEffect:(price-10000)*quantity};
 }
 function platform([users,volume,fee]){
  const sub=users*10000*12,broker=volume*10000*fee;
  return {sub,broker,sales:sub+broker};
 }
 const labels={up:'늘어날 것 같아요',down:'줄어들 것 같아요',same:'비슷할 것 같아요',unsure:'잘 모르겠어요',skip:'건너뛰기'};
 function answer(dir,source='later',value=null){return {dir,source,value}}
 function start(which='shop'){
  const isShop=which==='shop',data=isShop?store:service,qs=data.questions;
  let index=0,answers=[],reset=false;
  const fmt=x=>x.toLocaleString('ko-KR');
  const won=n=>{
   const x=Math.abs(n),eok=Math.floor(x/1e8),man=Math.floor(x%1e8/1e4),r=x%1e4;
   return (n<0?'−':'')+([eok?fmt(eok)+'억':'',man?fmt(man)+'만':'',r?fmt(r):''].filter(Boolean).join(' ')||'0')+(!r&&x?' 원':'원');
  };
  const delta=n=>n===0?'변화 없음':won(Math.abs(n))+(n>0?' 증가':' 감소');
  const applied=i=>answers[i]?.value??qs[i][3];
  const btn=(id,label,style='')=>`<button class="btn ${style}" data-trial="${id}">${label}</button>`;
  function display(html){
   popup(data.title+' · 연습',`<div class="practice" tabindex="-1">${html}</div>`);
   const root=dlg.querySelector('.practice');root.focus();
   root.onclick=e=>{
    const act=e.target.closest('[data-trial]')?.dataset.trial;
    if(!act)return;
    const q=qs[index];
    if(act in labels){
     answers[index]=answer(act);
     if(act==='up'||act==='down')return proposal();
     if(act==='same')answers[index]=answer(act,'same',q[3]);
     return next();
    }
    if(act==='example'){answers[index]=answer(answers[index].dir,'example',q[answers[index].dir==='up'?4:5]);return next()}
    if(act==='edit')return proposal(true);
    if(act==='save'){
     const n=FinoteSimple.parseNum(root.querySelector('input').value),up=answers[index].dir==='up';
     if(!Number.isSafeInteger(n)||n<0||n>1000000||(up?n<=q[3]:n>=q[3])||(!isShop && index===2 && n>10000)){
      root.querySelector('[role=alert]').textContent='선택한 방향에 맞게 '+fmt(q[3])+'보다 '+(up?'큰':'작은')+' 정수를 입력하세요. 최솟값은 0, 최댓값은 '+(!isShop&&index===2?'10,000':'1,000,000')+'입니다.';return;
     }
     answers[index]=answer(answers[index].dir,'mine',n);return next();
    }
    if(act==='later')return next();
    if(act==='back'){index=Math.max(0,index-1);reset=false;return question()}
    if(act==='direction')return question();
    if(act==='toggle'){reset=!reset;return result()}
    if(act==='again')return start(which);
    if(act==='switch')return start(isShop?'platform':'shop');
    if(act==='menu')return guidePopup();
   };
  }
  function question(){
   const q=qs[index];
   const prev=index?qs[index-1]:null;
   const prior=prev?`<div class="math">${prev[0]} · ${origin(index-1)}${isShop?`<br>1만 개를 팔면 영업이익은 <strong>${won(shop([applied(0),10000]).profit)}</strong>이에요. 올해 영업이익은 1,000만 원이에요.`:''}</div>`:'';
   const title=isShop&&index===1?`한 개에 ${fmt(applied(0))}원을 받아도 올해만큼 팔릴까요?`:q[1];
   display(`<p class="caption">${index+1} / ${qs.length} &nbsp;·&nbsp; ${q[0]}</p>${prior}<h3>${title}</h3><p>${q[2]}</p>
   <div class="options">${['down','same','up','unsure'].map(k=>btn(k,labels[k])).join('')}</div>
   <div class="row">${index?btn('back','이전'):btn('menu','분석 목록')}${btn('skip','건너뛰기','soft')}</div>`);
  }
  function proposal(edit=false){
   const q=qs[index],up=answers[index].dir==='up',n=q[up?4:5];
   display(`<p class="caption">내 생각 · ${labels[answers[index].dir]}</p><h3>${q[0]} ${fmt(q[3])}${q[6]} → ${fmt(n)}${q[6]}</h3>
    <p>${fmt(Math.round(100*Math.abs(n-q[3])/q[3]))}% ${up?'증가':'감소'}는 앱이 제시한 연습용 예시예요. 선택해야 계산에 반영돼요.</p>
    ${edit?`<label class="field">내가 정할 값 (${q[6]})<input inputmode="numeric" autocomplete="off"></label><p role="alert" class="error"></p>`:''}
    <div class="footbtn">${edit?btn('save','내 값 적용','primary'):btn('example','이 예시로 보기','primary')+btn('edit','숫자 바꾸기')}${btn('later','나중에 정하기')}</div>
    <button class="link" data-trial="direction">방향 다시 고르기</button>`);
  }
  function origin(i){
   const a=answers[i],q=qs[i],n=fmt(applied(i))+q[6];
   if(a.value===null)return (a.dir==='skip'?'미응답':a.dir==='unsure'?'판단 유보':labels[a.dir]+' · 폭 미정')+' · 계산은 올해와 같은 '+n;
   return labels[a.dir]+' · '+({mine:'직접 입력',example:'앱 예시 선택',same:'유지 판단'}[a.source])+' '+n;
  }
  function next(){index++;if(index===qs.length)result();else question()}
  function result(){
   const last=qs.length-1,values=qs.map((_,i)=>applied(i));
   const model=isShop?shop:platform;
   const orig=model(values),base=model(qs.map(q=>q[3])),now=model(values.map((v,i)=>reset&&i===last?qs[i][3]:v));
   const key=isShop?'profit':'sales',changed=values[last]!==qs[last][3];
   const why=isShop?`<p>올해 가격 기준으로 판매량 변화의 효과는 ${delta(now.volumeEffect)}입니다. 예상 판매량에 가격 변화를 적용한 효과는 ${delta(now.priceEffect)}입니다.</p>
   <details><summary>계산 보기</summary>한 개당 원가 6,000원 × ${fmt(reset?10000:values[1])}개 = ${won(now.cost)}<br>매출 ${won(now.sales)} − 매입비 ${won(now.cost)} − 고정비 3,000만 원 = ${won(now.profit)}</details>`:
   `<p>구독료 매출은 ${delta(now.sub-base.sub)}, 중개 수수료 매출은 ${delta(now.broker-base.broker)}입니다. 거래액은 합산하지 않아요.</p><details><summary>계산 보기</summary>월평균 ${fmt(values[0])}명 × 월 1만 원 × 12개월 = ${won(now.sub)}<br>거래액 ${fmt(values[1])}억 원 × ${fmt(reset?1000:values[2])}원 ÷ 10,000원 = ${won(now.broker)}</details><p class="caption">비용 자료가 없어 매출까지만 계산해요.</p>`;
   display(`<p class="caption">${reset?'비교 중 · '+qs[last][0]+'만 올해 값으로':'내 답으로 계산한 결과'}</p>
   <div class="math">매출 ${won(now.sales)} · ${delta(now.sales-base.sales)}${isShop?`<br><strong>영업이익 ${won(now.profit)} · ${delta(now.profit-base.profit)}</strong>`:''}</div>
   ${why}${changed?`<div class="footbtn">${btn('toggle',reset?'원래 답으로 돌아가기':qs[last][0]+'만 올해 값으로','soft')}</div>`:''}
   ${reset?`<p>${isShop?'한 개에 '+fmt(values[0])+'원으로 1만 개를 팔면':'거래액 '+fmt(values[1])+'억 원에 1만 원당 1,000원을 받으면'} 내 답과 비교한 차이는 ${delta(now[key]-orig[key])}입니다.</p>`:''}
   <h3>내가 고른 답</h3>${qs.map((q,i)=>`<p>${q[0]} · ${origin(i)}</p>`).join('')}
   <div class="footbtn">${btn('back','마지막 답 바꾸기')}${btn('again','처음부터')}${btn('switch',isShop?'구독과 중개 연습':'가상 상점 연습','primary')}</div><button class="link" data-trial="menu">분석 목록</button>`);
  }
  question();
 }
 return {start,shop,platform};
})();
function startPractice(){practice.start()}
if(typeof module!=='undefined')module.exports=practice;

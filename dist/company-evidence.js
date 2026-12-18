'use strict';
// Product names are short factual summaries checked against each issuer source.
// A KSIC code or an OpenDART financial row never supplies product descriptions.
const FinoteCompanyEvidence=(()=>{
 const profiles=Object.freeze({
  '005930':[['반도체','스마트폰','TV·가전','OLED 디스플레이'],'2026년 3분기','삼성전자 분기보고서 · 주요 제품 및 서비스','https://images.samsung.com/kdp/ir/business-report/2026_3Q_Interim_Business_Report_kr.pdf#page=9'],
  '000660':[['D램·HBM','낸드 플래시'],'2026년 3분기','SK하이닉스 3분기 실적 발표','https://news.skhynix.com/en/q3-2026-business-results/'],
  '035420':[['온라인 광고','쇼핑·멤버십','결제','콘텐츠'],'2026년 3분기','NAVER 3분기 실적 발표','https://www.navercorp.com/api/article/read/5424bdee-8b0f-4f03-b38f-a308a9381eb9/3Q26_Naver_Earnings_KOR_vF.pdf#page=3'],
  '005380':[['자동차','자동차 금융'],'2026년 3분기','현대자동차 3분기 실적 발표','https://www.hyundai.com/content/dam/hyundai/ww/en/images/company/investor-relations/ir-events/pdf/ko/2026/1029/q3-2026-earnings-call-pt-ko.pdf#page=12'],
  '105560':[['예금·대출','카드','보험','증권'],'2026년 3분기','KB금융그룹 3분기 Fact Book','https://m.kbfg.com/data/factbook/2026_3Q_Factbook.pdf#page=4'],
  '373220':[['전기차용 배터리','전력 저장용 배터리(ESS)'],'2026년 3분기','LG에너지솔루션 3분기 실적 발표','https://www.lgensol.com/kr/company/newsroom-detail?seq=8794'],
  '000020':[['활명수','판콜','잇치','후시딘 등 일반의약품'],'2025년 연간','동화약품 2025년 사업 실적','https://www.dong-wha.co.kr/mediaCenter/dnews/content.asp?t_idx=1540']
 });
 const receipt=r=>/^\d{14}$/.test(r??'')?'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+r:null;
 const official=u=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password?x.href:null;}catch{return null;}};
 function lookup(c){
  if(!c||c.demo||c.custom||c.quick)return null;
  const code=String(c.stockCode??c.code??'');
  const p=/^\d{6}$/.test(code)&&Object.hasOwn(profiles,code)?profiles[code]:null;
  return p?{items:[...p[0]],period:p[1],label:p[2],url:p[3]}:null;
 }
 const topic=name=>{
  const x=String(name??'이 회사').trim();
  const n=x.charCodeAt(x.length-1)-0xac00;
  return x+(n>=0&&n<=11171&&n%28!==0?'은':'는');
 };
 const title=(c,year,end=false)=>(Number.isInteger(year)?year+'년'+(end?' 말 기준':'')+', ':'다음 회계연도에 ')+String(c?.name??'이 회사')+'의 연간 매출은 지금보다 어떻게 달라질까요?';
 function questionProfile(c,metric='sales'){
  const code=String(c?.stockCode??c?.code??''),ks=String(c?.ksic??''),p=lookup(c);
  if(metric==='net')return {id:'F28-연결순이익',group:'금융',help:'대출 이자·보험금 등을 매출처럼 합치지 않고, 비용과 세금을 모두 반영한 공시 순이익을 전망해요. 개별 금융 사업을 따로 예측한 숫자는 아니에요.',label:'당기순이익'};
  if(metric==='hold')return {id:'F31-실적우선',group:'금융',help:'비교 가능한 양수 순이익이나 기간을 확인하기 어려워 사업 전망을 먼저 숫자로 정하지 않아요. 실적과 필요한 자료를 볼 수 있어요.',label:'실적'};
  if(code==='005930')return {id:'F00',group:'전자·반도체',help:'반도체와 스마트폰, 가전 등을 모두 합친 금액이에요.',label:'전체 매출'};
  if(code==='005380')return {id:'F00-OEM',group:'자동차·금융',help:'자동차와 금융 등을 합친 연결 매출이에요. 자동차 판매 대수만 바꾼 전망이 아니에요.',label:'연결 매출'};
  if(code==='035420')return {id:'F00-플랫폼',group:'플랫폼',help:'광고, 쇼핑, 결제, 콘텐츠 등 회사 전체 매출이에요. 하나의 사업 변화로만 계산하지 않아요.',label:'연결 매출'};
  if(/리츠|\bREIT\b/i.test(c?.name??'')&&/^6[48]/.test(ks))return {id:'F00-리츠',group:'리츠',help:'회사가 공시한 전체 영업수익이에요. 계약별 임대료·공실률이나 FFO를 별도로 확인한 것은 아니에요.',label:'공시 영업수익'};
  if(/^4[12]/.test(ks))return {id:'F00-수주',group:'건설·수주',help:'일이 진행돼 실적으로 잡힐 금액만 떠올려 보세요. 수주잔액을 매출에 더하지 않아요.',label:'전체 매출'};
  if(/^4[567]/.test(ks))return {id:'F00-유통',group:'유통',help:'상품을 팔고 할인이나 반품을 반영해 회사에 잡히는 금액을 떠올려 보세요.',label:'전체 매출'};
  if(/^(5[89]|6[123])/.test(ks))return {id:'F00-서비스',group:'정보통신·서비스',help:'회사의 서비스 수익으로 잡히는 금액이에요. 고객 전체 결제액을 말하는 게 아니에요.',label:'전체 매출'};
  if(/^(1[0-9]|2[0-9]|3[0-3])/.test(ks))return {id:'F00-제조',group:'제조',help:p?'확인된 제품과 그 밖의 사업을 모두 합친 금액이에요. 물량이나 가격 하나를 따로 가정하지 않아요.':'팔린 제품과 서비스 전체 금액이에요. 회사별 제품을 확인하지 못하면 특정 제품을 가정하지 않아요.',label:'전체 매출'};
  return {id:'F00',group:'공통',help:'제품과 서비스를 팔아 매출로 기록한 총액이에요. 회사별로 확인하지 못한 제품이나 사업은 가정하지 않아요.',label:'전체 매출'};
 }
 const definition='비용을 빼기 전의 회사 전체 매출을 말해요.';
 const noProducts='이 기업의 주요 상품·서비스를 확인한 자료가 아직 없어요.';
 function source(c){
  if(c?.demo||c?.custom||c?.quick)return null;
  const r=receipt(c?.dart?.rcept),period=c?.dart?.year;
  if(r)return {url:r,label:Number.isInteger(period)?period+'년 DART 사업보고서':'DART 사업보고서'};
  return null;
 }
 function badge(c){
  const n=String(c?.name??'').trim();return /^\d{6}$/.test(c?.code??c?.stockCode??'')?Array.from(n).slice(0,2).join('')||'기업':Array.from(n).slice(0,2).join('')||'기업';
 }
 return {lookup,title,questionProfile,definition,noProducts,source,receipt,official,badge,coverage:Object.keys(profiles).length};
})();
if(typeof module!=='undefined')module.exports=FinoteCompanyEvidence;

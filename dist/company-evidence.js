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
  const code=String(c?.stockCode??c?.code??''),ks=String(c?.ksic??'');
  if(metric==='net')return {id:'F28-연결순이익',group:'금융',help:'이자나 수수료로 번 돈과 대출 손실·보험금 등 나갈 돈 중 어느 쪽이 더 늘지 떠올려 보세요. 세금까지 뺀 회사 전체 이익으로 답해 주세요.',label:'당기순이익'};
  if(metric==='hold')return {id:'F31-실적우선',group:'금융',help:'비교 가능한 양수 순이익이나 기간을 확인하기 어려워 사업 전망을 먼저 숫자로 정하지 않아요. 실적과 필요한 자료를 볼 수 있어요.',label:'실적'};
  if(code==='005930')return {id:'F00',group:'전자·반도체',help:'메모리 가격과 스마트폰 판매 대수를 떠올려 보세요. 가전 등 다른 사업까지 합친 매출로 답해 주세요.',label:'전체 매출'};
  if(code==='005380')return {id:'F00-OEM',group:'자동차·금융',help:'차가 몇 대 팔릴지, 비싼 모델이 더 많이 팔릴지 떠올려 보세요. 금융 등 다른 사업도 포함해요.',label:'연결 매출'};
  if(code==='035420')return {id:'F00-플랫폼',group:'플랫폼',help:'광고주가 쓰는 돈과 쇼핑 주문 건수를 떠올려 보세요. 결제와 콘텐츠까지 합친 회사 전체 매출로 답해 주세요.',label:'연결 매출'};
  if(/리츠|\bREIT\b/i.test(c?.name??'')&&/^6[48]/.test(ks))return {id:'F00-리츠',group:'리츠',help:'빈 공간이 줄거나 임대료가 달라질지 생각해 보세요. 회사 전체 영업수익을 전망해요.',label:'공시 영업수익'};
  if(/^4[12]/.test(ks))return {id:'F00-수주',group:'건설·수주',help:'일이 진행돼 실적으로 잡힐 금액만 떠올려 보세요. 수주잔액을 매출에 더하지 않아요.',label:'전체 매출'};
  if(/^4[567]/.test(ks))return {id:'F00-유통',group:'유통',help:'손님 수와 한 번에 사는 금액을 떠올려 보세요. 할인과 반품을 뺀 매출로 답해 주세요.',label:'전체 매출'};
  if(/^(5[89]|6[123])/.test(ks))return {id:'F00-서비스',group:'정보통신·서비스',help:'유료 고객 수나 이용료가 달라질까요? 고객 결제액 중 회사 매출로 잡히는 금액을 생각해 보세요.',label:'전체 매출'};
  if(/^(1[0-9]|2[0-9]|3[0-3])/.test(ks))return {id:'F00-제조',group:'제조',help:'제품이 더 많이 팔릴지, 받는 가격이 달라질지 떠올려 보세요. 다른 사업까지 합친 전체 매출로 답해 주세요.',label:'전체 매출'};
  return {id:'F00',group:'공통',help:'고객이 더 자주 사거나 한 번에 더 많이 쓸까요? 회사 전체가 판매로 벌어들일 금액을 생각해 보세요.',label:'전체 매출'};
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

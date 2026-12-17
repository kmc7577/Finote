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
 const title=(c,year,end=false)=>(Number.isInteger(year)?year+'년'+(end?' 말쯤':'에는')+', ':'다음 회계연도에는, ')+topic(c?.name)+' 사업으로 버는 돈이 더 늘까요?';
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
 return {lookup,title,definition,noProducts,source,receipt,official,badge,coverage:Object.keys(profiles).length};
})();
if(typeof module!=='undefined')module.exports=FinoteCompanyEvidence;

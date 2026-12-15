
'use strict';
// Annual values in KRW 100 million. Keep source precision for all calculations.
const samsungIR='https://images.samsung.com/is/content/samsung/assets/global/ir/docs/';
const companies=[
 {id:"ss",ecos:"C26",name:"삼성전자",code:"005930",industry:"반도체 · 전자제품",alias:"samsung electronics 삼전",eps:6605,
 rows:[[2021,2796047.99,516338.56,399074.5],[2022,3022313.60,433766.30,556540.77],[2023,2589354.94,65669.76,154871],[2024,3008709.03,327259.61,344513.51],[2025,3336059.38,436010.51,452068.05]],
 sources:[['2021–22 연결재무제표',samsungIR+'2022_con_quarter04_all.pdf#page=9'],['2023–24 연결재무제표',samsungIR+'2025_SEC_Consolidated_Financial_statements.pdf#page=9'],['2025 사업보고서',samsungIR+'2025_4Q_Interim_Report.pdf#page=50'],['2025년 4분기 실적 발표','https://news.samsung.com/kr/삼성전자-2025년-4분기-실적-발표']],
 context:"삼성전자는 4분기 실적을 설명하며 HBM 등 고부가 제품 판매 확대와 메모리 가격 상승을 함께 언급했어요.",
 question:"메모리 가격이 제자리여도 고부가 제품 비중이 커지면 이익률이 더 오를까?",
 check:"DS 부문 실적과 메모리 평균판매가격 추이를 나란히 확인해 보세요."},
 {id:"sk",ecos:"C262",name:"SK하이닉스",code:"000660",industry:"메모리 반도체",alias:"sk hynix 에스케이하이닉스",eps:62044,
 rows:[[2021,429980,124100,96160],[2022,446220,68090,22420],[2023,327660,-77300,-91380],[2024,661929.6,234673.19,197969.02],[2025,971466.75,472063.19,429479.02]],
 sources:[['2021 연간 실적','https://news.skhynix.com/en/sk-hynix-inc-reports-fiscal-year-2021-and-fourth-quarter-results/'],['2022–23 연간 실적','https://news.skhynix.com/en/sk-hynix-reports-fourth-quarter-2023-financial-results/'],['2024–25 연결재무제표','https://mis-prod-koce-homepage-cdn-01-blob-ep.azureedge.net/web/attach/121822586381465204.pdf#page=9'],['2025 연간 실적 발표','https://news.skhynix.com/en/sk-hynix-announces-fy25-financial-results/']],
 caveat:"2021~2023년은 십억 원 단위 발표치를 환산했어요. 2022년은 2023년 발표의 비교 수치를 사용했어요.",
 context:"SK하이닉스는 2025년 HBM 매출이 전년의 두 배를 넘었고, 4분기에는 일반 서버용 메모리 수요도 늘었다고 밝혔어요.",
 question:"일반 D램 가격이 떨어져도 HBM 매출 증가가 이익률을 지켜줄 수 있을까?",
 check:"HBM 매출 비중과 일반 D램 가격을 분기별로 비교해 보세요."},
 {id:"nv",ecos:"J63",name:"NAVER",code:"035420",industry:"인터넷 플랫폼",alias:"네이버",eps:13009,
 rows:[[2021,68175.9970725,13254.78171117,164776.25559645],[2022,82200.7870881,13046.64410543,6731.80300087],[2023,96706.43576585,14888.20269608,9850.17762493],[2024,107377.19264647,19792.63438827,19319.76372953],[2025,120350.07218975,22081.3838872,18187.46310015]],
 sources:[['2021–23 통합보고서','https://www.navercorp.com/api/article/read/261401da-f73b-46fb-9c14-7577dbdd87e6/NAVER_Integrated_Report_2023F%28KOR%29.pdf#page=162'],['2024–25 연결재무제표','https://www.navercorp.com/api/article/download/fb35768c-b7e8-42de-b316-47997bf32590#page=13'],['2025년 4분기 실적 자료','https://www.navercorp.com/api/article/download/acd6abea-d548-441d-b69c-92ca3dee97b3#page=3']],
 caveat:"매출액은 영업수익 기준이에요. 2021년 순이익에는 중단영업이익 약 15조 원이 포함돼 있어요.",
 context:"2025년 영업수익은 12.1%, 영업비용은 12.2% 늘었어요. 영업이익이 늘었지만 이익률은 소폭 낮아졌어요.",
 question:"커머스 매출이 늘 때 마케팅비와 파트너 비용은 얼마나 따라 늘어날까?",
 check:"실적 자료에서 부문별 매출 증가율과 비용 항목별 증가율을 비교해 보세요."},
 // Practice company from planning record R3 (A사). Numbers are illustrative, not a listed company.
 {id:"demo",name:"가상 A사",code:"",industry:"가상 기업",alias:"연습 가상 a사 demo",eps:1000,demo:true,
 rows:[[2023,850,68,70],[2024,920,85,84],[2025,1000,120,100]],
 caveat:"설명용 가상 수치예요. 실제 기업이 아니에요.",
 question:"매출이 10% 늘어도 순이익률이 그대로라면 내 예상은 얼마나 달라질까?",
 check:"순이익률을 10%에서 12%로 바꾸면 주당 계산값이 어떻게 달라지는지 밸류에이션에서 확인해 보세요."}
];
const margin=r=>r[2]/r[1]*100;
const netMargin=r=>r[3]/r[1]*100;
const growth=(a,b)=>(a/b-1)*100;
function effects(a,b){
 const sales=(b[1]-a[1])*(a[2]/a[1]),delta=b[2]-a[2];
 const clean=v=>Math.abs(v)<1e-8?0:v;
 const x=clean(sales),y=clean(delta-sales),total=Math.abs(x)+Math.abs(y);
 return {x,y,d:clean(delta),sx:total?Math.abs(x)/total:0,sy:total?Math.abs(y)/total:0,opposed:x*y<0};
}
// P01 · one judgment for values that can be zero or negative. Judge raw values; round only for display.
// pct is null whenever a percentage would mislead (loss or zero in the base year, or missing data).
function judge(a,b){
 if(a==null||b==null||!Number.isFinite(a)||!Number.isFinite(b))return {state:'missing',label:'전년 자료 없음',delta:null,pct:null};
 const z=v=>Math.abs(v)<1e-9,d=z(b-a)?0:b-a,r=(state,label,pct=null)=>({state,label,delta:d,pct});
 if(z(a))return z(b)?r('flat','변동 없음'):b>0?r('gain','이익 발생'):r('loss','손실 발생');
 if(a<0){
  if(z(b))return r('even','손익분기(적자 해소)');
  if(b>0)return r('turn','흑자 전환');
  return d>0?r('narrow','적자 축소'):d<0?r('widen','적자 확대'):r('still','적자 지속');
 }
 if(z(b))return r('even','손익분기(100% 감소)',-100);
 if(b<0)return r('flip','적자 전환');
 return r(d>0?'up':d<0?'down':'flat','',(b/a-1)*100);
}
function price(eps,g,pe){return eps>0&&g>-100&&pe>0?Math.round(eps*(1+g/100)*pe):null}
function validateRows(rows){
 return Array.isArray(rows)&&rows.length>=2&&rows.length<=5&&rows.every((r,i)=>Array.isArray(r)&&r.length===4&&Number.isInteger(r[0])&&r[0]>=1900&&r[0]<=2100&&(!i||r[0]===rows[i-1][0]+1)&&r.slice(1).every(v=>Number.isFinite(v)&&Math.abs(v)<1e11)&&r[1]>=.0001);
}


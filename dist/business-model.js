'use strict';
// A single comparison, from the filed year to the target year. The older, annualized
// input screen keeps its own draft and is never an additional source of growth.
const FinoteBusiness=(()=>{
 const T=FinoteTemplates;
 const sets={
  air:['L-01','L-02'],repeat:['C-01','C-03','units','C-02'],goods:['C-01','C-02'],car:['A-01','A-03'],
  parts:['B-01','contractPrice'],equipment:['shipments','contractPrice'],medicine:['P-01'],
  store:['R-01','R-03','R-02'],game:['G-01','G-02'],freight:['F-01','F-02'],
  line:['U-01','U-02'],chip:['M-01','M-02'],loan:['N-01','N-06'],
  concert:['K-01','K-02'],supply:['shipments','contractPrice'],hotel:['H-01','H-02'],power:['V-01'],ads:['D-02','adSpend'],shop:['E-01','E-02'],
  services:['usage','fee'],general:['volume','fee']
 };
 // These are simplifying sales models, never additional claims about a filing.
 const profiles={
  course:['수강생','강좌 하나','신청 강좌 수','수강료'],
  seat:['회사 고객','계정 하나','월평균 유료 계정 수','월 요금'],
  air:['탑승객','표 한 장','판매한 항공권 수','같은 노선과 좌석의 요금'],
  repeat:['소비자','제품 한 개','구매 횟수와 한 번에 사는 개수','할인 후 가격'],
  goods:['구매자','제품 한 개','한 사람이 사는 양 유지','할인 후 가격'],
  car:['신차 구매자','차 한 대','판매 대수','같은 차종의 할인 후 가격'],
  parts:['완제품 업체','완제품 한 대','제품마다 들어가는 부품 수 유지','부품 납품 가격'],
  equipment:['설비 구매 기업','장비 한 대','납품 수량','납품 가격'],
  medicine:['약을 쓰는 사람','사용자 한 명','한 사람의 사용량 유지','판매 가격 유지'],
  store:['매장 고객','구매 한 건','방문 구매 횟수','한 번에 쓰는 돈'],
  game:['게임 이용자','이용자 한 명','접속 횟수는 지출에 포함','무료 이용자 포함 연간 지출'],
  freight:['짐을 맡기는 고객','같은 종류의 짐','운반량','같은 거리의 운송료'],
  line:['통신 가입자','회선 하나','연평균 이용 회선','월 요금'],
  chip:['전자기기 업체','기기 한 대','기기마다 쓰는 양 유지','칩 시장 가격'],
  loan:['대출 고객','대출 고객 한 명','연평균 남은 원금','금리 유지'],
  concert:['관객','표 한 장','판매한 표 수','같은 자리의 표 가격'],
  supply:['납품받는 고객','동일한 제품','납품 수량','납품 가격'],
  hotel:['투숙객','객실 한 곳의 하룻밤','판매한 숙박 일수','같은 방의 하룻밤 요금'],
  power:['전기 사용자','같은 양의 전기','전기 사용량','평균 요금 유지'],
  ads:['광고주','광고주 한 곳','광고 횟수는 지출에 포함','연간 광고비'],
  shop:['주문 고객','고객 한 명','구매 횟수는 결제액에 포함','연간 결제액에 같은 수수료율 적용'],
  services:['서비스 고객','이용 한 건','전체 이용 횟수','건당 받는 금액'],
  general:['고객','판매 한 건','전체 판매 건수','건당 받는 금액']
 };
 const extra={
  shipments:['volume','고객사에 납품할 수량','고객사가 제품을 더 만들거나 재고를 줄일 때 주문량이 어떻게 될지 떠올려 보세요.'],
  contractPrice:['price','같은 제품을 납품하고 받는 가격','비슷한 제품을 파는 다른 회사와의 가격 경쟁을 생각해 보세요.'],
  units:['units','한 번에 사는 개수','같은 크기의 상품을 하나씩 살지, 여러 개씩 살지 떠올려 보세요. 구매 횟수는 그대로예요.'],
  adSpend:['spend','광고주 한 곳이 일 년에 쓰는 광고비','업체당 광고 예산이 어떻게 달라질지 생각해 보세요.'],
  volume:['volume','고객에게 판매한 전체 수량이나 이용 건수','가격은 그대로 두고 주문이나 이용이 얼마나 잦을지 떠올려 보세요.'],
  fee:['price','같은 상품이나 서비스를 한 번 팔 때 받는 돈','할인까지 포함해 같은 조건에서 비교해 보세요.'],
  usage:['volume','고객이 서비스를 이용하는 횟수','새로 이용하는 고객과 단골의 사용 빈도를 함께 생각해 보세요.']
 };
 const record=id=>T[id]||extra[id]||FinoteDrivers[id];
 // Only one path is active per business. A second independent business
 // already supplies separate judgments, so leave its shorter path in place.
 function patternFor(g){
  const {kind,name}=g;
  if(kind==='medicine')return /약국 제품/.test(name)?'pharmacy':null;
  if(kind==='services'){
   if(/시험 서비스|분석 서비스/.test(name))return 'service';
   return null;
  }
  if(kind==='supply'||kind==='goods'){
   if(/^(화장품|의류|식품|생활용품|화장품 등|과자|우유 등 유제품|식품·음료|음료·주류)$/.test(name)&&kind==='supply')return 'brand';
   if(/생산·검사 장비|측정 장비|반도체장비|의료기기|생산 장비/.test(name))return 'equipment';
   if(/^(전자 부품|자동차 부품|반도체|기계 부품)$/.test(name))return 'parts';
   if(/소재|필름|포장재|원료|철강|알루미늄|석유화학|섬유제품|금속 재료/.test(name))return 'input';
   if(/건축 자재/.test(name))return 'supply';
   if(kind==='goods'&&!/전기 제품|고무·플라스틱/.test(name))return null;
   return 'supply';
  }
  return Object.hasOwn(FinotePatterns,kind)?kind:null;
 }
 function expand(group){
  if(group.length!==1)return;
  const g=group[0],key=patternFor(g);
  if(!key)return;
  const [label,ids,formula,assumption]=FinotePatterns[key];
  const variables=ids.map(id=>record(id)[0]);
  if(new Set(variables).size!==ids.length||ids.some(id=>record(id)[3]))throw Error('중복 또는 보류 문항 '+key);
  Object.assign(g,{ids,pattern:key,formula,assumption,modelLabel:label});
 }

 const directions=[-2,-1,0,1,2,'unknown','skip'];
 const valueNames=['훨씬 약해요','조금 약해요','비슷해요','조금 강해요','훨씬 강해요','잘 모르겠어요','건너뛰기'];
 const names=['많이 줄어요','조금 줄어요','유지해요','조금 늘어요','많이 늘어요','잘 모르겠어요','건너뛰기'];
 const finite=Number.isFinite;
 const sector=c=>c.ksic||pubCompanies().find(x=>x.code===c.code)?.ksic||'';
 function design(c,h,classic){
  const code=c.code,ks=sector(c),group=[],notes=[],links=[];
  const receipt=pubCompanies().find(x=>x.code===code)?.dart.rcept;
  const evidence=FinoteBusinessEvidence[code]?.[0]===receipt?FinoteBusinessEvidence[code]:null;
  const signal=!classic&&FinoteBusinessSignals[code]?.[0]===receipt?FinoteBusinessSignals[code]:null;
  const detail=FinoteBusinessParts[code];
  const relevant=detail&&detail[0]===receipt&&h.scope==='CFS'&&h.kind==='annual'&&h.row[0]===2025&&
   Math.abs(detail[2]-h.row[1])<=.02?detail[3].filter(x=>x[2]>=.05).sort((a,b)=>b[2]-a[2]):[];
  const add=(name,kind,weight=1)=>{
   const [customer,unit,frequency,pricing]=profiles[kind];
   group.push({name,kind,weight,ids:sets[kind],customer,unit,frequency,pricing});
  };
  const rev=FinoteRevenueComposition.match(c);
  const share=(key)=>rev?.rows.find(x=>x.name===key)?.ratio/100;
  let hold=null;
  if(code==='005930'){
   add('갤럭시 같은 스마트폰','goods',share('스마트폰 등'));
   add('컴퓨터에 들어가는 삼성 메모리','chip',share('메모리'));
   add('TV·모니터','goods',share('TV·모니터 등'));
   notes.push('2026년 1~9월 제품별 연결 매출 비중을 최근 4분기에 적용했어요. 메모리 가격은 메모리만, 스마트폰은 스마트폰 등 제품군만 바꿔요.');
  }else if(code==='005380'){
   add('현대차 신차','car',share('자동차'));notes.push('차량 매출에만 적용해요. 금융·기타 매출과 차종별 구성은 유지해요.');
  }else if(code==='035420'){
   add('네이버 검색 광고','ads',share('서치플랫폼'));
   add('네이버 쇼핑','shop',share('커머스'));
   notes.push('2025년 서비스 비중을 최근 4분기에 적용해요. 검색 광고로 서치플랫폼을, 쇼핑으로 커머스를 대표하고 수수료율은 유지해요. 결제 사업은 바꾸지 않아요.');
  }else if(code==='004370'){
   add('신라면 같은 라면','repeat',2990975651/4082094544);
   add('농심 스낵','repeat',487472640/4082094544);
   notes.push('2025년 연결 영업부문 표 130. 할인 전 라면·스낵·기타의 구성비에 따라 할인액을 나눴어요. 할인 후 비중은 추정치예요.');
  }else if(code==='000080'){
   add('소주','repeat',1522085901902/2498566821284);
   add('맥주','repeat',758104833036/2498566821284);
   notes.push('2025년 연결 외부매출 표 179에 따라 생수와 기타는 유지해요.');
  }else if(code==='017670'){
   add('휴대폰 통신','line',12552543/17099213);add('인터넷 등 유선 통신','line',4191113/17099213);
   notes.push('2025년 연결 부문표 140. 기타는 유지해요.');
  }else if(code==='000270'){
   add('기아 신차','car',108982553/114140919);notes.push('연결 주석 26의 재화 판매를 신차로 대표해요. 용역과 로열티는 유지해요.');
  }else if(code==='259960'){
   add('배틀그라운드 등 모바일 게임','game',1740689033/3326553695);
   add('배틀그라운드 등 PC 게임','game',1184563846/3326553695);
   notes.push('연결 주석 22 표 920. 플랫폼별 매출만 조정하고 콘솔과 기타는 유지해요.');
  }else if(code==='015760'){
   add('한국전력의 전기','power',93004580/97429346);
   notes.push('전기 판매 수익만 조정해요. 확정 요금과 미확정 요금의 대상 기간 분리가 필요해 요금 질문은 보류했어요.');
  }else if(code==='271560')add('초코파이·포카칩 같은 과자','repeat');
  else if(code==='000020'){
   add('활명수·판콜 같은 약','medicine',388523644/496394310);
   notes.push('연결 표 601의 의약품 제조·판매 부문을 대표해요. 별도 유통과 의료기기 부문은 유지해요.');
  }else if(code==='000100'){
   add('안티푸라민 같은 약국 제품','medicine',2300.58/21866.3759);
   notes.push('II장 주요 제품 표의 국내 약국 사업만 바꾸고 처방약과 해외 계약은 유지해요.');
  }else if(code==='011200'){
   add('컨테이너 화물','freight',9243368/10891443);
   add('곡물·광석 등 대량 화물','freight',1447048/10891443);
   notes.push('연결 부문정보 표 123. 같은 거리의 운송비를 비교하며 공개 운임지수와 실제 계약 운임을 구분해요.');
  }else if(code==='000120'){
   add('택배','freight',3745735628/12284652471);
   notes.push('연결 영업부문 표 124에서 택배만 적용해요. 해외 물류와 건설은 유지해요.');
  }else if(code==='003490'){
   add('항공 운송','services',23970496/25225542);
   notes.push('연결 부문표 176. 여객과 화물을 포함한 운송을 한 단위로 보고 호텔 및 항공우주 부문은 유지해요.');
  }else if(code==='036570')add('리니지 같은 게임','game');
  else if(code==='263750')add('검은사막 같은 게임','game');
  else if(code==='090430')add('기초·색조 화장품','repeat');
  else if(code==='000040')add('이륜차','goods');
  else if(code==='000660'){
   add('데이터 처리에 쓰는 D램','chip',share('DRAM'));
   add('파일 저장용 낸드 메모리','chip',share('NAND Flash'));
   notes.push('2025년 D램과 낸드 매출 비중을 최근 4분기에 적용해요. 기타는 유지해요.');
  }
  else if(code==='323410'){
   add('카카오뱅크 대출','loan');
   notes.push('2025년 포괄손익계산서와 이자손익 주석. 대출 이자수익 20,256.37억 원 및 예금 등 조달비용의 대출분을 잔액에 비례시켜요. 대손비용 2,438.14억 원도 같은 비율, 판관비는 순영업수익 대비 비율을 유지해요. 유가증권 이자와 수수료는 유지해요.');
  }else if(/리츠|REIT/i.test(c.name)&&/^6[48]/.test(ks)){
   hold=code==='330590'?'롯데리츠는 2025년 7~12월 반기 공시예요. 연 1.5% 인상, 물가 연동, 매출 연동 등 계약이 달라 자산별 변동 임대료와 배당 재원을 확인해야 해요.':'계약별 임대료와 임대 면적, 결산 기간을 확인해야 해요.';
  }else if(FinoteForecastHorizon.financial(c)){
   hold='이자·수수료 등 실제 수익과 관련 비용을 나눌 자료가 필요해요.';
  }else if(code==='329180'||(/^311|^41|^42/.test(ks)&&!(ks==='31114'&&evidence?.[1]==='supply'))||evidence?.[1]==='orders'){
   hold='새 주문이 언제 매출이 될지 알려면 남은 일감과 납품 일정이 필요해요. 새 주문은 참고로만 봐요.';
  }else if(relevant.length){
   for(const [name,kind,weight] of relevant.slice(0,2))add(name,kind,weight);
   notes.push('연결 공시 '+detail[1]+'에서 부문 합계와 손익계산서가 일치해요. 표시한 사업만 조정하고 나머지는 그대로 두었어요.');
  }else if(signal){
   const [,kind,name]=signal;
   add(name,kind);
   notes.push(kind==='seat'?'사업 개요에서 계정별 월 과금을 확인했어요.':'사업보고서 II장 개요와 제품·매출 표에 같은 제품군이 있어 대표로 가정했어요.');
  }else if(evidence){
   const [,kind,label,section,table,row]=evidence;
   if(kind==='contract')hold='기술이전 계약별로 지급 조건과 시점이 달라 추가 자료가 필요해요.';
   else add(label,kind);
   if(kind==='air')notes.push('항공권 판매로 항공 운송을 대표해요. 화물과 부가 서비스의 구성은 유지한다고 가정해요.');
   if(section==='개요'&&table===0)notes.push('사업보고서 II장 사업의 개요 첫 부분과 업종을 함께 확인한 추정이에요. 회사가 실제로 파는 품목과 적용 범위를 확인해 주세요.');
   else notes.push('사업보고서 '+section+' 대상표 '+table+' 행 '+row+'의 품목과 업종을 함께 분류했어요. 대표성은 추정이에요.');
  }else{
   add('이 회사의 상품·서비스','general');
   notes.push('대표 품목을 확인하지 못해 회사 전체 판매 건수와 한 건당 평균 금액으로 단순화했어요. 제품 구성은 유지해요.');
  }
  if(group.some(g=>g.kind==='supply'))notes.push('기업에 공급한다고 보고 소비자의 구매 횟수는 별도로 반영하지 않아요.');
  if(rev&&['005930','005380','035420','000660'].includes(code))links.push({text:rev.label,url:rev.url});
  if(receipt)links.push({text:'2025년 사업보고서 · 제품 및 재무제표',url:FinoteLatest.link(receipt)});
  if(group.length===1&&group[0].weight===1&&code!=='323410')notes.push(group[0].name+' 관련 판단이 전체 매출을 대표한다고 가정해요.');
  if(group.some(g=>!(g.weight>0))||group.reduce((s,g)=>s+g.weight,0)>1.000001){
   group.length=0;notes.length=0;
   hold='기준 공시와 일치하는 사업별 매출 구성을 다시 확인해야 해요.';
  }
  if(!classic)expand(group);
  if(group.some(g=>!g.ids))throw Error('등록되지 않은 사업 유형 '+code);
  const questions=group.flatMap((g,i)=>g.ids.map(id=>{
   const [variable,label,hint]=record(id);
   return {id:i+'-'+id,variable,hint,topic:g.name,label};
  }));
  return {group,questions,notes,links,hold};
 }
 function prepare(c,classic=false){
  const d=FinoteQuestions.empty(c),h=d.horizon;
  const plan=design(c,h,classic);
  let p;
  if(c.id==='ss'){
   const b=SamsungSimple.baseline(c,FinoteLatestData.companies.ss);
   const draft={...SamsungSimple.initial(),answers:{sales:{value:0}},horizon:{version:SamsungSimple.horizonVersion,receipt:b.receipt,costRate:null,commonRatio:null,shares:null}};
   p=currentProjection(c,{d:draft});
  }else{
   p=currentProjection(c,{d,m:{horizon:h,sales:{rate:0}},r:{sales:h.row[1],op:h.row[2]}});
  }
  if(c.code==='323410'){
   Object.assign(p.base,{pretax:6400.33,tax:1597.53,parentRatio:1});
  }
  const refs={PER:industryMultipleFor(c,'PER'),PBR:industryMultipleFor(c,'PBR')};
  const ctx={c,h,p,plan,refs};
  const initial=compute(ctx,{});
  const valid=kind=>refs[kind]&&initial.metrics[kind]>0&&Number.isFinite(initial.metrics[kind]);
  const preferBook=c.code==='329180'||c.id==='ss'||traits(c).cyc||p.base.financial||!(h.row[2]>0);
  ctx.methods=plan.hold&&c.code!=='329180'?[]:(preferBook?['PBR','PER']:['PER','PBR']).filter(valid);
  return select(ctx,ctx.methods[0]||null);
 }
 function select(ctx,method){
  const kind=ctx.methods.includes(method)?method:ctx.methods[0]||null;
  const questions=ctx.plan.questions.filter(q=>q.variable!=='valuation');
  if(kind){
   const id=kind==='PER'?'V1':'V2';
   const [variable,label,hint]=T[id];
   questions.push({id,variable,hint,label,topic:ctx.c.name});
  }
  return {...ctx,kind,plan:{...ctx.plan,questions}};
 }
 function compute(ctx,answers,method=ctx.kind){
  const {p,plan,h,c,refs}=ctx;
  const [year,base,op]=h.row;
  let sales=base,fixedCostGain=0,priceChange=0,bankOp=null;
  const steps=[];
  for(const [i,g] of plan.group.entries()){
   let volume=1,price=1,market=false;
   for(const id of g.ids){
    const a=answers[i+'-'+id],factor=finite(a)&&directions.includes(a)?1+a*.05:1;
    const key=record(id)[0];
    if(['quote','price','basket','spend'].includes(key))price*=factor;
    else volume*=factor;
    if(key==='quote')market=true;
   }
   const loan=g.kind==='loan';
   const amount=loan?20256.37:base*g.weight;
   const delta=amount*(volume*price-1),change=amount*volume*(price-1);
   sales+=delta;
   if(loan){
    const before=6493.71+2438.14+5174.78;
    const spread=delta*(1-11382.16/24568.60);
    bankOp=op+spread*(1-5174.78/before)-2438.14*(volume-1);
   }
   if(market)fixedCostGain+=change;
   priceChange+=change;
   steps.push({name:g.name,amount,volume,price,delta,weight:g.weight,market,loan});
  }
  const margin=finite(op)?op/base:null;
  const operating=bankOp??(margin===null?null:sales*margin+fixedCostGain*(1-margin));
  const scenario={sales,op:operating,months:h.months,growth:0,target:h.target,targetOnly:true};
  const x=FinoteProjection.derive(p.base,scenario,{});
  const metrics={PER:x.eps,PBR:x.book?.bps};
  const ref=refs[method],a=answers[method==='PER'?'V1':'V2'];
  const scale=finite(a)&&directions.includes(a)?1+a*.1:1;
  const multiple=ref?ref.multiple*scale:null;
  const value=ref&&metrics[method]>0?FinoteValuationMath.calculate(method.toLowerCase(),{eps:x.eps,bps:metrics.PBR,multiple}).value??null:null;
  return {x,steps,sales,op:operating,priceChange,margin,fixedCostGain,metrics,ref,scale,multiple,value,scenario};
 }
 return {prepare,select,compute,directions,names,valueNames,sets,record,patternFor,patterns:FinotePatterns,drivers:FinoteDrivers};
})();

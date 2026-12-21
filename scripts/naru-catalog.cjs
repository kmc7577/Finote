'use strict';
// Offline planning contract. Never imported by the browser or persisted as a v4 draft.
const vm = require('node:vm');
const context = require('./finote-business-qa.cjs')();
const {B, originals, companies, filings, holdReason} = vm.runInContext(`({
  B:FinoteBusiness, originals:FinoteTemplates,
  holdReason:ctx=>FinoteBusinessView.report(ctx,{}).sections[3].rows.at(-1),
  companies:new Map(companies.filter(c=>!c.demo).map(c=>[c.code,c])),
  filings:new Map(pubCompanies().map(c=>[c.code,c]))
})`, context);
const version = 'naru-plan-1';
const reports = ['내가 예상한 기업의 미래','기업가치에 가장 큰 영향을 준 생각','예상 실적과 주당가치',
  '내 생각과 다른 미래가 온다면','앞으로 관심 있게 지켜볼 것'];
const topics = {
  'C-01':'구매자 수', 'C-02':'제품 가격', 'M-01':'완제품 수요', 'B-19':'제품 하나당 사용량', 'M-02':'시장 가격'
};
// Reusable prompts captured *after* writing the seven worked examples.
// The fact that a company has a product does not establish its sales exposure.
const families={
  'C-01':{question:'{제품}을 사는 사람 수는',slots:['제품','사용 장면','구매 이유','대체재'],
    explanation:'{사용 장면}에서 {구매 이유}와 {대체재}를 두고 주변에서 무엇을 고를지 생각해 보세요.',
    basis:'한 사람당 구매량이 같다는 가정 또는 별도 수량 질문',unit:'명'},
  'C-02':{question:'{비교 기준}의 실제 구매 가격은',slots:['비교 기준','가격 상승 요인','할인 요인','회사 귀속 기준'],
    explanation:'{가격 상승 요인}과 {할인 요인}을 함께 보세요. 같은 조건에서 실제로 지불한 가격으로 비교해요.',
    basis:'회사 귀속 가격과 실구매가의 관계를 밝힘',unit:'원/동일 제품'},
  'M-01':{question:'{서비스}에 새로 쓰이는 {완제품} 수는',slots:['서비스','완제품','부품','수요 증가 요인','수요 감소 요인'],
    explanation:'{서비스}에는 {부품}이 들어간 {완제품}이 필요해요. {수요 증가 요인}과 {수요 감소 요인}을 함께 봐요.',
    basis:'고객 생산과 공급사 납품의 기간·점유율·재고 확인. 누적 설치 대수와 신규 도입 구분',unit:'대/년'},
  'B-19':{question:'{완제품} 하나에 쓰이는 {부품}의 {사용 단위}는',slots:['완제품','부품','사용 단위','성능 변화','효율 개선'],
    explanation:'완제품 수는 고정해요. {성능 변화}로 더 필요할지, {효율 개선}으로 적게 쓸지 생각해 보세요.',
    basis:'앞의 완제품 수와 같은 대상·규격. 탑재량과 납품 총량은 택일',unit:'GB/대, kWh/대, 개/대 등'},
  'M-02':{question:'{동일 규격}의 시장 가격은',slots:['동일 규격','수요 변화','공급 변화','원가 반응'],
    explanation:'{수요 변화}와 {공급 변화}를 함께 봐요. 규격을 바꿔서 더 낸 돈은 빼요.',
    basis:'회사 수취가와 시세의 관계 확인. 원가가 연동되는 제품에는 고정 원가식을 재사용하지 않음',unit:'원/동일 규격'}
};
// These are mutually exclusive within one economic scope only. Do not merge the same
// question for two different products. Only actual combinations from v4 can run.
const alternatives = [
  ['M-01','B-01 B-11 B-12 B-18 shipments'], ['B-19','shipments'],
  ['M-02','C-02 B-20 contractPrice'], ['C-01','A-01 volume'],
  ['C-02','A-03'], ['R-02','R-04 R-05'], ['E-02','E-04 E-05'],
  ['adSpend','D-03 D-04 D-05'], ['usage','S-15 S-03 T-15 T-16 T-17'],
  ['S-11','S-13 S-14'], ['P-08','P-09 P-10'], ['S-08','T-13 T-14'],
  ['G-01 G-02','G-03 G-04 G-05 G-06'], ['L-01','L-03 L-04 L-05'],
  ['F-01','F-03 F-04 F-05'], ['H-01','H-03 H-04 H-05'], ['K-01','K-04 K-05'],
  ['V1','V2']
].map(pair=>pair.map(s=>s.split(' ')));
const observation = {
  C:'신제품 출시와 매장 판매 동향', M:'반도체 고객사의 생산 계획과 같은 규격의 칩 가격',
  A:'차종별 판매 대수와 할인 행사', B:'주요 거래처의 생산 계획과 납품 실적',
  O:'남은 일감과 실제 인도 일정', R:'점포 수와 기존 점포 매출', E:'주문·결제 건수와 평균 결제액',
  D:'광고주 지출과 광고 집행 건수', U:'유료 회선 수와 요금제 변경', G:'유료 이용자와 결제 실적',
  K:'공연 일정과 유료 관객 수', L:'노선별 여객 수와 항공권 가격', H:'숙박 일수와 객실 가격',
  F:'운송 물량과 실제 계약 운임', P:'의약품 판매 실적과 유통처 변화', V:'전기 사용량과 요금 공지',
  I:'임대차 계약의 갱신 조건과 빈 공간', N:'금융사의 상품별 고객 수와 수익 공시',
  Y:'판매처별 취급 모델과 판매 대수'
};
function watch(id) {
  if(id==='V1')return '동종 회사와 비교한 이익의 변동 폭';
  if(id==='V2')return '동종 회사와 비교한 자산 활용과 수익성';
  const n=Number(id.slice(2));
  if(id.startsWith('T-'))return n<=4?'여행 예약 건수와 여행사 수수료':n<=8?'유료 관객 수와 표 할인':
    n<=12?'판매를 마친 작품 수와 회차별 판권료':n<=14?'수강 과목 수와 재등록':'제품별 시험 의뢰 건수';
  if(id.startsWith('S-'))return n<=3?'유료 서비스 이용 건수':n<=6?'계정 수와 이용료':
    n<=9?'수강 인원과 강좌별 등록 수':'고객사 도입 사례와 사용권 가격';
  if(id.startsWith('E-')&&n>=6)return '가맹점 수와 결제액, 결제 수수료';
  return observation[id.split('-')[0]] || '다음 실적 공시의 판매 건수와 실제 판매 금액';
}

const gatedRules = {
  'C-04':'총판매량 × 제품별 가격의 비중 가중평균', 'A-04':'차량 대수 × 차종별 실판매가의 비중 가중평균',
  'C-05':'기존 제품과 겹치지 않는 확인된 신제품 매출만 조정',
  'O-01':'기존 잔고 중 인식액 + 새 주문 중 목표 기간에 인식할 금액',
  'D-01':'유료 클릭 수 × 클릭당 가격', 'K-03':'중복 없는 팬 수 × 1인 지출',
  'P-02':'판매량 × 제조사 귀속 가격', 'P-03':'파트너 판매액 × 약정 수취율',
  'V-02':'확정 요금 수입 + 미확정 구간 사용량 × 가정 요금',
  'I-01':'임대 가능 면적 × 임대율(최대 100%) × 면적당 임대료',
  'I-02':'기존 확정 임대료 + 갱신 면적 × 새 임대료',
  'N-03':'거래대금 × 수수료율', 'N-07':'차입 고객 수 × 평균 잔액 × 이자율',
  'N-04':'기간별 보장 서비스에 귀속되는 보험수익', 'N-05':'동일 보장 신계약의 기간별 보험수익만 조정'
};
function modelRule(id,variable) {
  if(id==='S-01')return '독립된 사업만 반복하는 구성 규칙';
  if(gatedRules[id])return gatedRules[id];
  if(id==='V1'||id==='V2')return (id==='V1'?'예상 주당이익 × 업종 PER':'예상 주당순자산 × 업종 PBR')+' × 가치 눈금';
  if(id==='N-01'||id==='N-06')return '대출 이자수익 × 고객 수 배율 × 평균 미상환 원금 배율. 조달비와 대손비용은 대출 경로에서 한 번만 반영';
  if(variable==='quote')return '조정 수량의 매출 × 시세 배율. 같은 양의 원가를 유지하고 가격 차액을 영업이익에 반영';
  return '해당 사업 매출 × 독립 요인별 배율의 곱. 다른 매출과 원가율 유지';
}
function choiceLabel(variable,i) {
  if(variable==='valuation')return B.valueNames[i];
  if(['price','quote'].includes(variable)&&i<5)
    return ['많이 내려요','조금 내려요','유지해요','조금 올라요','많이 올라요'][i];
  return B.names[i];
}
function particle(s){return (s.charCodeAt(s.length-1)-44032)%28?'은':'는';}
function phrases(label,value,price=false) {
  const topic=label+particle(label)+' ';
  return {
    increase:topic+(value?'같은 업종보다 강할 것으로 봤어요.':price?'오를 것으로 봤어요.':'늘어날 것으로 봤어요.'),
    same:topic+(value?'같은 업종과 비슷할 것으로 봤어요.':'그대로일 것으로 봤어요.'),
    decrease:topic+(value?'같은 업종보다 약할 것으로 봤어요.':price?'내릴 것으로 봤어요.':'줄어들 것으로 봤어요.')
  };
}
function card(id, origin) {
  const [variable,label,hint,gate]=B.record(id);
  const rule=variable==='rule', value=variable==='valuation';
  const exclude=new Set();
  for(const [a,b] of alternatives){
    if(a.includes(id))b.forEach(key=>exclude.add(key));
    if(b.includes(id))a.forEach(key=>exclude.add(key));
  }
  const combinations=Object.entries(B.patterns).filter(([,p])=>p[1].includes(id)).map(([key])=>key);
  const title=label||'독립된 사업 구성';
  const subject=id==='V1'?'이익의 꾸준함':id==='V2'?'자산으로 돈을 벌 힘':title;
  const unit=value?'가치 배율':variable==='quote'?'같은 규격의 시세':'질문에 명시한 동일 단위';
  return {id,origin,variable,label:title,family:topics[id]||null,spec:families[id]||null,
    question:rule?null:value?'{기업} · {목표기간} 이후 '+subject+particle(subject)+' 같은 업종과 비교해 어느 정도일까요?':
      '{대표 제품} · {목표기간}에 '+title+particle(title)+' {기준기간}보다 어떻게 달라질까요?',
    description:gate||unit+'로 비교하고 같은 범위의 총액은 다시 묻지 않아요.',
    hint:hint||gate, activation:rule?'구성 전용':gate?'근거 확인 전 보류':'승인된 매출 범위와 계산 경로 필요',
    gate:gate||null,combinations,excludes:[...exclude],formula:modelRule(id,variable),
    choices:gate?[]:B.directions.map((answer,i)=>({answer,label:choiceLabel(variable,i),
      factor:Number.isInteger(answer)?1+answer*(value ? .1 : .05):null})),
    report:rule?null:{...phrases(subject,value,['price','quote'].includes(variable)),counterfactual:subject+' 전망이 빗나간다면?',
      watch:watch(id)}};
}
// The seven internal variables still found on legacy paths are not new template IDs.
const helperIds=['units','contractPrice','shipments','adSpend','usage','fee','volume'];
const catalog=[...Object.keys(originals).map(k=>card(k,'원본')),
  ...Object.keys(B.drivers).map(k=>card(k,'확장'))];
const helpers=helperIds.map(k=>card(k,'보조'));
const index=new Map([...catalog,...helpers].map(q=>[q.id,q]));
if(index.size!==catalog.length+helpers.length)throw Error('질문 ID 충돌');

const aiHold='AI 서버용 메모리 매출 범위, 용량 단위와 삼성전자 공급 몫의 근거를 확인해야 해요.';
const samsung = [
  ['phone-buyers','C-01','갤럭시 구매자 수','갤럭시 스마트폰을 사는 사람 수는',
   '휴대폰을 바꿀 때 카메라와 배터리, 다른 브랜드의 장단점을 비교해 보세요.',
   '새로 갤럭시를 고를 사람과 기존 폰을 더 오래 쓰거나 다른 제품으로 바꿀 사람을 떠올려 보세요.',
   '갤럭시 신제품 판매량과 교체 주기','스마트폰 등','구매자 한 명','0-C-01'],
  ['phone-price','C-02','갤럭시 실구매가','같은 등급의 갤럭시 한 대의 할인 후 가격은',
   '저장 용량과 등급이 같은 모델끼리 비교해요. 신제품 가격과 할인 혜택을 함께 봐요.',
   '기능 개선으로 더 낼지, 보상 판매나 할인을 받아 덜 낼지 생각해 보세요.',
   '같은 등급 갤럭시의 출시가와 할인 폭','스마트폰 등','원/대','0-C-02'],
  ['ai-servers','M-01','새로 설치할 AI 서버 수','AI 서비스를 위해 새로 설치하는 고성능 컴퓨터(AI 서버) 수는',
   'ChatGPT에 질문하면 데이터센터의 컴퓨터가 답을 만들어요. 삼성전자는 이런 컴퓨터에 쓰이는 메모리를 팔아요.',
   'AI 이용이 늘어 새 서버를 들일지, 한 대가 더 많은 일을 처리해 기존 서버로 충분할지 생각해 보세요.',
   '데이터센터의 실제 서버 도입 대수와 투자 계획','AI 서버용 메모리','대/년',null],
  ['memory-per-server','B-19','AI 서버 한 대당 메모리 용량','같은 종류의 AI 서버 한 대에 들어가는 메모리 용량은',
   '서버 대수는 그대로 두고 한 대에 얼마나 많은 정보를 동시에 올려 둘지 생각해요.',
   '더 큰 AI 모델에는 메모리가 더 필요할 수 있고, 압축 기술로 필요한 양이 줄 수도 있어요.',
   '신규 AI 서버 한 대의 메모리 사양과 효율 개선','AI 서버용 메모리','동일 규격 GB/대',null],
  ['memory-price','M-02','동일 규격 메모리 가격','같은 종류와 용량의 메모리 반도체 가격은',
   '더 큰 용량의 제품으로 바꾸는 효과는 빼고 같은 규격끼리 비교해요.',
   '수요가 공급보다 빨리 늘면 가격이 오를 수 있고, 공장 증설로 공급이 앞서면 내릴 수 있어요.',
   '동일 규격 메모리 계약 가격과 생산시설 증설','메모리','원/동일 용량','1-M-02'],
  ['tv-buyers','C-01','삼성 TV 구매자 수','삼성 TV를 사는 사람 수는',
   '거실 TV를 새로 산다면 화면 크기, 화질, 다른 회사 제품을 비교해 보세요.',
   '교체를 앞당길 사람과 기존 TV나 태블릿으로 충분하다고 느낄 사람을 떠올려 보세요.',
   '삼성 TV 판매량과 신제품에 대한 소비자 반응','TV·모니터 등','구매자 한 명','2-C-01'],
  ['tv-price','C-02','삼성 TV 실구매가','같은 크기와 등급의 삼성 TV 한 대의 할인 후 가격은',
   '큰 화면을 선택해서 더 낸 돈은 제외해요. 같은 크기와 화질로 비교해요.',
   '신기능 때문에 가격이 오를지, 경쟁사와 할인 행사로 가격이 내릴지 생각해 보세요.',
   '동일 크기·등급 TV의 판매 가격과 할인 행사','TV·모니터 등','원/대','2-C-02']
];
function samsungCards(period,target) {
  return samsung.map(([key,id,label,subject,description,hint,observation,scope,unit,engineKey])=>{
    const source=index.get(id);
    const variable=id==='B-19'?'memoryPerServer':id==='M-01'?'serverCount':source.variable;
    const held=!engineKey;
    const formula=held?'확인된 AI용 매출 × (서버 대수 배율 × 대당 용량 배율 − 1) × 가격 배율':
      source.formula;
    return {...source,key,engineKey,label,scope,unit,description,hint,formula,variable,
      scopeRule:id==='M-02'?'메모리 시세 변화만 전체 메모리 범위에 한 번 적용':held?
        'AI용 메모리 안에서만 서버 대수와 대당 용량을 결합':scope+' 전체를 대표하는 가정',
      combinations:[],excludes:id==='B-19'?['shipments']:source.excludes,
      question:target+'에 '+subject+' '+period+'보다 어떻게 달라질까요?',
      activation:held?'매출 근거 대기':'검산용',gate:held?aiHold:null,
      choices:held?[]:source.choices,
      report:{...phrases(label,false,['price','quote'].includes(source.variable)),counterfactual:label+' 전망이 빗나간다면?',watch:observation}};
  });
}
module.exports={version,B,companies,filings,holdReason,families,reports,catalog,helpers,index,topics,samsungCards};

import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import short from '../../tools/q54/short.json' with {type:'json'};
import additional from '../../tools/q54/extra2.json' with {type:'json'};
import first from '../../tools/q54/extra.json' with {type:'json'};
import proxies from '../../tools/q54/proxies.json' with {type:'json'};
import observations from '../../tools/q54/observed.json' with {type:'json'};

const additions={...first,...additional};

// Structural breaks that cannot be interpreted as the user's ordinary price or volume judgment.
const holds={
  '033100-transformers-volume-total':'변압기 수출 확대기의 일시적인 급증을 분리하기 어려워요.',
  '094170-camera-price':'구형·신형 칩 구성이 달라진 구간을 같은 사양의 가격에 적용하기 어려워요.',
  '012280-Q02':'내수와 수출의 단가 변화 방향과 크기가 크게 달라요.',
  '272450-passenger-buyers-total':'운항 재개기의 탑승객 반등을 평상시 수요로 보기 어려워요.',
  '003490-Q02':'운항 중단과 재개로 국제선과 국내선 이용 비중이 크게 바뀌었어요.',
  '272450-passenger-price':'국제선 운항 중단과 재개에 따른 노선 구성이 섞여 있어요.',
  'q21-011200-bulk-volume':'선대와 운항 구성이 달라진 구간의 영향이 커요.',
  'q21-198440-cement-volume':'판매 범위 변화와 물량 급감의 영향을 분리하기 어려워요.',
};
function quartile(a,p) {
  const x=(a.length-1)*p, i=Math.floor(x);
  return a[i]+(x-i)*(a[Math.ceil(x)]-a[i]);
}
export function calibrate(q,obs) {
  const c=q.calibration;
  assert.equal(c.horizon,24,q.id);
  assert.equal(c.parts,1,q.id);
  const moves=obs.moves;
  assert(moves.every(m=>Number(m.end)-Number(m.start)===2 && Number.isFinite(m.rate) && m.rate>-1));
  assert.equal(new Set(moves.map(m=>m.end)).size,moves.length);
  const rates=[...c.rates], status=Array(7).fill(''), used=[];
  const counts={};
  for(const sign of [-1,1]) {
    const side=moves.filter(m=>sign*m.rate>0).sort((a,b)=>a.end-b.end);
    counts[sign===1?'up':'down']=side.length;
    const a=side.map(m=>Math.abs(m.rate)).sort((x,y)=>x-y);
    const [small,large]=sign===1?[3,4]:[1,0];
    const eligible=!holds[q.id] && a.length>=3 && quartile(a,.25)<quartile(a,.75);
    if(eligible) {
      used.push(sign);
      rates[small]=sign*quartile(a,.25);
      rates[large]=sign*quartile(a,.75);
    }
    status[small]=status[large]=eligible?'회사 공시로 추정했어요.':'이 방향의 회사 사례가 적어 시장 자료를 썼어요.';
  }
  if(!used.length) return {hold:holds[q.id]??'방향별로 서로 다른 두 폭을 정할 3건 이상의 사례가 부족해요.'};
  const side=used.length===2?'양쪽':used[0]===1?'증가':'감소';
  return {calibration:{version:'Q5.4',grade:'가정',horizon:24,parts:1,rates,status,used,
    n:moves.length,...counts,years:moves.map(m=>Number(m.end)),
    why:obs.why,method:side+'는 공시 변동 크기의 25·75백분위',
    source:obs.source+(used.length===1?' · 반대 방향 '+c.source:''),
    limit:obs.limit+' 기간이 겹쳐요.'+(q.axis==='price'?' 공시 가격은 같은 조건의 거래가와 다를 수 있어요.':''),
    fallback:used.length===1?c:null}};
}
function splitSnacks(x,local) {
  x.study={links:local.study.links,name:'국내와 해외를 나눠 계산했어요',
    note:'국내 파이·스낵은 오리온 자료로 증가 폭을 추정했어요. 나머지 과자와 감소 폭에는 시장 통계를 썼어요.'};
  x.questions.forEach((q,i)=>{
    const home=local.questions[i], h=home.calibration,c=q.calibration;
    assert(q.axis===home.axis && q.base_won>home.base_won && x.scale===1);
    q.segments=[{title:'국내 파이·스낵',base:home.base_won,rates:h.rates},
      {title:'나머지 과자',base:q.base_won-home.base_won,rates:c.rates}];
    const rates=c.rates.map((_,j)=>q.segments.reduce((s,a)=>s+a.base*a.rates[j],0)/q.base_won);
    q.source+=' · 국내 파이·스낵 분리 근거 '+home.source;
    q.calibration={version:'Q5.4-split',grade:'가정',horizon:24,parts:1,rates,
      method:'국내 파이·스낵의 증가 폭만 회사 자료로 추정하고 나머지는 시장 통계 적용',
      why:'국내 파이·스낵은 '+h.why+' 나머지 과자는 시장 변화를 참고했어요.',
      source:h.source+' · '+c.source,limit:h.limit+' 해외 현지 가격과 다를 수 있어요.',
      n:h.n,up:h.up,down:h.down,status:h.status,fallback:c};
  });
}
function addQuestion(d,ref,rec,n) {
  const {proxy,axis,why,limit,ref:original,...rest}=rec;
  const c=structuredClone(proxies[proxy]);
  assert(c && c.horizon===ref.calibration.horizon && c.parts===1 && d.scale===1);
  let calibration={...c,proxy,why,limit,grade:'가정',version:'Q5.4-proxy'};
  if(d.code==='033240' && axis==='quantity') {
    // FY25 II.4, PTC and other components, KRW thousands. The price answer applies to both.
    const domestic=proxies['012330-A28-01-total'];
    assert(rec.base_won===(60546308+16120067)*1000 && domestic.horizon===24);
    const rates=domestic.rates.map((r,i)=>(60546308*r+16120067*c.rates[i])/76666375);
    calibration={rates,version:'Q5.4-mix',grade:'가정',parts:1,horizon:24,n:0,
      why:'기타 부품 매출 중 국내 약 79%에는 국내 부품 판매를, 나머지에는 자동차 부품 수출 물량을 참고했어요.',
      method:'국내와 수출 통계에서 각각 구한 2년 변화 폭을 판매처별 매출 비중으로 합산',
      source:'자화전자 20260318000870 Ⅱ.4 내수 60,546,308천원, 수출 16,120,067천원 · '+domestic.source+' · '+c.source,
      limit:'국내 통계에는 이륜차와 정비용 부품도 섞여 있어요. 회로 보호 부품 수요가 자동차용과 다를 수 있어요.',
      inputs:[domestic,c]};
  }
  const up=axis==='price'?['많이 내려요','조금 내려요','비슷해요','조금 올라요','많이 올라요']:
    ['많이 줄어요','조금 줄어요','비슷해요','조금 늘어요','많이 늘어요'];
  if(original)ref.scope=rec.scope;
  return {active:true,id:d.code+'-Q54-'+String(n).padStart(2,'0'),oldIds:[],kind:'sales',
    account:'해당 상품군의 매출',calc:'가정',profit_on_hold:false,researchIds:[],
    group:ref.group,product:ref.product,source:ref.source,base_won:ref.base_won,axis,
    driver_key:axis==='quantity'?'volume':axis,choices:[...up,'잘 모르겠어요','건너뛰기'],...rest,
    calibration};
}
export function legacy54(base,opts) {
  const {code}=base;
  const x=structuredClone(code==='005930'?opts.study:opts.focus??base);
  x.automatic='Q5.4';
  if(code==='005930') {
    x.study.name='갤럭시 스마트폰 판매와 가격';
    x.study.note='스마트폰은 삼성전자가 발표한 판매·출하 대수와 평균 가격을, 메모리와 TV는 시장 지표를 참고했어요.';
  } else delete x.study;
  if(code==='271560')splitSnacks(x,opts.study);
  const review=short[code];
  let n=0;
  if(review) {
    assert.deepEqual(Object.keys(review.edits).sort(),x.questions.map(q=>q.id).sort());
    x.questions=x.questions.flatMap(q=>{
      Object.assign(q,review.edits[q.id]);
      return [q,...(review.candidates??[]).filter(r=>r.ref===q.id).map(r=>addQuestion(x,q,r,++n))];
    });
  }
  if(code==='273640') {
    x.intro=x.intro.replace('2025년','전동차와 조명에 쓰이는 저전압 스위치도 만들어요. 2025년');
    for(const q of x.questions)q.scope='고전압 릴레이 매출에만 적용해요. 고객과 제품 구성은 유지해요.';
  }
  if(code==='004170') x.intro=x.intro.replace('가구 매장 및','라이브쇼핑, 가구 매장과');
  for(const rec of additions[code]??[])x.questions.push(addQuestion(x,x.questions[0],rec,++n));
  const keys=new Set();
  for(const q of x.questions) {
    if(observations[q.id]) {
      const choice=calibrate(q,observations[q.id]);
      if(choice.calibration)q.calibration=choice.calibration;
      else q.holdReason=choice.hold;
    }
    const key=q.group+'/'+(q.axis==='quantity'?q.driver_key:'P');
    assert(!keys.has(key),q.id);
    keys.add(key);
    if(review) q.review=q.scope+' '+x.questions.filter(a=>a.group===q.group).map(a=>a.driver).join(' × ')+'의 변화분을 한 번만 반영해요.';
  }
  assert.equal(n,(review?.candidates?.length??0)+(additions[code]?.length??0));
  x.inputDigest=createHash('sha256').update(JSON.stringify([x.automatic,x.inputDigest,x.intro,x.questions,x.study])).digest('hex').slice(0,16);
  return x;
}

import {applyEvidence} from './evidence.mjs';
export function automatic(base,opts) {
  return applyEvidence(legacy54(base,opts));
}

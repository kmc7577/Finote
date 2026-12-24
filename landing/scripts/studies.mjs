import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import focus from './focus.json' with {type:'json'};
import issuer from '../../tools/q52/issuer.json' with {type:'json'};
import pilot from '../../tools/q52/pilot.cjs';

// Do not include market profile data in a public digest. The saver checks its separate digest.
function prepare(base, questions, study) {
  const inputDigest=createHash('sha256').update(JSON.stringify([base.inputDigest,base.intro,questions,study])).digest('hex').slice(0,16);
  assert.deepEqual(questions.flatMap(q=>q.oldIds??[q.id]).sort(),base.questions.map(q=>q.id).sort());
  assert.equal(new Set(questions.map(q=>q.id)).size,questions.length);
  return {...base,questions,study,inputDigest};
}

function company(base,mode) {
  const phone=base.code==='005930';
  const h=issuer[base.code];
  const market=mode==='pilot';
  const x=pilot.variant(base.code,mode);
  assert.equal(x.engineSalesWon,base.engineSalesWon);
  const study=market ? {
    name:'시장 자료로 보기',
    note:phone?'한국 수출과 판매 통계로 움직일 폭을 가정해요. 삼성전자의 해외 생산과 제품 구성은 다를 수 있어요.':
      '국내 식품 판매와 물가 지표를 해외 포함 과자 매출에 적용해요. 구매자 수와 횟수는 판매량 한 번으로 묶었어요.'
  } : {
    name:phone?'스마트폰 실적 비교':'국내 파이·스낵 비교',
    note:phone?'스마트폰만 삼성전자 발표 자료로 바꿔 봐요. 겹치는 기간이 많아 실험용이에요. 메모리와 TV는 시장 지표를 유지해요.':
      '국내 제품에만 답을 적용해요. 해외 판매는 그대로 두고, 하락 사례가 적어 감소 폭은 시장 자료를 빌렸어요.',
    paired:{group:x.questions[0].group,moves:h.moves.map(m=>[m.quantity,m.price])},
    links:phone?[{label:'삼성전자 분기별 실적발표',url:'https://www.samsung.com/sec/ir/financial-information/earnings-release/'},
      {label:'스마트폰 발표 대본 2025년 4분기 17쪽',url:h.sources.at(-1).url}]:
      h.sources.map(s=>({label:'오리온 '+s.year+'년 사업보고서 · 주요 제품 및 매출실적',url:s.url}))
  };
  for (const q of x.questions) {
    const c=q.calibration;
    const actual=c.version==='Q5.2-issuer';
    const up=actual?c.up.disjoint:c.disjointUp, down=actual?c.down.disjoint:c.disjointDown;
    const counts=' 겹치지 않는 구간은 증가 '+up+'건, 감소 '+down+'건이에요.';
    if (actual) {
      c.status=c.status.map(t=>t.startsWith('기업 자료')?'회사 자료에서 추정했어요. 기간이 겹쳐요.':
        t.startsWith('시장 지표')?'하락 사례가 적어 시장 통계를 참고했어요.':t);
      c.n=h.moves.length;
      c.up=c.up.observations;
      c.down=c.down.observations;
      c.source=phone?'삼성전자 실적발표 2022~2025년 16분기':'오리온 2021~2025년 사업보고서 II.2, II.4';
      if(c.fallback) {
        c.source+=' · 감소 시 '+c.fallback.source;
        c.limit+=' 감소는 '+c.fallback.why;
      }
      if(!phone && q.axis==='quantity') c.limit+=' 할인 가정을 바꾸면 두 증가 폭의 차이보다 크게 달라질 수 있어요.';
    } else {
      c.n=c.observations;
    }
    if (!market && !phone) {
      q.lead=q.axis==='quantity' ? '초코파이와 포카칩을 떠올려 보세요. 더 자주 사면 판매량이 늘고, 한 번에 사는 양이 줄면 판매량도 줄 수 있어요.' :
        '매장에 납품할 때 할인하고 받는 가격이에요. 묶음 할인이 늘면 내리고, 비싼 제품이 인기라면 오를 수 있어요.';
    }
    c.limit+=counts;
    if (q.group==='메모리') c.limit+=' D램과 낸드는 수요처와 재고가 달라 가격이 반대로 움직이기도 해요.';
  }
  const scoped=!market && !phone ? {...base,
    intro:'오리온은 초코파이와 포카칩 같은 과자를 팔아요. 2025년 연결 실적에서 국내 파이·스낵만 바꿔 2027년을 예상해요. 해외 매출은 그대로 둬요.'}:base;
  return prepare(scoped,x.questions,study);
}

function combined(group,def) {
  const q=group[0], c=q.calibration;
  assert.deepEqual(group.map(v=>v.id),def.ids);
  assert.equal(c.parts,group.length);
  assert(group.every(v=>v.axis==='quantity' && v.group===q.group && v.base_won===q.base_won &&
    v.calibration.series===c.series && v.calibration.parts===c.parts &&
    JSON.stringify(v.calibration.rates)===JSON.stringify(c.rates)));
  // Use the exact compounded effect of all old factors set to the same choice.
  // This never migrates individual responses or mixes the two versions.
  const rates=c.rates.map((v,i)=>group.reduce((a,b)=>a*(1+b.calibration.rates[i]),1)-1);
  const lead=group.map(v=>v.lead).sort((a,b)=>a.length-b.length)[0];
  return {...q,id:q.id+'-total',oldIds:def.ids,driver:def.driver,driver_key:'volume',
    lead,question:def.question,choices:['많이 줄어요','조금 줄어요','비슷해요','조금 늘어요','많이 늘어요','잘 모르겠어요','건너뛰기'],
    calibration:{...c,parts:1,rates,version:'Q5.3',
      why:c.why.split(' 전체 폭을')[0]+' 같은 통계로 나눈 요인을 한 번에 반영해요.'}};
}

export function studies(base) {
  if (Object.hasOwn(issuer,base.code)) return {focus:company(base,'pilot'),study:company(base,'issuer')};
  if (!base.questions.some(q=>q.calibration.parts>1)) return {};
  const used=new Set(), questions=[];
  for (const q of base.questions) {
    if (used.has(q.id)) continue;
    if (q.calibration.parts===1) { questions.push(q);continue; }
    const group=base.questions.filter(v=>v.group===q.group && v.calibration.parts>1);
    questions.push(combined(group,focus[q.id]));
    group.forEach(v=>used.add(v.id));
  }
  return {focus:prepare(base,questions,{name:'핵심 질문으로 보기',
    note:'같은 통계에서 나눠 묻던 수량 요인을 한 번에 물어요. 가격 등 다른 조건은 따로 판단해요.'})};
}

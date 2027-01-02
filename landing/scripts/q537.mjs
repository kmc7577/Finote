import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import rows from '../../tools/q537/questions.json' with {type:'json'};

const patches=new Map(rows.map(({id,ref,...change},index)=>{
  const group=index<42?'A':'B';
  const ordinal=index<42?index+1:index-41;
  assert.equal(ref,group+String(ordinal).padStart(2,'0'));
  return [id,change];
}));
assert.equal(patches.size,130);

function maintenance(d) {
  const volume=d.questions.find(q=>q.group==='maintenance');
  const previous=d.questions.find(q=>q.id==='057680-q59-expired-price');
  assert.equal(volume.base_won,3480228000);
  const scope='보안 장비 관리 계약에만 적용해요. 한 회사가 맡기는 계약 수는 고정하고 고객 수와 요금을 곱해요. 장비 판매와 별도 서비스 수입은 빼요.';
  volume.scope=scope;
  // No response migration between the expired voucher and this new price.
  d.retiredIds=[...(d.retiredIds??[]),...(previous.oldIds??[previous.id])];
  const price=Object.assign(structuredClone(volume),{oldIds:[],
    id:'057680-q537-maintenance-price',question:previous.question,
    driver_key:'price',axis:'price',driver:'점검·수리 요금',
    lead:'같은 장비를 관리해도 기술자가 부족하면 요금이 오르고, 계약을 따내려는 업체가 많으면 내릴 수 있어요.',
    choices:['많이 내려요','조금 내려요','비슷해요','조금 올라요','많이 올라요','잘 모르겠어요','건너뛰기'],
    calibration:{
      series:'AP510112AA',version:'Q5.37',parts:1,grade:'가정',horizon:24,
      rates:[-.10042085574,-.040290530355,0,.041982007711,.111630929175,0,0],
      n:5,down:0,up:5,pooled:[-1],years:[2013,2016,2019,2022,2025],
      source:'한국은행 ECOS 404Y014/A/1999/2025/510112AA',
      method:'겹치지 않는 2년 구간 5개의 25·75백분위. 감소는 가격 배율을 거꾸로 적용',
      why:'보안 장비 관리 요금을 가늠하려고 전자통신기기와 가정용품 수리서비스의 국내 생산자 가격을 참고했어요.',
      limit:'가전 수리도 포함한 통계예요. 다섯 구간 모두 올라서 감소 폭은 같은 크기의 가격 배율을 거꾸로 계산했어요.'
    }
  });
  d.questions.splice(d.questions.indexOf(previous),1);
  d.questions.splice(d.questions.indexOf(volume)+1,0,price);
}

function special(d,q) {
  if (d.code==='035420' && q.group==='쇼핑') {
    assert.equal(q.base_won,1808800000000);
    q.base_won=Math.round(1808800000000*3152/4349);
    q.source+=' · 2025년 4분기 실적발표 5쪽, 2026년 1분기 3~4쪽. 서비스 1,808.8 × (600.9 − 285.7) ÷ 434.9 (십억 원).';
    q.scope='쇼핑 중개·판매 수입을 전체 서비스 수입의 약 72.5%로 추정했어요. 2025년 4분기 비중과 수수료율을 유지해요. 멤버십과 광고 수입은 이 답으로 바꾸지 않아요.';
    q.driver=q.axis==='quantity'?'주문 건수':'주문 한 건당 결제액';
    d.reviewNotice='네이버 쇼핑은 중개·판매 수입만 추정해요. 멤버십 요금은 주문 금액에 따라 바뀌지 않아요.';
  }
  if(d.code==='040420' && q.group==='학원 수업') {
    assert.equal(q.base_won,64079897000);
    q.base_won=63545292000;
    q.source='20260313000531 Ⅱ.4 강의 내수 63,545,292천 원. 해외 534,605천 원 제외.';
    if(q.axis==='price')q.scope='국내 학원 수업에만 적용해요. 온라인 수강료와 교재는 따로 계산해요.';
  }
  if(q.id==='094820-Y29-5'){
    assert.equal(q.group,'원전 정비');
    const group='원전 설비 제작';
    d.cost.groups[group]=d.cost.groups[q.group];
    delete d.cost.groups[q.group];
    const source='20261112000046 Ⅲ.8 발주처 F 및 XI. 9월 말 잔여분 (134억 원 × 84.9% + 106.17075억 원 × 99.9%) × 21/113.';
    Object.assign(q,{group,product:'체르나보다 원전 설비',source,
      base_won:Math.round((13400000000*.849+10617075000*.999)*21/113),
      driver:'1월 설비 제작량',question:'일진파워가 체르나보다 원전 설비를 1월에 더 많이 만들게 될까요?',
      lead:'2027년 1월 21일 납품까지 매일 같은 양을 만든다고 봤어요. 부품이 늦게 오면 1월에 더 많이 만들고, 연말까지 미리 만들면 1월에 덜 만들어요.',
      scope:'원화와 유로 금액을 한 계약으로 봐요. 남은 작업을 고르게 나누면 1월분은 약 40.9억 원이에요. 총액과 환율을 고정하고 연말과 1월 사이에 옮겨간 금액만 반영해요.'});
    Object.assign(q.calibration,{source,why:'9월 말부터 납기까지 남은 113일 중 1월은 21일이에요. 1주 또는 2주 분량을 옮겨 봐요.',limit:'실제 진척도는 일정하지 않을 수 있어요. 납품일과 계약 총액은 같다고 봐요.'});
    d.reviewNotice='체르나보다 원전 설비는 납품일이 정해져 있어요. 작업 시점이 달라지면 2027년에 잡히는 매출도 달라져요.';
    d.alignmentNote='2025년 연결 실적에 2026년 9월 말 남은 계약의 2027년 작업 시점 차이만 반영해요.';
  }
}
export function revise(input) {
  if(!input.questions.some(q=>Object.keys(patches.get(q.id)??{}).length) && input.code!=='035420')return input;
  const d=structuredClone(input);
  for(const q of d.questions) if(patches.get(q.id)?.retire)
    d.retiredIds=[...(d.retiredIds??[]),...(q.oldIds??[q.id])];
  d.questions=d.questions.filter(q=>!patches.get(q.id)?.retire);
  for(const q of d.questions) {
    Object.assign(q,patches.get(q.id));
    special(d,q);
  }
  if(d.code==='057680')maintenance(d);
  for(const q of d.questions){
    if(patches.has(q.id)||d.code==='057680')q.review=q.driver+' 변화. '+q.scope;
  }
  d.inputDigest=createHash('sha256').update(JSON.stringify(['Q5.37',input.inputDigest,d.questions,d.cost,d.reviewNotice,d.alignmentNote])).digest('hex').slice(0,16);
  return d;
}

'use strict';
const assert=require('node:assert/strict');
const rates=require('./talk-rates.json');
const source='카카오 2025년 4분기 실적 발표 6쪽, 연간 톡비즈 광고 1,306·커머스 951십억 원. 20260318001423 Ⅱ 톡비즈 판매 방식';
const billion=1e9;
function split(d) {
  const [old,...others]=d.questions;
  assert(old.id==='035720-Y29-5' && old.base_won===2475760173746 && d.receipt==='20260318001423');
  function ask(i,key,driver,question,lead){
    const ad=i!==2;
    const price=i===1;
    const scope=ad?'톡비즈 광고에만 적용해요. 메시지와 화면 광고의 비중은 같다고 봐요. 포털 다음의 광고와 선물 주문은 빼요.':
      '선물하기로 톡비즈 쇼핑 전체를 가늠해요. 주문당 금액과 수수료율은 유지하고 카카오가 수익으로 잡는 금액만 바꿔요.';
    return {...old, id:'035720-q514-'+key, oldIds:[], source, driver, question, lead, scope,
      review:driver+' 변화. '+scope, calc:'가정', group:ad?'톡비즈 광고':'톡비즈 커머스',
      product:ad?'카카오톡 광고':'카카오톡 선물하기 등 쇼핑',base_won:(ad?1306:951)*billion,
      axis:price?'price':'quantity',driver_key:price?'price':'volume',
      choices:price?[...others.find(q=>q.axis==='price').choices]:[...old.choices],
      calibration:structuredClone(rates[i])};
  }
  d.retiredIds=[...(d.retiredIds??[]),old.id];
  d.questions=[
    ask(0,'ads','유료 광고 노출 횟수','카카오톡에서 사람들이 보는 유료 광고가 늘까요?',
      '가게가 할인 소식을 톡으로 더 자주 보낼 수 있어요. 알림을 끄거나 채널을 차단하는 사람이 많아지면 도달하는 광고가 줄 수 있어요.'),
    ask(1,'ad-price','같은 조건의 광고 단가','카카오톡에서 같은 자리에 같은 횟수만큼 광고할 때 가격이 오를까요?',
      '광고하려는 가게가 한꺼번에 몰리면 비용이 오를 수 있어요. 다른 앱으로 광고가 옮겨 가면 내려갈 수 있어요.'),
    ask(2,'orders','쇼핑 주문 건수','카카오톡 선물하기 같은 쇼핑 서비스에서 주문이 늘까요?',
      '생일마다 모바일 쿠폰을 보내면 주문이 늘어요. 대신 돈을 보내거나 직접 선물을 건네면 주문이 줄 수 있어요.'),
    ...others];
  d.reviewNotice='광고는 보여 준 횟수와 단가를 따로 봐요. 선물은 결제액 중 카카오가 매출로 잡는 몫만 계산해요.';
}
function mix(d,groups){
  const sales=Math.round(d.engineSalesWon);
  assert.equal(sales,8099147820000);
  // Reconcile IR units (KRW billions) to DART won totals. The residuals are estimates.
  const platform=4318175*1e6;
  return {receipt:d.receipt,end:d.engineEnd,scope:d.engineScope,sales,groups,
    rows:[
      {name:'음악·음반과 공연 등',amount:2045*billion},
      {name:'결제 등 이동 서비스 외 플랫폼 추정액',amount:platform-(2257+297)*billion-groups['모빌리티']},
      {name:'게임',amount:540*billion},
      {name:'영상 제작 등 미디어',amount:361*billion},
      {name:'다음 등 포털',amount:297*billion},
      {name:'픽코마 외 웹툰·소설 등 추정액',amount:sales-platform-(2045+540+361)*billion-groups['디지털 만화']}],
    rounding:0,source:source+' · 실적 발표 연결 매출 구성과 연결 주석 표 338',
    note:'이동 서비스와 픽코마는 계열사 간 거래를 뺐어요. 다른 플랫폼과 웹툰 등의 금액은 부문 합계에서 뺀 추정치예요.'};
}
module.exports={split,mix};

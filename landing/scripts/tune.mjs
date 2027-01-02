import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import prior from '../lib/q527-catalog.json' with {type:'json'};
import shares from '../../tools/q530/shares.json' with {type:'json'};
import wording from '../../tools/q530/wording.json' with {type:'json'};
import apply from '../../tools/q529/apply.cjs';
import decisions from '../../tools/q529/decisions.json' with {type:'json'};

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16);
const file=process.env.NARU_Q530_FILE;
const recovery=file ? JSON.parse(fs.readFileSync(file,'utf8')) : null;
const reasons={
  '002390':'JW중외제약의 우선주 몫을 구분하기 어려운 달은 뺐어요.',
  '004430':'육일씨엔에쓰의 우선주 몫을 따로 계산할 수 있는 달만 썼어요.',
  '034220':'탑런토탈솔루션 등의 주식 수와 자본 변동을 맞추기 어려운 달은 뺐어요.',
  '101360':'에코프로머티의 우선주 몫을 확인하기 어려운 달은 뺐어요.',
  '125020':'공시와 거래소의 주식 수를 맞출 수 있는 달이 적어요.',
  '163280':'에어레인 상장 전과 시노펙스 등의 주식 수가 맞지 않는 달은 뺐어요.',
  '413630':'나우로보틱스 상장 전이나 비교기업 주식이 거래되지 않은 달은 뺐어요.',
  '471820':'뉴트리 등의 최근 네 분기 이익과 셀로맥스사이언스의 실적 범위를 함께 확인한 달이 적어요.',
  '474650':'그래피의 순자산이 음수이거나 주식 수를 맞추기 어려운 달은 뺐어요.'
};
const additions={
 '039240':{
  row:'강판 가공 수수료와 임대료', receipt:'20260309001568', base:5082768000, group:'가공 수수료', product:'고객이 맡긴 철판 가공', driver:'가공 물량',
  lead:'철판을 직접 산 회사가 자르는 일만 맡기기도 해요. 공장에 절단기를 들이면 직접 자를 수도 있어요.',
  question:'다른 회사가 경남스틸에 잘라 달라고 맡기는 철판의 양이 늘까요?',
  scope:'별도 매출 중 고객이 맡긴 철판을 가공하고 받는 수수료만 봐요. 철판 판매와 임대료는 빼요.',
  why:'철판을 가공하는 일이 얼마나 늘고 줄지 가늠하려고 한국의 냉간압연강재 수출량을 참고했어요.',
  limit:'국내 가공 주문은 수출과 다르게 움직일 수 있어요. 같은 양을 자르는 요금은 그대로 뒀어요.',
  source:'Ⅱ 주요 제품 표21 임가공 5,082,768천원. 표33 임대료 포함 합계와 구분.',series:'AV307131AA'
 },
 '088910':{
  row:'살아 있는 닭·병아리 등',receipt:'20260319000608',base:37480000000,group:'생계외',product:'병아리와 살아 있는 닭',driver:'판매 마릿수',
  question:'농가 등이 동우팜투테이블에서 병아리와 살아 있는 닭을 더 많이 살까요?',
  lead:'농장에서 새로 키울 닭을 들일 때 병아리를 사요. 직접 알을 부화시키면 덜 살 수도 있어요.',
  scope:'연결 매출 중 살아 있는 닭과 병아리 등 외부 판매만 봐요. 직접 손질한 닭고기나 사료는 빼요.',
  why:'닭을 키우려는 수요를 가늠할 때 미국의 가금육 생산량을 간접적으로 참고했어요.',
  limit:'미국에서 생산한 고기와 국내에서 팔린 닭의 수는 다르게 움직일 수 있어요. 품목 구성과 마리당 가격은 그대로 뒀어요.',
  source:'Ⅱ 사업 구분 표26·주요 품목 표27~28·매출실적 표46~47 기타 생계외 37,480백만원.',series:'N311615'
 },
 '163280':{
  row:'바이오가스 모듈',receipt:'20260318000364',base:304000000,group:'바이오가스 모듈',product:'바이오가스 정제 필터',driver:'필터 판매량',
  question:'바이오가스를 연료로 쓰도록 걸러 주는 에어레인 필터가 더 많이 팔릴까요?',
  lead:'음식물 쓰레기 등에서 나온 가스를 연료로 쓸 때 불순물을 걸러요. 정제 시설이 늘면 필터가 더 필요하고, 오래 쓰면 덜 사요.',
  scope:'별도 매출 중 바이오가스용 필터만 봐요. 설비 전체와 질소 분리용 부품은 빼요.',
  why:'해외 판매가 많은 필터라 한국의 일반목적용 기계 수출량을 참고했어요.',
  limit:'기계 수출 흐름과 새 필터 수요는 다를 수 있어요. 감소 사례가 적어 양방향 변화 크기를 썼어요. 필터 가격은 그대로 뒀어요.',
  source:'Ⅱ 용도 표41~42·매출 표53 바이오가스 모듈 소계 304백만원. 내수와 수출 합산액과 1백만원 차이.',series:'AV3111AA'
 }
};
function add(d,a) {
  assert.equal(d.receipt,a.receipt);
  assert.equal(d.scale,1);
  assert.equal(d.engineScope,d.code==='088910'?'CFS':'OFS');
  assert.equal(d.engineEnd,'2025-12-31');
  assert.equal(d.cost.rule,'margin');
  const q=structuredClone(d.questions[0]);
  const {group,base,product,driver,scope,source,lead,question,series,why,limit}=a;
  const cal=q.calibration.fallback??q.calibration;
  assert(cal.series===series && cal.parts===1 && cal.horizon===24 && q.axis==='quantity' && !q.segments);
  d.questions.push({...q,id:d.code+'-q530-volume',oldIds:[],researchIds:[],group,base_won:base,
    product,driver,scope,lead,question,source:a.receipt+' '+source,calc:'가정',
    review:scope+' '+limit,calibration:{...cal,version:'Q5.30',why,limit},
    choices:['많이 줄어요','조금 줄어요','비슷해요','조금 늘어요','많이 늘어요','잘 모르겠어요','건너뛰기']});
}
export function adjustMix(d,mix){
  const a=additions[d.code];
  if(!a||!d.parent527) return;
  const row=mix.rows.find(r=>r.name===a.row);
  assert.equal(mix.receipt,a.receipt);
  if(d.code==='039240'){
    assert.equal(row.amount,5487000000);
    row.name='임대료';
    row.amount=404866000;
    mix.rounding+=5487000000-row.amount-a.base;
  }else{
    assert.equal(row.amount,a.base);
    mix.rows=mix.rows.filter(r=>r!==row);
  }
  mix.groups[a.group]=a.base;
  mix.source+=' · '+a.source;
}
export function tune(input, override=recovery){
  const {code,questions,inputDigest}=input;
  assert.equal(prior[code].digest,inputDigest);
  if(!shares[code]&&!wording[code]&&!reasons[code]&&!questions.some(q=>decisions[q.id]))return input;
  const d=apply(structuredClone(input));
  d.parent527=inputDigest;
  const share=shares[code];
  if(share){
    const v=d.verifiedStatement;
    assert(v.observedCommon && !v.issued && v.end==='2025-12-31' && v.receipt===d.receipt);
    delete v.observedCommon;
    delete v.observedOn;
    const {receipt,later,issued,own,additionalCommon,preferred,shareNote}=share;
    d.shareReceipts=[receipt,...(later?[later]:[])];
    Object.assign(v,{issued,own,common:issued-own,additionalCommon,preferred,shareNote,
      shareSource:'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+receipt,
      source:'2026년 반기보고서 주식의 총수 현황 '+receipt+(later?' · 3분기보고서 전환권 행사 '+later:'')});
    if(later) d.shareLimit='회사에서 다시 사들인 주식 수가 일부 빠져 있어요. 한 주 가치는 참고용으로 봐 주세요.';
  }
  if(wording[code]){
    assert(questions.length<=3 && (questions[1].axis==='price'||code==='094820'));
    d.questions[1].question=wording[code];
    if(additions[code]) add(d,additions[code]);
  }
  if(reasons[code] && d.peerProfile){
    const p=d.peerProfile, x=p.methods[d.recommended];
    assert(x.common<6 && x.weight===.4);
    if(code==='004430' && override){
      const {dates,own,values}=override;
      assert.equal(code,override.code);
      assert.deepEqual(override.peers,p.peers);
      assert.deepEqual(override.before,x.dates);
      assert.equal(d.recommended,'pbr');
      assert.deepEqual(dates,['20260331','20260430','20260529','20260630','20260731','20260831','20261130']);
      assert(values.length===p.peers.length && [own,...values].every(v=>Number.isFinite(v)&&v>0));
      Object.assign(x,{dates,common:dates.length,grade:'D',own,values,
        warning:'최근 60개월 중 7개월만 함께 비교할 수 있어요. 육일씨엔에쓰는 우선주에 먼저 돌아갈 몫을 연 5%로 쌓인다고 가정해 뺐어요. 비교기업 배수 차이가 세 배를 넘어요.'});
    } else x.warning=reasons[code]+' '+x.warning;
    delete p.digest;
    p.digest=hash(p);
  }
  d.inputDigest=hash(['Q5.32',inputDigest,d.questions,reasons[code],code==='004430'?override:null,...(share?[d.verifiedStatement,d.shareLimit]:[])]);
  return d;
}

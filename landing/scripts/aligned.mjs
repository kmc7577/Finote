import {adjustMix} from "./tune.mjs";
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import catalog from '../lib/q512-catalog.json' with {type:'json'};
import reviewed from '../lib/reviewed-mix.json' with {type:'json'};
import initial from '../lib/disclosure-mix.json' with {type:'json'};
import filings from '../../tools/q517/filings.cjs';
import four from '../../tools/q517/four.cjs';
import few from '../../tools/q517/few.cjs';
import talk from '../../tools/q517/talk.cjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,16);
const patches=[filings,four,few];
const bases=d=>Object.fromEntries(d.questions.map(q=>[q.group,Math.round(q.base_won*d.scale)]));
export function updatedMix(old,d) {
  if(JSON.stringify(bases(old))===JSON.stringify(bases(d))) return;
  const code=d.code;
  if(code==='035720') return talk.mix(d,bases(d));
  const record=old.automatic==='Q5.12' ? reviewed[code]??initial[code] : initial[code];
  let mix=structuredClone(record);
  for(const patch of patches) if(patch.mix) mix=patch.mix(code,mix)??mix;
  if(code==='163280'){
    const removed=mix.rows.filter(r=>r.name==='이산화탄소 포집 시스템');
    assert.equal(removed[0]?.amount,5599000000);
    mix.rows=mix.rows.filter(r=>!removed.includes(r));
    mix.groups=bases(d);
  }
  if(mix){
    adjustMix(d,mix);
    assert.deepEqual(mix.groups,bases(d),code+' 기준액과 소개 화면 불일치');
    const remainder=mix.sales-Object.values(mix.groups).reduce((a,b)=>a+b,0);
    assert(Math.abs(remainder-mix.rounding-mix.rows.reduce((a,r)=>a+r.amount,0))<1,code+' 잔액 불일치');
  }
  return mix;
}

function cellromax(d,review){
  d.questions[0].question='약국에서 셀로맥스 건강식품이 더 많이 팔릴까요?';
  d.questions[0].lead='새로 찾는 손님과 다 먹고 다시 사는 손님을 함께 생각해 보세요.\n다른 영양제로 바꾸면 팔리는 양이 줄 수도 있어요.';
  d.questions[1].question='셀로맥스가 같은 건강식품 한 통을 약국에 납품할 때 받는 가격이 오를까요?';
  if(!review) return;
  const p=d.peerProfile;
  assert.equal(p.snapshot,review.origin);
  assert.equal(p.basisMonth,'202611');
  assert.deepEqual(p.peers,['357230','270870','377220']);
  assert.deepEqual(review.members,[d.code,...p.peers.slice(0,2)]);
  for(const [key,dates] of Object.entries({per:['20260831','20260930','20261030'],pbr:['20260630','20260731','20260831','20260930','20261030','20261130']})){
    const row=review.methods[key];
    assert.deepEqual(row.dates,dates);
    assert(row.weight===.4 && row.common===dates.length && row.values.length===2 &&
      [row.own,...row.values].every(v=>Number.isFinite(v)&&v>0) && row.warning);
  }
  assert.deepEqual(Object.keys(review.methods).sort(),['pbr','per']);
  p.peers=p.peers.slice(0,2);
  p.names=p.names.slice(0,2);
  p.methods=review.methods;
  p.reviewVersion='Q5.13';
  delete p.missing.per;
  p.why='세 회사 모두 자체 브랜드 건강식품을 팔아요. 셀로맥스는 약국이 주된 판매처예요. 에이치피오는 유산균·비타민, 뉴트리는 콜라겐에 강해요.\n프롬바이오는 최근 1년간 손실이 나서 이익을 기준으로 비교하기 어려워요.';
  p.question='건강식품을 다시 사는 이유가 셀로맥스와 더 비슷한 회사는 어디일까요?';
  d.recommendationReason=p.recommendationReason='건강식품을 꾸준히 다시 사면 이익이 이어질 수 있어요. 한 주에 남을 이익에 비슷한 회사들이 받아 온 배수를 적용해요.';
  d.reviewNotice='본사의 건강식품과 화장품만 바꿔요. 가치를 계산할 때는 본사 이익이 회사 전체를 대표한다고 봐요.';
  delete p.digest;
  p.digest=hash(p);
}

export function aligned(original,review=null){
  assert.equal(original.inputDigest,catalog[original.code].digest);
  const d=structuredClone(original);
  if(d.code==='471820') cellromax(d,review);
  for(const apply of patches) apply(d);
  if(d.code==='035720') talk.split(d);
  const identity=value=>{
    const copy={...value};
    for(const key of ["peerProfile","recommendationReason","reviewNotice"]) delete copy[key];
    return copy;
  };
  if(JSON.stringify(identity(original))===JSON.stringify(identity(d)) && d.reviewNotice===original.reviewNotice) return original;
  d.automatic='Q5.17';
  // Keep the study identifier stable across private/public builds. Peer inputs are versioned separately.
  const notice=d.code==='471820'?null:d.reviewNotice;
  d.inputDigest=hash([identity(d),notice]);
  return d;
}

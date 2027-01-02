import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import finance from "../../tools/q512/finance.json" with {type:"json"};
import additions from "../../tools/q512/additions.json" with {type:"json"};
import {issuerUpdates} from "./recalibrate.mjs";
import catalog from "../lib/q55-catalog.json" with {type:"json"};

// Replace internal review instructions with the actual boundary of the scenario.
const notices={
  "185750":"혈압·콜레스테롤·위식도역류 치료제에만 답을 반영해요. 나머지 약의 실적은 그대로 둬요.",
  "448280":"유럽 배출권은 파는 값과 사는 값이 함께 움직일 수 있어요. 두 가격의 차이에 따라 실제 이익은 반대로 움직일 수도 있어요.",
  ...Object.fromEntries(Object.entries({
    "298050":"산업자재와 섬유", "001680":"식품과 식품 소재",
    "036580":"사료와 돼지고기", "021650":"자동차 안팎의 장식 부품",
  }).map(([code,label])=>[code,label+" 매출에는 계열사끼리 거래한 금액이 포함돼요. 이 거래는 그대로 두고 외부 판매만 달라진다고 봐요. 실제보다 효과가 클 수 있어요."])),
};

// The old model and every saved snapshot remain addressable by their original digest.
export function reviewed(original, patches=[finance,additions,issuerUpdates(original)]) {
  const code=original.code;
  assert.equal(original.inputDigest,catalog[code].digest,code+" 검토 전 기준이 바뀌었습니다");
  const updates=patches.map(x=>x[code]).filter(Boolean);
  if(notices[code]){
    assert(original.reviewNotice && original.engineEnd==="2025-12-31");
    updates.push({reviewNotice:notices[code]});
  }
  if(!updates.length) return original;
  const data=structuredClone(original);
  const retired=[];
  for(const {questions={},add=[],...fields} of updates) {
    for(const field of Object.keys(fields)) {
      assert(["intro","cost","reviewNotice","caveat","expenseBasis","study"].includes(field),field);
    }
    Object.assign(data,fields);
    for(const [id,patch] of Object.entries(questions)){
      const current=data.questions.find(q=>q.id===id);
      assert(current,"이전 문항 없음 "+id);
      if(patch.active===false) retired.push(...(current.oldIds??[id]));
      Object.assign(current,patch);
      if(current.calibration.version==="Q5.10" && current.holdReason){
        current.priorHold=current.holdReason;
        delete current.holdReason;
      }
    }
    data.questions=data.questions.filter(q=>q.active).concat(add);
  }
  const ids=new Set(), amounts=new Map(), axes=new Set();
  for(const q of data.questions) {
    const c=q.calibration,r=c.rates;
    assert(q.active && q.id && !ids.has(q.id) && q.question && q.lead && q.scope && q.source && q.product && q.driver_key && q.choices.length===7, q.id);
    ids.add(q.id);
    assert(q.group && q.base_won>0 && (amounts.get(q.group)??q.base_won)===q.base_won,q.id);
    amounts.set(q.group,q.base_won);
    const axis=q.group+"/"+(q.axis==="quantity"?q.driver_key:"unit");
    assert(!axes.has(axis),axis);
    axes.add(axis);
    assert(c.horizon===original.questions[0].calibration.horizon && c.source && c.why && c.method && c.limit && c.version,q.id);
    assert(r.length===7 && r.every(Number.isFinite) && -1<r[0] && r[0]<r[1] && r[1]<0 && 0<r[3] && r[3]<r[4] && [2,5,6].every(i=>r[i]===0),q.id);
  }
  const previous=qs=>qs.flatMap(q=>q.oldIds??[q.id]);
  assert.deepEqual(previous(data.questions).concat(retired).sort(),previous(original.questions).sort(),code);
  if(retired.length) data.retiredIds=retired;
  data.automatic="Q5.12";
  data.inputDigest=createHash("sha256").update(JSON.stringify([data.automatic,original.inputDigest,data.questions,
    data.intro,data.cost,data.reviewNotice,data.caveat,data.expenseBasis,data.study,retired])).digest("hex").slice(0,16);
  return data;
}

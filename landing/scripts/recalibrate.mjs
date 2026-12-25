import assert from "node:assert/strict";
import series from "../../tools/q512/series.json" with {type:"json"};

// A price series describes the issuer's mix. Quantity is an estimate only where
// the numerator and denominator cover the same product and fiscal years.
export function recalibrate(q,record) {
  const {price,sales,axis,group,receipts}=record;
  assert(q.id===record.id && q.axis===axis && q.group===group && !q.segments && (!q.holdReason || q.holdReason.startsWith("방향별로")));
  assert((axis==="quantity")===Boolean(sales) && ["quantity","price"].includes(axis));
  const c=q.calibration;
  assert(c.horizon===24 && c.parts===1 && receipts.length===4 && receipts.every(r=>/^\d{14}$/.test(r)));
  for(const series of [price,sales].filter(Boolean))
    assert(series.length===7 && series.every(v=>Number.isFinite(v)&&v>0));
  if(sales) assert(Math.abs(sales.at(-1)*1e6-q.base_won)<=1e6);
  const levels=price.map((v,i)=>sales?sales[i]/v:v);
  const moves=levels.slice(2).map((v,i)=>v/levels[i]-1);
  const eligible=[-1,1].filter(s=>{
    const years=moves.flatMap((r,i)=>s*r>0?[i]:[]);
    // 2019–21 and 2022–24 do not share a fiscal year.
    return years.length>=3 && years.at(-1)-years[0]>=3;
  });
  assert.equal(eligible.length,1);
  const sign=eligible[0],name=sign===1?"증가":"감소";
  const side=moves.filter(x=>x*sign>0).map(Math.abs).sort((a,b)=>a-b);
  const rates=c.rates.slice(),status=Array(7).fill("");
  for(const size of [1,2]) {
    const at=(side.length-1)*(size===1?0.25:0.75),i=Math.floor(at);
    rates[2+sign*size]=sign*(side[i]+(side[i+1]-side[i])*(at-i));
    status[2-sign*size]="이 방향은 이전 시장 자료를 유지했어요.";
  }
  const fallback=c.fallback??c;
  return {version:"Q5.10",grade:"가정",parts:1,horizon:24,n:5,years:[2021,2022,2023,2024,2025],
    up:moves.filter(x=>x>0).length,down:moves.filter(x=>x<0).length,rates,status,fallback,
    why:record.why,source:record.source+" · "+receipts.join(", ")+" · 반대 방향 "+fallback.source,
    method:name+" 폭은 2년 변화의 25·75백분위",limit:record.limit+" 5개 구간 중 같은 해가 겹치지 않는 "+name+" 구간은 2개예요."};
}

export function issuerUpdates(input) {
  const questions={};
  for(const row of series.filter(x=>x.code===input.code)) {
    const q=input.questions.find(q=>q.id===row.id);
    assert(q && row.receipts.at(-1)===input.receipt, row.id);
    questions[q.id]={calibration:recalibrate(q,row)};
  }
  return Object.keys(questions).length ? {[input.code]:{questions}} : {};
}

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import inputs from "../../tools/q55/selected.json" with {type:"json"};

// Only derived movement statistics enter the offline build. The provenance
// register and independent calculator live outside the question payload.
export function applyEvidence(base, panels=inputs) {
  if(!base.questions.some(q=>Object.hasOwn(panels,q.id))) return base;
  const next=structuredClone(base);
  next.automatic="Q5.5";
  for (const q of next.questions) {
    if (!Object.hasOwn(panels,q.id)) continue;
    const e=panels[q.id], prev=q.calibration;
    assert(e.code===base.code && q.axis===e.axis && !q.segments && (!q.holdReason || q.holdReason.startsWith("방향별로")));
    assert(prev.parts===1 && prev.horizon===e.horizon && [15,24].includes(e.horizon) && !prev.status && prev.version===e.previous);
    assert(e.grade==="가정" && ["issuer","industry"].includes(e.kind) && e.source && e.limit && e.why);
    assert(e.n===e.years.length && e.n>=e.up+e.down && e.up>=0 && e.down>=0);
    assert(e.years.every((y,i)=>Number.isInteger(y) && y<=2025 && (!i || y>e.years[i-1])));
    const rates=prev.rates.slice(), status=Array(7).fill(""), sides=[];
    for (const s of [-1,1]) {
      const pair=s>0?e.increase:e.decrease;
      if(pair) {
        const [small,large]=pair;
        assert((s>0?e.up:e.down)>=3 && pair.length===2 && Number.isFinite(large) &&
          large>small && small>0 && (s===1 || large<1));
        rates[2+s]=s*small;
        rates[2+2*s]=s*large;
        sides.push(s===1?"증가":"감소");
      } else {
        status[2+s]=status[2+2*s]="이 방향은 비교할 사례가 부족해 기존 자료를 썼어요.";
      }
    }
    assert(sides.length && [2,5,6].every(i=>rates[i]===0));
    const fallback=sides.length===1?prev:null;
    if(q.holdReason){q.priorHold=q.holdReason;delete q.holdReason;}
    q.calibration={version:"Q5.5",horizon:e.horizon,parts:1,grade:e.grade,kind:e.kind,
      reference:e.ref,rates,status,n:e.n,years:e.years,up:e.up,down:e.down,
      why:e.why,method:sides.join("·")+"는 "+e.method,
      source:e.source+(fallback?" · 반대 방향 "+prev.source:""),
      limit:e.limit, fallback};
  }
  next.inputDigest=createHash("sha256").update(JSON.stringify([next.automatic,base.inputDigest,next.questions])).digest("hex").slice(0,16);
  return next;
}
